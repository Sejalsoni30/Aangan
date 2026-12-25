import type { SarvamAI } from "sarvamai";
import { SUPPORTED_LANGUAGE_CODES } from "@/lib/languages";
import { getSarvamClient } from "@/lib/sarvam/client";

const MAYURA_MAX_CHARS = 950;
const SARVAM_TRANSLATE_MAX_CHARS = 1900;

export type TranslationModelChoice = "mayura:v1" | "sarvam-translate:v1";

/**
 * Split long text at sentence boundaries so each chunk respects the model limit.
 */
function chunkText(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return [trimmed];

  const sentences = trimmed.split(/(?<=[.!?।\n])\s+/);
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (!sentence) continue;
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current.trim());
        current = "";
      }
      for (let i = 0; i < sentence.length; i += maxChars) {
        chunks.push(sentence.slice(i, i + maxChars));
      }
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxChars) {
      if (current) chunks.push(current.trim());
      current = sentence;
    } else {
      current = candidate;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

/**
 * Pick Mayura or Sarvam-Translate per Sarvam documentation:
 * - mayura:v1 supports 11 core languages, `auto` source detection, and colloquial/code-mixed
 *   modes for English <-> Indic translation (max 1,000 chars).
 * - sarvam-translate:v1 supports bidirectional Indic <-> Indic + all 23 scheduled languages
 *   in formal mode (max 2,000 chars).
 */
export function selectTranslationModel(
  sourceLanguage: string,
  targetLanguage: string,
  preferFormal = false
): TranslationModelChoice {
  if (preferFormal) return "sarvam-translate:v1";
  if (
    sourceLanguage === "auto" ||
    sourceLanguage === "en-IN" ||
    targetLanguage === "en-IN"
  ) {
    return "mayura:v1";
  }
  return "sarvam-translate:v1";
}

export interface TranslateTextInput {
  text: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
  speakerGender?: "Female" | "Male";
  preferFormal?: boolean;
}

export interface TranslateTextResult {
  translatedText: string;
  sourceLanguageCode: string;
  model: TranslationModelChoice | "identity";
}

export async function translateText(
  input: TranslateTextInput
): Promise<TranslateTextResult> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    return {
      translatedText: "",
      sourceLanguageCode: input.sourceLanguageCode,
      model: "identity",
    };
  }

  const target = SUPPORTED_LANGUAGE_CODES.has(input.targetLanguageCode)
    ? input.targetLanguageCode
    : "en-IN";
  const source =
    input.sourceLanguageCode === "auto" ||
    SUPPORTED_LANGUAGE_CODES.has(input.sourceLanguageCode)
      ? input.sourceLanguageCode
      : "auto";

  if (source !== "auto" && source === target) {
    return {
      translatedText: cleanText,
      sourceLanguageCode: source,
      model: "identity",
    };
  }

  const model = selectTranslationModel(source, target, input.preferFormal);
  const maxChars =
    model === "mayura:v1" ? MAYURA_MAX_CHARS : SARVAM_TRANSLATE_MAX_CHARS;
  const chunks = chunkText(cleanText, maxChars);

  const client = getSarvamClient();
  const translatedChunks: string[] = [];
  let resolvedSource = source;

  for (const chunk of chunks) {
    const response = await client.text.translate({
      input: chunk,
      source_language_code: source as SarvamAI.TranslateSourceLanguage,
      target_language_code: target as SarvamAI.TranslateTargetLanguage,
      model,
      ...(model === "mayura:v1"
        ? {
            mode: "modern-colloquial" as const,
            speaker_gender: input.speakerGender ?? "Female",
          }
        : {
            mode: "formal" as const,
          }),
    });

    translatedChunks.push(response.translated_text);
    if (response.source_language_code) {
      resolvedSource = response.source_language_code;
    }
  }

  return {
    translatedText: translatedChunks.join(" "),
    sourceLanguageCode: resolvedSource,
    model,
  };
}
