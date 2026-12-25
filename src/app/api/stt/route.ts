import { metric } from "@vercel/functions";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { mapSarvamError } from "@/lib/sarvam/client";
import {
  MAX_AUDIO_BYTES,
  resolveAudioFormat,
  transcribeWithSaaras,
} from "@/lib/sarvam/saaras";

const STT_RATE_LIMIT_MAX = 20;
const STT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

function parseKeytermsField(rawValue: FormDataEntryValue | null): string[] | undefined {
  if (typeof rawValue !== "string") return undefined;
  const trimmed = rawValue.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === "string");
      }
    } catch {
      return undefined;
    }
  }

  return trimmed
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  const clientIp = getClientIp(request);
  const limit = checkRateLimit(
    `stt:${clientIp}`,
    STT_RATE_LIMIT_MAX,
    STT_RATE_LIMIT_WINDOW_MS
  );

  if (!limit.allowed) {
    metric("stt.requests", 1, { outcome: "rate_limited" });
    return Response.json(
      {
        error: "You have made several quick voice tests. Please wait a minute and try again.",
        code: "client_rate_limited",
        retryable: true,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  try {
    const formData = await request.formData();
    const audioEntry = formData.get("file");

    if (!(audioEntry instanceof File)) {
      metric("stt.requests", 1, { outcome: "invalid_input" });
      return Response.json(
        {
          error: "No audio file was received. Please record or select an audio clip first.",
          code: "missing_audio",
          retryable: false,
        },
        { status: 400 }
      );
    }

    if (audioEntry.size === 0) {
      metric("stt.requests", 1, { outcome: "empty_audio" });
      return Response.json(
        {
          error: "Your recording looks empty. Please speak for at least a second and try again.",
          code: "empty_audio",
          retryable: false,
        },
        { status: 400 }
      );
    }

    if (audioEntry.size > MAX_AUDIO_BYTES) {
      metric("stt.requests", 1, { outcome: "payload_too_large" });
      return Response.json(
        {
          error: "Audio file is larger than 4.5 MB. Please keep clips under 30 seconds.",
          code: "audio_too_large",
          retryable: false,
        },
        { status: 413 }
      );
    }

    const format = resolveAudioFormat(audioEntry.type, audioEntry.name);
    if (!format) {
      metric("stt.requests", 1, { outcome: "unsupported_format" });
      return Response.json(
        {
          error:
            "Unsupported audio format. Please record in the browser or upload WAV, MP3, M4A, MP4, OGG, or WebM.",
          code: "unsupported_audio_format",
          retryable: false,
        },
        { status: 400 }
      );
    }

    const languageRaw = formData.get("language_code");
    const modeRaw = formData.get("mode");
    const keyterms = parseKeytermsField(formData.get("keyterms"));

    const buffer = Buffer.from(await audioEntry.arrayBuffer());
    const result = await transcribeWithSaaras({
      buffer,
      filename: format.filename,
      contentType: format.contentType,
      languageCode: typeof languageRaw === "string" ? languageRaw : "unknown",
      mode: typeof modeRaw === "string" ? modeRaw : "codemix",
      keyterms,
    });

    const durationMs = Math.round(performance.now() - startedAt);
    metric("stt.requests", 1, {
      outcome: "success",
      mode: result.mode,
    });
    metric("stt.duration_ms", durationMs, { outcome: "success" });

    return Response.json({
      ...result,
      duration_ms: durationMs,
    });
  } catch (err) {
    const mapped = mapSarvamError(err);
    const durationMs = Math.round(performance.now() - startedAt);
    metric("stt.requests", 1, { outcome: "error", code: mapped.code });
    metric("stt.duration_ms", durationMs, { outcome: "error" });

    return Response.json(
      {
        error: mapped.userMessage,
        code: mapped.code,
        retryable: mapped.retryable,
        request_id: mapped.requestId,
      },
      { status: mapped.status }
    );
  }
}
