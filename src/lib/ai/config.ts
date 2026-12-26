import { isGeminiConfigured } from "@/lib/gemini/client";

export type AiProvider = "gemini" | "sarvam";

export class AiConfigError extends Error {
  constructor(
    message = "No AI API key configured. Add GEMINI_API_KEY (or SARVAM_API_KEY) to .env.local or deployment environment variables."
  ) {
    super(message);
    this.name = "AiConfigError";
  }
}

export function isSarvamConfigured(): boolean {
  return Boolean(process.env.SARVAM_API_KEY?.trim());
}

/**
 * Resolve the active AI provider.
 * Set `AI_PROVIDER=gemini|sarvam` to force a backend, otherwise automatically
 * chooses Gemini whenever `GEMINI_API_KEY` is configured and falls back to Sarvam.
 */
export function resolveAiProvider(): AiProvider | null {
  const forced = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (forced === "gemini") {
    return isGeminiConfigured() ? "gemini" : null;
  }
  if (forced === "sarvam") {
    return isSarvamConfigured() ? "sarvam" : null;
  }

  if (isGeminiConfigured()) return "gemini";
  if (isSarvamConfigured()) return "sarvam";
  return null;
}

export function isAiConfigured(): boolean {
  return resolveAiProvider() !== null;
}
