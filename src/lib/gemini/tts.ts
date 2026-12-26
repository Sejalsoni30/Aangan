import { normalizeSynthesizedAudio } from "@/lib/audio/format";
import {
  generateGeminiWithFallback,
  getGeminiTtsModelCandidates,
} from "@/lib/gemini/client";
import { getLanguageOption } from "@/lib/languages";

const GEMINI_PREBUILT_VOICES = new Set([
  "Kore",
  "Aoede",
  "Zephyr",
  "Leda",
  "Orus",
  "Fenrir",
  "Puck",
  "Charon",
]);

function pickGeminiVoice(
  speakerGender: "Female" | "Male",
  requestedSpeaker?: string
): string {
  if (requestedSpeaker && GEMINI_PREBUILT_VOICES.has(requestedSpeaker)) {
    return requestedSpeaker;
  }
  return speakerGender === "Male" ? "Orus" : "Kore";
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
  contentType: string;
  speaker: string;
  languageCode: string;
  model: string;
  requestId: string | null;
}

/**
 * Generate speech audio using Gemini native TTS (`gemini-3.8-flash-tts` on `v1beta`),
 * wrapping raw 24 kHz PCM into standard WAV bytes when needed so all browsers play natively.
 */
export async function synthesizeWithGemini(
  input: SynthesizeSpeechInput
): Promise<SynthesizeSpeechResult> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error("Cannot synthesize speech from empty text.");
  }

  const lang = getLanguageOption(input.languageCode);
  const voiceName = pickGeminiVoice(input.speakerGender ?? "Female", input.speaker);
  const pace = input.pace ?? 1.0;

  const styleCue =
    pace <= 0.94
      ? `Speak the following ${lang.label} message gently, warmly, and at a calm, easy-to-follow pace for an elder:`
      : `Speak the following ${lang.label} family voice message naturally and warmly:`;

  const { response, model } = await generateGeminiWithFallback({
    apiVersion: "v1beta",
    models: getGeminiTtsModelCandidates(),
    contents: [
      {
        text: `${styleCue}\n\n${cleanText}`,
      },
    ],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName,
          },
        },
        languageCode: lang.code,
      },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((p) => Boolean(p.inlineData?.data));
  const base64Audio = audioPart?.inlineData?.data;

  if (!base64Audio) {
    throw new Error("Gemini TTS returned no audio data.");
  }

  const rawBuffer = Buffer.from(base64Audio, "base64");
  const normalized = normalizeSynthesizedAudio(
    rawBuffer,
    audioPart?.inlineData?.mimeType
  );

  return {
    audioBuffer: normalized.audioBuffer,
    contentType: normalized.contentType,
    speaker: voiceName,
    languageCode: lang.code,
    model,
    requestId: response.responseId ?? null,
  };
}
