import { SarvamAI, SarvamAIClient, SarvamAIError, SarvamAITimeoutError } from "sarvamai";
import { isDatabaseConfigError } from "@/lib/db/server";

export class SarvamConfigError extends Error {
  constructor(message = "SARVAM_API_KEY is not configured on the server.") {
    super(message);
    this.name = "SarvamConfigError";
  }
}

export interface MappedSarvamError {
  status: number;
  code: string;
  userMessage: string;
  retryable: boolean;
  requestId: string | null;
}

/**
 * Lazily construct the Sarvam SDK client on the server so Next.js builds
 * succeed even before runtime environment variables are populated.
 */
export function getSarvamClient(): SarvamAIClient {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) {
    throw new SarvamConfigError(
      "SARVAM_API_KEY is missing. Add it to .env.local and restart the dev server."
    );
  }

  return new SarvamAIClient({
    apiSubscriptionKey: apiKey,
    timeoutInSeconds: 30,
    maxRetries: 2,
  });
}

function extractBodyError(body: unknown): {
  code?: string;
  message?: string;
  requestId?: string | null;
} {
  if (!body || typeof body !== "object") return {};
  const record = body as Record<string, unknown>;

  if (record.error && typeof record.error === "object") {
    const errObj = record.error as Record<string, unknown>;
    return {
      code: typeof errObj.code === "string" ? errObj.code : undefined,
      message: typeof errObj.message === "string" ? errObj.message : undefined,
      requestId: typeof errObj.request_id === "string" ? errObj.request_id : null,
    };
  }

  return {
    code: typeof record.code === "string" ? record.code : undefined,
    message:
      typeof record.message === "string"
        ? record.message
        : typeof record.detail === "string"
          ? record.detail
          : undefined,
    requestId: typeof record.request_id === "string" ? record.request_id : null,
  };
}

/**
 * Map Sarvam SDK / HTTP errors into safe, plain-language user messages without
 * leaking API keys or internal stack traces.
 */
export function mapSarvamError(err: unknown): MappedSarvamError {
  if (isDatabaseConfigError(err)) {
    return {
      status: 500,
      code: "missing_database_config",
      userMessage: err instanceof Error ? err.message : "Database configuration missing.",
      retryable: false,
      requestId: null,
    };
  }

  if (err instanceof SarvamConfigError) {
    return {
      status: 500,
      code: "missing_api_key",
      userMessage:
        "Server setup is incomplete: SARVAM_API_KEY is not set in .env.local.",
      retryable: false,
      requestId: null,
    };
  }

  if (err instanceof SarvamAITimeoutError) {
    return {
      status: 504,
      code: "timeout",
      userMessage:
        "Sarvam took too long to respond. Check your connection and try again.",
      retryable: true,
      requestId: null,
    };
  }

  if (err instanceof SarvamAIError) {
    const status = err.statusCode ?? 500;
    const { code, message, requestId } = extractBodyError(err.body);

    if (status === 402 || code === "insufficient_quota_error") {
      return {
        status: 402,
        code: code ?? "insufficient_quota_error",
        userMessage:
          "Sarvam account credits are exhausted. Add credits in Sarvam Settings -> Billing.",
        retryable: false,
        requestId: requestId ?? null,
      };
    }

    if (
      status === 401 ||
      status === 403 ||
      err instanceof SarvamAI.ForbiddenError ||
      code === "invalid_api_key_error"
    ) {
      return {
        status: 500,
        code: code ?? "invalid_api_key_error",
        userMessage:
          "The server's SARVAM_API_KEY was rejected by Sarvam. Please verify .env.local.",
        retryable: false,
        requestId: requestId ?? null,
      };
    }

    if (status === 429) {
      if (code === "seat_budget_exhausted_error") {
        return {
          status: 429,
          code,
          userMessage:
            "This Sarvam workspace seat budget is exhausted. Please check your Sarvam billing limit.",
          retryable: false,
          requestId: requestId ?? null,
        };
      }
      return {
        status: 429,
        code: code ?? "rate_limit_exceeded_error",
        userMessage: "Too many voice requests right now. Please wait a few seconds and retry.",
        retryable: true,
        requestId: requestId ?? null,
      };
    }

    if (status === 400 || status === 413 || status === 422) {
      return {
        status,
        code: code ?? "invalid_request_error",
        userMessage:
          message ||
          "Could not process this audio clip. Keep it under 30 seconds and record clearly.",
        retryable: false,
        requestId: requestId ?? null,
      };
    }

    return {
      status: status >= 500 ? status : 502,
      code: code ?? "sarvam_upstream_error",
      userMessage:
        "Sarvam speech service had a temporary hiccup. Please try again in a moment.",
      retryable: true,
      requestId: requestId ?? null,
    };
  }

  return {
    status: 500,
    code: "unexpected_error",
    userMessage: "Something went wrong while transcribing your audio. Please try again.",
    retryable: true,
    requestId: null,
  };
}
