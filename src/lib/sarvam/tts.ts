import type { SarvamAI } from "sarvamai";
import { getLanguageOption, pickBulbulV4Speaker } from "@/lib/languages";
import { getSarvamClient } from "@/lib/sarvam/client";

const BULBUL_MAX_CHARS = 2400; // REST limit is 2,500 chars

function chunkForSpeech(text: string, maxChars = BULBUL_MAX_CHARS): string[] {
  const clean = text.trim();
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.split(/(?<=[.!?।\n])\s+/);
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

  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export interface SynthesizeSpeechInput {
  text: string;
  languageCode: string;
  speakerGender?: "Female" | "Male";
  speaker?: string;
  pace?: number;
}

export interface SynthesizeSpeechResult {
  audioBuffer: Buffer;
  contentType: "audio/mpeg";
  speaker: string;
  languageCode: string;
  model: "bulbul:v4-flash";
  requestId: string | null;
}

/**
 * Generate speech using Bulbul v4 Flash (`bulbul:v4-flash`) and valid v4 persona IDs.
 * Uses MP3 at 22050 Hz so files stay lightweight on slow Android connections.
 */
export async function synthesizeWithBulbul(
  input: SynthesizeSpeechInput
): Promise<SynthesizeSpeechResult> {
  const lang = getLanguageOption(input.languageCode);
  const speaker =
    input.speaker ?? pickBulbulV4Speaker(lang.code, input.speakerGender ?? "Female");
  const pace = Math.min(2.0, Math.max(0.5, input.pace ?? 1.0));
  const chunks = chunkForSpeech(input.text);

  const client = getSarvamClient();
  const audioBuffers: Buffer[] = [];
  let lastRequestId: string | null = null;

  for (const chunk of chunks) {
    const response = await client.textToSpeech.convert({
      text: chunk,
      language_code: lang.code as SarvamAI.TextToSpeechLanguage,
      model: "bulbul:v4-flash",
      // SDK 1.1.25 type union lags Dec 2026 Odia/Malayalam/Tamil/Telugu v4 IDs; cast safely.
      speaker: speaker as SarvamAI.TextToSpeechSpeaker,
      output_audio_codec: "mp3",
      speech_sample_rate: 22050,
      enable_preprocessing: true,
      pace,
    });

    const base64Audio = response.audios?.[0];
    if (!base64Audio) {
      throw new Error("Bulbul v4 Flash returned no audio bytes.");
    }
    audioBuffers.push(Buffer.from(base64Audio, "base64"));
    lastRequestId = response.request_id ?? null;
  }

  return {
    audioBuffer: Buffer.concat(audioBuffers),
    contentType: "audio/mpeg",
    speaker,
    languageCode: lang.code,
    model: "bulbul:v4-flash",
    requestId: lastRequestId,
  };
}
