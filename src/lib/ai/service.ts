import { ApiError } from "@google/genai";
import { AiConfigError, resolveAiProvider, type AiProvider } from "@/lib/ai/config";
import { isDatabaseConfigError } from "@/lib/db/server";
import { GeminiConfigError } from "@/lib/gemini/client";
import { dictatePostCallWithGemini } from "@/lib/gemini/dictate";
import { extractDocumentWithGemini } from "@/lib/gemini/doc-ai";
import { transcribeWithGemini } from "@/lib/gemini/stt";
import {
  extractThreadsWithGemini,
  generateCallPrepBriefWithGemini,
} from "@/lib/gemini/threads";
import { translateWithGemini } from "@/lib/gemini/translate";
import { synthesizeWithGemini } from "@/lib/gemini/tts";
import { scoreThreadWithGemini } from "@/lib/gemini/urgency";
import { mapSarvamError, type MappedSarvamError } from "@/lib/sarvam/client";
import { dictatePostCallRecap } from "@/lib/sarvam/dictate";
import { scoreThreadWithPrism } from "@/lib/sarvam/prism";
import { transcribeWithSaaras } from "@/lib/sarvam/saaras";
import {
  extractThreadsWithSarvam105B,
  generateCallPrepBrief,
} from "@/lib/sarvam/threads";
import { translateText } from "@/lib/sarvam/translate";
import { synthesizeWithBulbul } from "@/lib/sarvam/tts";
import type { SttMode } from "@/lib/languages";
import type { MemberRow, ThreadCategory, ThreadRow } from "@/lib/types";

function requireProvider(): AiProvider {
  const provider = resolveAiProvider();
  if (!provider) {
    throw new AiConfigError();
  }
  return provider;
}

export function mapAiError(err: unknown): MappedSarvamError {
  if (isDatabaseConfigError(err)) {
    return {
      status: 500,
      code: "missing_database_config",
      userMessage:
        err instanceof Error ? err.message : "Database configuration missing.",
      retryable: false,
      requestId: null,
    };
  }

  if (err instanceof AiConfigError || err instanceof GeminiConfigError) {
    return {
      status: 500,
      code: "missing_api_key",
      userMessage: err.message,
      retryable: false,
      requestId: null,
    };
  }

  if (err instanceof ApiError) {
    const status = err.status || 500;
    if (status === 401 || status === 403) {
      return {
        status: 500,
        code: "invalid_gemini_api_key",
        userMessage:
          "The server's GEMINI_API_KEY was rejected by Google AI. Please verify the key in .env.local or deployment settings.",
        retryable: false,
        requestId: null,
      };
    }
    if (status === 429) {
      return {
        status: 429,
        code: "gemini_rate_limited",
        userMessage:
          "Gemini API quota or rate limit reached. Please wait a few seconds and try again.",
        retryable: true,
        requestId: null,
      };
    }
    if (status === 400 || status === 413) {
      return {
        status,
        code: "invalid_request",
        userMessage:
          "Could not process this media clip. Keep recordings under 30 seconds or photos under 4.5 MB.",
        retryable: false,
        requestId: null,
      };
    }
    return {
      status: status >= 500 ? status : 502,
      code: "gemini_upstream_error",
      userMessage:
        "Gemini AI service had a temporary hiccup. Please try again in a moment.",
      retryable: true,
      requestId: null,
    };
  }

  return mapSarvamError(err);
}

export async function transcribeSpeech(input: {
  buffer: Buffer;
  filename: string;
  contentType: string;
  languageCode?: string;
  mode?: string;
  keyterms?: string[];
}): Promise<{
  transcript: string;
  language_code: string | null;
  language_probability: number | null;
  mode: SttMode | string;
  model: string;
  request_id: string | null;
}> {
  const provider = requireProvider();
  if (provider === "gemini") {
    return transcribeWithGemini(input);
  }
  return transcribeWithSaaras(input);
}

export async function translateFamilyText(input: {
  text: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
  speakerGender?: "Female" | "Male";
  preferFormal?: boolean;
}): Promise<{
  translatedText: string;
  sourceLanguageCode: string;
  model: string;
}> {
  const provider = requireProvider();
  if (provider === "gemini") {
    return translateWithGemini(input);
  }
  return translateText(input);
}

export async function synthesizeSpeech(input: {
  text: string;
  languageCode: string;
  speakerGender?: "Female" | "Male";
  speaker?: string;
  pace?: number;
}): Promise<{
  audioBuffer: Buffer;
  contentType: string;
  speaker: string;
  languageCode: string;
  model: string;
  requestId: string | null;
}> {
  const provider = requireProvider();
  if (provider === "gemini") {
    return synthesizeWithGemini(input);
  }
  return synthesizeWithBulbul(input);
}

export async function extractFamilyThreads(params: {
  transcript: string;
  englishTranscript?: string;
  authorName: string;
  authorRelation: string;
  members: Pick<MemberRow, "name" | "relation">[];
}): Promise<
  Array<{
    person: string;
    category: ThreadCategory;
    summary: string;
    stated_date: string | null;
    source_sentence: string;
  }>
> {
  const provider = requireProvider();
  if (provider === "gemini") {
    return extractThreadsWithGemini(params);
  }
  return extractThreadsWithSarvam105B(params);
}

export async function buildCallPrepBrief(params: {
  targetMember: Pick<MemberRow, "name" | "relation">;
  openThreads: Pick<
    ThreadRow,
    "category" | "summary" | "stated_date" | "source_sentence"
  >[];
  viewerLanguageCode: string;
}): Promise<{ why: string; thingsToAsk: string[] }> {
  const provider = requireProvider();
  if (provider === "gemini") {
    return generateCallPrepBriefWithGemini(params);
  }
  return generateCallPrepBrief(params);
}

export async function scoreThreadUrgency(input: {
  person: string;
  category: string;
  summary: string;
  statedDate: string | null;
  sourceSentence: string;
}): Promise<{ urgencyProb: number; urgencyScore: number }> {
  const provider = requireProvider();
  if (provider === "gemini") {
    return scoreThreadWithGemini(input);
  }
  return scoreThreadWithPrism(input);
}

export async function processDictateRecap(params: {
  buffer: Buffer;
  filename: string;
  contentType: string;
  languageCode: string;
  memberNames: string[];
  openThreads: Pick<ThreadRow, "id" | "person_name" | "summary" | "category">[];
}) {
  const provider = requireProvider();
  if (provider === "gemini") {
    return dictatePostCallWithGemini(params);
  }
  return dictatePostCallRecap(params);
}

export async function extractDocumentSyncWithGemini(params: {
  buffer: Buffer;
  contentType: string;
}) {
  return extractDocumentWithGemini(params);
}
