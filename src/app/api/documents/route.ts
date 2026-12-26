import { randomUUID } from "node:crypto";
import { metric } from "@vercel/functions";
import { AiConfigError, resolveAiProvider } from "@/lib/ai/config";
import {
  extractDocumentSyncWithGemini,
  mapAiError,
  synthesizeSpeech,
  translateFamilyText,
} from "@/lib/ai/service";
import { extensionForAudioContentType } from "@/lib/audio/format";
import { NotFoundAccessError, resolveAccessToken } from "@/lib/courtyard-service";
import { getDbAdmin } from "@/lib/db/server";
import { uploadPrivateBytes } from "@/lib/db/storage";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { submitDocumentExtractJob } from "@/lib/sarvam/doc-ai";
import type { DocumentRow } from "@/lib/types";

const MAX_DOC_BYTES = 4.5 * 1024 * 1024;
const ALLOWED_DOC_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/tiff",
  "application/pdf",
]);

function normalizeDocFormat(
  file: File
): { filename: string; contentType: string } | null {
  const mime = (file.type || "").split(";")[0]?.trim().toLowerCase();
  if (mime === "image/jpg" || mime === "image/jpeg") {
    return { filename: "document.jpg", contentType: "image/jpeg" };
  }
  if (mime === "image/png") {
    return { filename: "document.png", contentType: "image/png" };
  }
  if (mime === "image/webp") {
    return { filename: "document.webp", contentType: "image/webp" };
  }
  if (mime === "image/tiff") {
    return { filename: "document.tiff", contentType: "image/tiff" };
  }
  if (mime === "application/pdf") {
    return { filename: "document.pdf", contentType: "application/pdf" };
  }

  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") {
    return { filename: "document.jpg", contentType: "image/jpeg" };
  }
  if (ext === "png") {
    return { filename: "document.png", contentType: "image/png" };
  }
  if (ext === "webp") {
    return { filename: "document.webp", contentType: "image/webp" };
  }
  if (ext === "pdf") {
    return { filename: "document.pdf", contentType: "application/pdf" };
  }
  if (!ALLOWED_DOC_TYPES.has(mime)) return null;
  return { filename: file.name || "document.jpg", contentType: mime };
}

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const limit = checkRateLimit(`docs:${clientIp}`, 10, 10 * 60 * 1000);
  if (!limit.allowed) {
    metric("documents.submitted", 1, { outcome: "rate_limited" });
    return Response.json(
      { error: "Too many document scans recently. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const formData = await request.formData();
    const token = formData.get("token");
    const file = formData.get("file");
    const langOverride = formData.get("language_code");

    if (typeof token !== "string" || !token.trim()) {
      return Response.json({ error: "Missing member token." }, { status: 400 });
    }
    if (!(file instanceof File) || file.size === 0) {
      return Response.json(
        { error: "Please upload or photograph a letter, bill, or prescription." },
        { status: 400 }
      );
    }
    if (file.size > MAX_DOC_BYTES) {
      return Response.json(
        { error: "Image is larger than 4.5 MB. Please upload a smaller photo." },
        { status: 413 }
      );
    }

    const format = normalizeDocFormat(file);
    if (!format) {
      return Response.json(
        { error: "Unsupported format. Please upload a JPG, PNG, WebP, or PDF." },
        { status: 400 }
      );
    }

    const aiProvider = resolveAiProvider();
    if (!aiProvider) {
      throw new AiConfigError();
    }

    const resolved = await resolveAccessToken(token);
    const languageCode =
      typeof langOverride === "string" && langOverride.trim()
        ? langOverride.trim()
        : resolved.viewer.language_code;

    const buffer = Buffer.from(await file.arrayBuffer());
    const db = getDbAdmin();

    if (aiProvider === "gemini") {
      const docId = randomUUID();
      let storagePath: string | null = null;
      try {
        const candidatePath = `courtyards/${resolved.courtyard.id}/documents/${docId}-${format.filename}`;
        await uploadPrivateBytes(candidatePath, buffer, format.contentType);
        storagePath = candidatePath;
      } catch {
        // Proceed even if photo bytes exceed blob cache
      }

      const { extracted, englishReadback } = await extractDocumentSyncWithGemini({
        buffer,
        contentType: format.contentType,
      });

      const translated = await translateFamilyText({
        text: englishReadback,
        sourceLanguageCode: "en-IN",
        targetLanguageCode: languageCode,
        speakerGender: resolved.viewer.speaker_gender,
        preferFormal: true,
      });

      let readbackAudioPath: string | null = null;
      try {
        const tts = await synthesizeSpeech({
          text: translated.translatedText,
          languageCode,
          speakerGender: resolved.viewer.speaker_gender,
          pace: 0.9,
        });
        const ext = extensionForAudioContentType(tts.contentType);
        const audioPath = `courtyards/${resolved.courtyard.id}/documents/${docId}-readback.${ext}`;
        await uploadPrivateBytes(audioPath, tts.audioBuffer, tts.contentType);
        readbackAudioPath = audioPath;
      } catch {
        // Non-fatal; text readback is still available
      }

      const { data: docRow, error: insertErr } = await db
        .from<DocumentRow>("documents")
        .insert({
          id: docId,
          courtyard_id: resolved.courtyard.id,
          member_id: resolved.viewer.id,
          sarvam_job_id: `gemini-${docId}`,
          storage_path: storagePath,
          language_code: languageCode,
          status: "completed",
          extracted_json: extracted,
          readback_text: translated.translatedText,
          readback_audio_path: readbackAudioPath,
        })
        .select("*")
        .single();

      if (insertErr || !docRow) {
        throw new Error(insertErr?.message ?? "Failed to save scanned document.");
      }

      metric("documents.submitted", 1, { outcome: "success", provider: "gemini" });
      return Response.json({ document: docRow }, { status: 201 });
    }

    // Async Sarvam Document AI fallback when Sarvam is active
    const job = await submitDocumentExtractJob({
      buffer,
      filename: format.filename,
      contentType: format.contentType,
      languageCode,
    });

    let storagePath: string | null = null;
    try {
      const candidatePath = `courtyards/${resolved.courtyard.id}/documents/${job.jobId}-${format.filename}`;
      await uploadPrivateBytes(candidatePath, buffer, format.contentType);
      storagePath = candidatePath;
    } catch {
      // Proceed even if storage upload fails
    }

    const { data: docRow, error: insertErr } = await db
      .from<DocumentRow>("documents")
      .insert({
        courtyard_id: resolved.courtyard.id,
        member_id: resolved.viewer.id,
        sarvam_job_id: job.jobId,
        storage_path: storagePath,
        language_code: languageCode,
        status: job.status,
      })
      .select("*")
      .single();

    if (insertErr || !docRow) {
      throw new Error(insertErr?.message ?? "Failed to save document job.");
    }

    metric("documents.submitted", 1, { outcome: "success", provider: "sarvam" });
    return Response.json({ document: docRow }, { status: 201 });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const mapped = mapAiError(err);
    metric("documents.submitted", 1, { outcome: "error", code: mapped.code });
    return Response.json(
      { error: mapped.userMessage, retryable: mapped.retryable },
      { status: mapped.status }
    );
  }
}
