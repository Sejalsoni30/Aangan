import { Type } from "@google/genai";
import { z } from "zod";
import { generateGeminiWithFallback } from "@/lib/gemini/client";
import { getLanguageDisplayName, SUPPORTED_LANGUAGE_CODES } from "@/lib/languages";

const GeminiTranslateSchema = z.object({
  translated_text: z.string().min(1),
  detected_source_language: z.string().nullable().optional(),
});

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
  model: string;
}

/**
 * Translate family notes & scanned paper summaries across 11 languages using Gemini.
 */
export async function translateWithGemini(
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

  const targetName = getLanguageDisplayName(target);
  const sourceHint =
    source === "auto"
      ? "Auto-detect the source language (including Indian code-mixed speech)."
      : `Source language: ${getLanguageDisplayName(source)} (${source}).`;

  const toneHint = input.preferFormal
    ? "Use clear, polite, respectful phrasing suitable for an official letter or elder readback."
    : "Use warm, natural everyday spoken family phrasing suitable for audio playback.";

  const genderHint =
    input.speakerGender === "Male"
      ? "If target language uses grammatical speaker gender, assume a male speaker."
      : "If target language uses grammatical speaker gender, assume a female speaker.";

  const { response, model } = await generateGeminiWithFallback({
    contents: [
      {
        text:
          `Translate the following family message accurately into ${targetName} (${target}) in its native script.\n` +
          `${sourceHint}\n${toneHint} ${genderHint}\n` +
          "Keep names, dates, numbers, and medicines accurate without adding extra commentary.\n" +
          `Message:\n"""${cleanText}"""`,
      },
    ],
    config: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          translated_text: { type: Type.STRING },
          detected_source_language: { type: Type.STRING, nullable: true },
        },
        required: ["translated_text"],
      },
    },
  });

  const rawText = response.text?.trim() ?? "";
  let translatedText = cleanText;
  let resolvedSource = source;

  if (rawText) {
    try {
      const parsed = GeminiTranslateSchema.safeParse(JSON.parse(rawText));
      if (parsed.success) {
        translatedText = parsed.data.translated_text.trim();
        if (parsed.data.detected_source_language?.trim()) {
          resolvedSource = parsed.data.detected_source_language.trim();
        }
      }
    } catch {
      translatedText = rawText;
    }
  }

  return {
    translatedText,
    sourceLanguageCode: resolvedSource,
    model,
  };
}
