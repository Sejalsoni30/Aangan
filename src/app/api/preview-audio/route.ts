import { connection } from "next/server";
import { mapAiError, synthesizeSpeech } from "@/lib/ai/service";
import { SUPPORTED_LANGUAGE_CODES } from "@/lib/languages";
import {
  PREVIEW_ORIGINAL_LANGUAGE,
  PREVIEW_ORIGINAL_TEXT,
  PREVIEW_SAMPLES,
} from "@/lib/preview-samples";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

interface CachedPreviewAudio {
  audioBuffer: Buffer;
  contentType: string;
}

// Bounded in-memory cache (at most 12 fixed landing preview clips)
const previewAudioCache = new Map<string, CachedPreviewAudio>();

export async function GET(request: Request) {
  await connection();

  try {
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") === "original" ? "original" : "translated";
    const requestedLang = url.searchParams.get("lang")?.trim() || "en-IN";
    const targetLang =
      kind === "original"
        ? PREVIEW_ORIGINAL_LANGUAGE
        : SUPPORTED_LANGUAGE_CODES.has(requestedLang)
          ? requestedLang
          : "en-IN";

    const cacheKey = `${kind}:${targetLang}`;
    const cached = previewAudioCache.get(cacheKey);
    if (cached) {
      return new Response(new Uint8Array(cached.audioBuffer), {
        headers: {
          "Content-Type": cached.contentType,
          "Cache-Control": "public, max-age=3600",
          "X-Aangan-Audio-Source": "gemini-cache",
        },
      });
    }

    const clientIp = getClientIp(request);
    const limit = checkRateLimit(`preview-tts:${clientIp}`, 30, 10 * 60 * 1000);
    if (!limit.allowed) {
      return Response.json(
        { error: "Too many preview requests. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const sampleText =
      kind === "original"
        ? PREVIEW_ORIGINAL_TEXT
        : (PREVIEW_SAMPLES[targetLang]?.translatedNote ??
            PREVIEW_SAMPLES["en-IN"].translatedNote);

    const tts = await synthesizeSpeech({
      text: sampleText,
      languageCode: targetLang,
      speakerGender: "Female",
      pace: kind === "original" ? 0.92 : 1.0,
    });

    if (previewAudioCache.size < 16) {
      previewAudioCache.set(cacheKey, {
        audioBuffer: tts.audioBuffer,
        contentType: tts.contentType,
      });
    }

    return new Response(new Uint8Array(tts.audioBuffer), {
      headers: {
        "Content-Type": tts.contentType,
        "Cache-Control": "public, max-age=3600",
        "X-Aangan-Audio-Source": tts.model,
      },
    });
  } catch (err) {
    const mapped = mapAiError(err);
    return Response.json(
      { error: mapped.userMessage, code: mapped.code },
      { status: mapped.code === "missing_api_key" ? 503 : mapped.status }
    );
  }
}
