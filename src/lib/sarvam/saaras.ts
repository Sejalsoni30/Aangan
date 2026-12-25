import type { SarvamAI } from "sarvamai";
import { STT_LANGUAGE_CODES, isValidSttMode, type SttMode } from "@/lib/languages";
import { getSarvamClient } from "@/lib/sarvam/client";

export const MAX_AUDIO_BYTES = 4.5 * 1024 * 1024; // Fits Vercel Functions 4.5 MB limit

const MIME_TO_AUDIO: Record<string, { ext: string; mime: string }> = {
  "audio/webm": { ext: "webm", mime: "audio/webm" },
  "video/webm": { ext: "webm", mime: "audio/webm" },
  "audio/mp4": { ext: "mp4", mime: "audio/mp4" },
  "video/mp4": { ext: "mp4", mime: "audio/mp4" },
  "audio/x-m4a": { ext: "m4a", mime: "audio/x-m4a" },
  "audio/m4a": { ext: "m4a", mime: "audio/x-m4a" },
  "audio/ogg": { ext: "ogg", mime: "audio/ogg" },
  "audio/opus": { ext: "opus", mime: "audio/opus" },
  "audio/wav": { ext: "wav", mime: "audio/wav" },
  "audio/x-wav": { ext: "wav", mime: "audio/wav" },
  "audio/wave": { ext: "wav", mime: "audio/wav" },
  "audio/mpeg": { ext: "mp3", mime: "audio/mpeg" },
  "audio/mp3": { ext: "mp3", mime: "audio/mpeg" },
  "audio/aac": { ext: "aac", mime: "audio/aac" },
  "audio/x-aac": { ext: "aac", mime: "audio/aac" },
  "audio/flac": { ext: "flac", mime: "audio/flac" },
  "audio/x-flac": { ext: "flac", mime: "audio/flac" },
  "audio/amr": { ext: "amr", mime: "audio/amr" },
};

const EXT_TO_AUDIO: Record<string, { ext: string; mime: string }> = {
  webm: { ext: "webm", mime: "audio/webm" },
  mp4: { ext: "mp4", mime: "audio/mp4" },
  m4a: { ext: "m4a", mime: "audio/x-m4a" },
  ogg: { ext: "ogg", mime: "audio/ogg" },
  opus: { ext: "opus", mime: "audio/opus" },
  wav: { ext: "wav", mime: "audio/wav" },
  mp3: { ext: "mp3", mime: "audio/mpeg" },
  aac: { ext: "aac", mime: "audio/aac" },
  flac: { ext: "flac", mime: "audio/flac" },
  amr: { ext: "amr", mime: "audio/amr" },
};

export function resolveAudioFormat(
  rawMime: string | undefined,
  rawName: string | undefined
): { filename: string; contentType: string } | null {
  const baseMime = (rawMime ?? "").split(";")[0]?.trim().toLowerCase();
  if (baseMime && MIME_TO_AUDIO[baseMime]) {
    const match = MIME_TO_AUDIO[baseMime];
    return { filename: `recording.${match.ext}`, contentType: match.mime };
  }

  const ext = (rawName ?? "").split(".").pop()?.trim().toLowerCase();
  if (ext && EXT_TO_AUDIO[ext]) {
    const match = EXT_TO_AUDIO[ext];
    return { filename: `recording.${match.ext}`, contentType: match.mime };
  }

  return null;
}

export function sanitizeKeyterms(raw: string[] | undefined): string[] | undefined {
  if (!raw || raw.length === 0) return undefined;
  const cleaned = Array.from(
    new Set(
      raw
        .map((term) => term.trim())
        .filter((term) => term.length > 0 && term.length <= 64)
    )
  ).slice(0, 50);

  return cleaned.length > 0 ? cleaned : undefined;
}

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
