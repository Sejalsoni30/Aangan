import { connection } from "next/server";
import { mapAiError, synthesizeSpeech } from "@/lib/ai/service";
import { SUPPORTED_LANGUAGE_CODES } from "@/lib/languages";
import {
  PREVIEW_DOCUMENTS,
  PREVIEW_ORIGINAL_LANGUAGE,
  PREVIEW_ORIGINAL_TEXT,
  PREVIEW_SAMPLES,
} from "@/lib/preview-samples";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

interface CachedPreviewAudio {
  audioBuffer: Buffer;
  contentType: string;
}

type PreviewKind =
  | "original"
  | "translated"
  | "doc-prescription"
  | "doc-bill";

function parsePreviewKind(raw: string | null): PreviewKind {
  if (raw === "original") return "original";
  if (raw === "doc-prescription") return "doc-prescription";
  if (raw === "doc-bill") return "doc-bill";
  return "translated";
}

// Bounded in-memory cache for fixed curated landing previews
const previewAudioCache = new Map<string, CachedPreviewAudio>();

export async function GET(request: Request) {
  await connection();

  try {
    const url = new URL(request.url);
    const kind = parsePreviewKind(url.searchParams.get("kind"));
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
    const limit = checkRateLimit(`preview-tts:${clientIp}`, 40, 10 * 60 * 1000);
    if (!limit.allowed) {
      return Response.json(
        { error: "Too many preview requests. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    let sampleText = PREVIEW_ORIGINAL_TEXT;
    if (kind === "translated") {
      sampleText =
        PREVIEW_SAMPLES[targetLang]?.translatedNote ??
        PREVIEW_SAMPLES["en-IN"].translatedNote;
    } else if (kind === "doc-prescription") {
      sampleText =
        PREVIEW_DOCUMENTS.prescription.summaries[targetLang] ??
        PREVIEW_DOCUMENTS.prescription.summaries["en-IN"];
    } else if (kind === "doc-bill") {
      sampleText =
        PREVIEW_DOCUMENTS.bill.summaries[targetLang] ??
        PREVIEW_DOCUMENTS.bill.summaries["en-IN"];
    }

    const tts = await synthesizeSpeech({
      text: sampleText,
      languageCode: targetLang,
      speakerGender: "Female",
      pace: kind === "translated" ? 1.0 : 0.92,
    });

    if (previewAudioCache.size < 40) {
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
