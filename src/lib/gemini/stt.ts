import { Type } from "@google/genai";
import { z } from "zod";
import { sanitizeKeyterms } from "@/lib/audio/format";
import { generateGeminiWithFallback } from "@/lib/gemini/client";
import {
  AANGAN_LANGUAGES,
  getLanguageDisplayName,
  isValidSttMode,
  SUPPORTED_LANGUAGE_CODES,
  type SttMode,
} from "@/lib/languages";

const GeminiSttResponseSchema = z.object({
  transcript: z.string(),
  language_code: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
});

function normalizeDetectedLangCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (cleaned.toLowerCase() === "or-in") return "od-IN";
  if (SUPPORTED_LANGUAGE_CODES.has(cleaned)) return cleaned;

  const base = cleaned.split("-")[0]?.toLowerCase();
  if (base === "or") return "od-IN";
  const found = AANGAN_LANGUAGES.find(
    (l) => l.code.split("-")[0]?.toLowerCase() === base
  );
  return found ? found.code : null;
}

export interface TranscribeAudioInput {
  buffer: Buffer;
  filename: string;
  contentType: string;
  languageCode?: string;
  mode?: string;
  keyterms?: string[];
}

export interface TranscribeAudioResult {
  transcript: string;
  language_code: string | null;
  language_probability: number | null;
  mode: SttMode;
  model: string;
  request_id: string | null;
}

/**
 * Transcribe a short voice note using Gemini multimodal audio understanding.
 * Supports all 11 Aangan languages and Indian code-mixed speech.
 */
export async function transcribeWithGemini(
  input: TranscribeAudioInput
): Promise<TranscribeAudioResult> {
  const mode: SttMode =
    input.mode && isValidSttMode(input.mode) ? input.mode : "codemix";
  const keyterms = sanitizeKeyterms(input.keyterms);
  const requestedLang =
    input.languageCode &&
    input.languageCode !== "unknown" &&
    SUPPORTED_LANGUAGE_CODES.has(input.languageCode)
      ? input.languageCode
      : null;

  const modeInstruction =
    mode === "translate"
      ? "Translate the spoken message naturally into clear English while preserving names and dates."
      : mode === "translit"
        ? "Transcribe the speech written phonetically in Latin script."
        : mode === "verbatim"
          ? "Transcribe the exact spoken words verbatim without omitting words."
          : "Transcribe naturally, accurately handling Indian languages and English code-mixed words (keep each language in its natural script or clear Hinglish/code-mixed phrasing as spoken).";

  const allowedCodes = AANGAN_LANGUAGES.map((l) => `${l.code} (${l.label})`).join(", ");

  const prompt = [
    "Listen carefully to this short family voice recording.",
    modeInstruction,
    requestedLang
      ? `Expected speaker language hint: ${getLanguageDisplayName(requestedLang)} (${requestedLang}).`
      : `Detect the primary language code from: ${allowedCodes}.`,
    keyterms
      ? `Preserve exact spelling for these family names/terms if heard: ${keyterms.join(", ")}.`
      : null,
    "If there is no intelligible speech, return an empty transcript string.",
    "Return strictly JSON with fields: transcript, language_code (one BCP-47 code like hi-IN or en-IN), confidence (0..1).",
  ]
    .filter(Boolean)
    .join(" ");

  const { response, model } = await generateGeminiWithFallback({
    contents: [
      {
        text: prompt,
      },
      {
        inlineData: {
          mimeType: input.contentType,
          data: input.buffer.toString("base64"),
        },
      },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          transcript: { type: Type.STRING },
          language_code: { type: Type.STRING, nullable: true },
          confidence: { type: Type.NUMBER, nullable: true },
        },
        required: ["transcript"],
      },
    },
  });

  const rawText = response.text?.trim() ?? "";
  let transcript = "";
  let detectedCode: string | null = requestedLang;
  let confidence: number | null = null;

  if (rawText) {
    try {
      const parsed = GeminiSttResponseSchema.safeParse(JSON.parse(rawText));
      if (parsed.success) {
        transcript = parsed.data.transcript.trim();
        detectedCode =
          normalizeDetectedLangCode(parsed.data.language_code) ?? requestedLang;
        confidence =
          typeof parsed.data.confidence === "number"
            ? parsed.data.confidence
            : null;
      } else {
        transcript = rawText;
      }
    } catch {
      transcript = rawText;
    }
  }

  return {
    transcript,
    language_code: detectedCode,
    language_probability: confidence,
    mode,
    model,
    request_id: response.responseId ?? null,
  };
}
