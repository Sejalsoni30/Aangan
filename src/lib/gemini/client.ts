import {
  ApiError,
  GoogleGenAI,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from "@google/genai";

export class GeminiConfigError extends Error {
  constructor(
    message = "GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY to .env.local or deployment environment variables."
  ) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

export function getGeminiApiKey(): string | null {
  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    null
  );
}

export function isGeminiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

export function getPrimaryGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.6-flash";
}

export function getGeminiModelCandidates(): string[] {
  const configured = process.env.GEMINI_MODEL?.trim();
  const candidates = [
    configured,
    "gemini-3.6-flash",
    "gemini-3.8-flash",
    "gemini-3-flash-preview",
    "gemini-2.5-flash",
  ].filter((m): m is string => Boolean(m));
  return Array.from(new Set(candidates));
}

export function getGeminiTtsModelCandidates(): string[] {
  const configured = process.env.GEMINI_TTS_MODEL?.trim();
  const candidates = [
    configured,
    "gemini-3.8-flash-tts",
    "gemini-2.5-flash-preview-tts",
  ].filter((m): m is string => Boolean(m));
  return Array.from(new Set(candidates));
}

export function getGeminiClient(opts?: { apiVersion?: string }): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new GeminiConfigError();
  }
  return new GoogleGenAI({
    apiKey,
    ...(opts?.apiVersion ? { apiVersion: opts.apiVersion } : {}),
  });
}

function isModelNotFoundError(err: unknown): boolean {
  if (err instanceof ApiError && err.status === 404) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return (
    msg.includes("not found") ||
    msg.includes("is not supported for generatecontent") ||
    msg.includes("model not available")
  );
}

/**
 * Call Gemini `models.generateContent` cleanly, falling back across configured
 * model candidates ONLY if the API reports a 404/unsupported model for this key tier.
 */
export async function generateGeminiWithFallback(params: {
  contents: GenerateContentParameters["contents"];
  config?: GenerateContentParameters["config"];
  models?: string[];
  apiVersion?: string;
}): Promise<{ response: GenerateContentResponse; model: string }> {
  const client = getGeminiClient(
    params.apiVersion ? { apiVersion: params.apiVersion } : undefined
  );
  const candidates = params.models ?? getGeminiModelCandidates();

  let lastErr: unknown;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    try {
      const response = await client.models.generateContent({
        model,
        contents: params.contents,
        ...(params.config ? { config: params.config } : {}),
      });
      return { response, model };
    } catch (err) {
      lastErr = err;
      const hasMore = i < candidates.length - 1;
      if (hasMore && isModelNotFoundError(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error("Gemini request failed.");
}
