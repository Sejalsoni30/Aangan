import { z } from "zod";
import {
  mapAiError,
  scoreThreadUrgency,
  synthesizeSpeech,
  translateFamilyText,
} from "@/lib/ai/service";
import { extensionForAudioContentType } from "@/lib/audio/format";
import { NotFoundAccessError, resolveAccessToken } from "@/lib/courtyard-service";
import { getDbAdmin } from "@/lib/db/server";
import { uploadPrivateBytes } from "@/lib/db/storage";
import {
  checkDocumentJob,
  DOCUMENT_SAFETY_DISCLAIMER,
} from "@/lib/sarvam/doc-ai";
import type { DocumentRow, ThreadRow } from "@/lib/types";

const ShareDocSchema = z.object({
  token: z.string().min(1),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const url = new URL(request.url);
    const token = url.searchParams.get("token")?.trim();
    if (!token) {
      return Response.json({ error: "Missing access token." }, { status: 401 });
    }

    const resolved = await resolveAccessToken(token);
    const db = getDbAdmin();

    const { data: docRow } = await db
      .from<DocumentRow>("documents")
      .select("*")
      .eq("id", id)
      .eq("courtyard_id", resolved.courtyard.id)
      .maybeSingle();

    if (!docRow) {
      return Response.json({ error: "Document not found." }, { status: 404 });
    }

    if (
      ["completed", "partially_completed", "failed", "rejected"].includes(
        docRow.status
      ) &&
      docRow.readback_text
    ) {
      return Response.json({ document: docRow });
    }

    const checked = await checkDocumentJob(docRow.sarvam_job_id);
    if (!["completed", "partially_completed", "failed", "rejected"].includes(checked.status)) {
      if (checked.status !== docRow.status) {
        await db
          .from<DocumentRow>("documents")
          .update({ status: checked.status })
          .eq("id", docRow.id);
      }
      return Response.json({
        document: { ...docRow, status: checked.status },
      });
    }

    if (checked.status === "failed" || checked.status === "rejected") {
      const { data: failedRow } = await db
        .from<DocumentRow>("documents")
        .update({ status: checked.status })
        .eq("id", docRow.id)
        .select("*")
        .single();
      return Response.json({ document: failedRow ?? { ...docRow, status: checked.status } });
    }

    const targetLang = docRow.language_code || resolved.viewer.language_code;
    const englishReadback =
      checked.englishReadback ?? `Paper scanned. ${DOCUMENT_SAFETY_DISCLAIMER}`;

    const translated = await translateFamilyText({
      text: englishReadback,
      sourceLanguageCode: "en-IN",
      targetLanguageCode: targetLang,
      speakerGender: resolved.viewer.speaker_gender,
      preferFormal: true,
    });

    let readbackAudioPath: string | null = null;
    try {
      const tts = await synthesizeSpeech({
        text: translated.translatedText,
        languageCode: targetLang,
        speakerGender: resolved.viewer.speaker_gender,
        pace: 0.9,
      });
      const ext = extensionForAudioContentType(tts.contentType);
      const audioPath = `courtyards/${resolved.courtyard.id}/documents/${docRow.id}-readback.${ext}`;
      await uploadPrivateBytes(audioPath, tts.audioBuffer, tts.contentType);
      readbackAudioPath = audioPath;
    } catch {
      // Non-fatal; text readback is still available
    }

    const { data: updatedDoc } = await db
      .from<DocumentRow>("documents")
      .update({
        status: checked.status,
        extracted_json: checked.extracted,
        readback_text: translated.translatedText,
        readback_audio_path: readbackAudioPath,
      })
      .eq("id", docRow.id)
      .select("*")
      .single();

    return Response.json({ document: updatedDoc });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const mapped = mapAiError(err);
    return Response.json({ error: mapped.userMessage }, { status: mapped.status });
  }
}

/**
 * Share a scanned document summary to the family courtyard as a grounded thread.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const json = await request.json();
    const parsed = ShareDocSchema.safeParse(json);
    if (!parsed.success) {
      return Response.json({ error: "Missing access token." }, { status: 400 });
    }

    const resolved = await resolveAccessToken(parsed.data.token);
    const db = getDbAdmin();

    const { data: docRow } = await db
      .from<DocumentRow>("documents")
      .select("*")
      .eq("id", id)
      .eq("courtyard_id", resolved.courtyard.id)
      .maybeSingle();

    if (!docRow || !docRow.readback_text) {
      return Response.json(
        { error: "Document is still processing or not found." },
        { status: 404 }
      );
    }

    if (docRow.shared_thread_id) {
      return Response.json({ ok: true, threadId: docRow.shared_thread_id });
    }

    const extracted = (docRow.extracted_json ?? {}) as Record<string, unknown>;
    const docType =
      typeof extracted.document_type === "string" && extracted.document_type
        ? extracted.document_type.toLowerCase()
        : "document";
    const statedDates = Array.isArray(extracted.stated_dates)
      ? extracted.stated_dates.filter((d): d is string => typeof d === "string")
      : [];
    const keyFacts = Array.isArray(extracted.key_facts)
      ? extracted.key_facts.filter((f): f is string => typeof f === "string")
      : [];

    const category =
      docType.includes("prescription") ||
      docType.includes("lab") ||
      docType.includes("medical") ||
      docType.includes("clinic")
        ? "health"
        : docType.includes("bill") || docType.includes("notice")
          ? "request"
          : "event";

    const englishSummary =
      keyFacts.length > 0
        ? `${resolved.viewer.name} photographed a ${docType}: ${keyFacts.slice(0, 2).join("; ")}`
        : `${resolved.viewer.name} shared a scanned ${docType} for family confirmation.`;

    let urgencyProb = 0.72;
    let urgencyScore = 2.8;
    try {
      const scored = await scoreThreadUrgency({
        person: resolved.viewer.name,
        category,
        summary: englishSummary,
        statedDate: statedDates[0] ?? null,
        sourceSentence: docRow.readback_text,
      });
      urgencyProb = scored.urgencyProb;
      urgencyScore = scored.urgencyScore;
    } catch {
      // keep grounded fallback score
    }

    const { data: thread, error: threadErr } = await db
      .from<ThreadRow>("threads")
      .insert({
        courtyard_id: resolved.courtyard.id,
        person_member_id: resolved.viewer.id,
        person_name: resolved.viewer.name,
        category,
        summary: englishSummary,
        stated_date: statedDates[0] ?? null,
        source_sentence: docRow.readback_text,
        status: "open",
        prism_urgency_prob: urgencyProb,
        prism_score: urgencyScore,
        prism_scored_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (threadErr || !thread) {
      throw new Error(threadErr?.message ?? "Could not share document to family.");
    }

    await db
      .from<DocumentRow>("documents")
      .update({ shared_thread_id: thread.id })
      .eq("id", docRow.id);

    return Response.json({ thread }, { status: 201 });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const mapped = mapAiError(err);
    return Response.json({ error: mapped.userMessage }, { status: mapped.status });
  }
}
