import { metric } from "@vercel/functions";
import { NotFoundAccessError, processFamilyNote } from "@/lib/courtyard-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { mapSarvamError } from "@/lib/sarvam/client";
import { MAX_AUDIO_BYTES, resolveAudioFormat } from "@/lib/sarvam/saaras";

export async function POST(request: Request) {
  const startedAt = performance.now();
  const clientIp = getClientIp(request);
  const limit = checkRateLimit(`notes:${clientIp}`, 25, 10 * 60 * 1000);
  if (!limit.allowed) {
    metric("notes.created", 1, { outcome: "rate_limited" });
    return Response.json(
      {
        error: "Too many notes submitted quickly. Please wait a minute and try again.",
        retryable: true,
      },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const formData = await request.formData();
    const token = formData.get("token");
    if (typeof token !== "string" || !token.trim()) {
      return Response.json(
        { error: "Missing family member access token." },
        { status: 400 }
      );
    }

    const fileEntry = formData.get("file");
    const typedTextRaw = formData.get("text");
    const languageRaw = formData.get("language_code");
    const durationRaw = formData.get("duration_seconds");

    const spokenLanguageOverride =
      typeof languageRaw === "string" && languageRaw.trim()
        ? languageRaw.trim()
        : undefined;
    const durationSeconds =
      typeof durationRaw === "string" && !Number.isNaN(Number(durationRaw))
        ? Number(durationRaw)
        : undefined;

    if (fileEntry instanceof File && fileEntry.size > 0) {
      if (fileEntry.size > MAX_AUDIO_BYTES) {
        return Response.json(
          { error: "Voice note is larger than 4.5 MB. Keep recordings under 30 seconds." },
          { status: 413 }
        );
      }
      const format = resolveAudioFormat(fileEntry.type, fileEntry.name);
      if (!format) {
        return Response.json(
          { error: "Unsupported audio format. Use browser recording, WAV, MP3, WebM, or M4A." },
          { status: 400 }
        );
      }

      const buffer = Buffer.from(await fileEntry.arrayBuffer());
      const created = await processFamilyNote({
        token,
        audioBuffer: buffer,
        audioFilename: format.filename,
        audioContentType: format.contentType,
        spokenLanguageOverride,
        durationSeconds,
      });

      const durationMs = Math.round(performance.now() - startedAt);
      metric("notes.created", 1, { outcome: "success", input: "voice" });
      metric("notes.duration_ms", durationMs, { outcome: "success" });

      return Response.json({ ...created, duration_ms: durationMs }, { status: 201 });
    }

    const typedText = typeof typedTextRaw === "string" ? typedTextRaw.trim() : "";
    if (!typedText) {
      return Response.json(
        { error: "Please record a voice note or type a short message." },
        { status: 400 }
      );
    }

    const created = await processFamilyNote({
      token,
      typedText: typedText.slice(0, 1500),
      spokenLanguageOverride,
    });

    const durationMs = Math.round(performance.now() - startedAt);
    metric("notes.created", 1, { outcome: "success", input: "text" });
    metric("notes.duration_ms", durationMs, { outcome: "success" });

    return Response.json({ ...created, duration_ms: durationMs }, { status: 201 });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const mapped = mapSarvamError(err);
    const message =
      mapped.code === "unexpected_error" && err instanceof Error
        ? err.message
        : mapped.userMessage;

    metric("notes.created", 1, { outcome: "error", code: mapped.code });
    return Response.json(
      { error: message, code: mapped.code, retryable: mapped.retryable },
      { status: mapped.status }
    );
  }
}
