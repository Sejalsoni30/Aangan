import { isGeminiConfigured } from "@/lib/gemini/client";

export type AiProvider = "gemini";

export class AiConfigError extends Error {
  constructor(
    message = "GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY to .env.local or deployment environment variables."
  ) {
    super(message);
    this.name = "AiConfigError";
  }
}

export function resolveAiProvider(): AiProvider | null {
  return isGeminiConfigured() ? "gemini" : null;
}

export function isAiConfigured(): boolean {
  return isGeminiConfigured();
}
