import type { SarvamAI } from "sarvamai";
import {
  MAX_AUDIO_BYTES,
  resolveAudioFormat,
  sanitizeKeyterms,
} from "@/lib/audio/format";
import { STT_LANGUAGE_CODES, isValidSttMode, type SttMode } from "@/lib/languages";
import { getSarvamClient } from "@/lib/sarvam/client";

export { MAX_AUDIO_BYTES, resolveAudioFormat, sanitizeKeyterms };

export interface SaarasTranscribeInput {
  buffer: Buffer;
  filename: string;
  contentType: string;
  languageCode?: string;
  mode?: string;
  keyterms?: string[];
}

export interface SaarasTranscribeResult {
  transcript: string;
  language_code: string | null;
  language_probability: number | null;
  mode: SttMode;
  model: "saaras:v4";
  request_id: string | null;
}

/**
 * Call Sarvam Saaras v4 REST endpoint (POST /speech-to-text, max 30s audio).
 * Never uses deprecated saarika:v2.5, saaras:v2.5, or legacy saaras:v3.
 */
export async function transcribeWithSaaras(
  input: SaarasTranscribeInput
): Promise<SaarasTranscribeResult> {
  const client = getSarvamClient();

  const languageCode =
    input.languageCode && STT_LANGUAGE_CODES.has(input.languageCode)
      ? (input.languageCode as SarvamAI.SpeechToTextLanguage)
      : ("unknown" as SarvamAI.SpeechToTextLanguage);

  const mode: SttMode =
    input.mode && isValidSttMode(input.mode) ? input.mode : "codemix";

  const keyterms = sanitizeKeyterms(input.keyterms);

  const response = await client.speechToText.transcribe({
    file: {
      data: input.buffer,
      filename: input.filename,
      contentType: input.contentType,
    },
    model: "saaras:v4",
    mode,
    language_code: languageCode,
    ...(keyterms ? { keyterms } : {}),
  });

  return {
    transcript: response.transcript ?? "",
    language_code: response.language_code ?? null,
    language_probability: response.language_probability ?? null,
    mode,
    model: "saaras:v4",
    request_id: response.request_id ?? null,
  };
}
