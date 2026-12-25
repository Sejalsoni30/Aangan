import { metric } from "@vercel/functions";
import { NotFoundAccessError, resolveAccessToken } from "@/lib/courtyard-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { mapSarvamError } from "@/lib/sarvam/client";
import { dictatePostCallRecap } from "@/lib/sarvam/dictate";
import { scoreThreadWithPrism } from "@/lib/sarvam/prism";
import { MAX_AUDIO_BYTES, resolveAudioFormat } from "@/lib/sarvam/saaras";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { ThreadRow } from "@/lib/types";

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const limit = checkRateLimit(`dictate:${clientIp}`, 20, 10 * 60 * 1000);
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many recap requests recently. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const formData = await request.formData();
    const token = formData.get("token");
    const targetMemberIdRaw = formData.get("targetMemberId");
    const file = formData.get("file");

    if (typeof token !== "string" || !token.trim()) {
      return Response.json({ error: "Missing access token." }, { status: 400 });
    }
    if (!(file instanceof File) || file.size === 0) {
      return Response.json(
        { error: "Please record a short post-call voice recap." },
        { status: 400 }
      );
    }
    if (file.size > MAX_AUDIO_BYTES) {
      return Response.json(
        { error: "Recap clip is larger than 4.5 MB. Keep recaps under 30 seconds." },
        { status: 413 }
      );
    }

    const format = resolveAudioFormat(file.type, file.name);
    if (!format) {
      return Response.json(
        { error: "Unsupported audio format for Dictate recap." },
        { status: 400 }
      );
    }

    const resolved = await resolveAccessToken(token);
    const supabase = getSupabaseAdmin();

    const targetMemberId =
      typeof targetMemberIdRaw === "string" && targetMemberIdRaw.trim()
        ? targetMemberIdRaw.trim()
        : null;

    let query = supabase
      .from("threads")
      .select("id, person_name, summary, category")
      .eq("courtyard_id", resolved.courtyard.id)
      .eq("status", "open");

    if (targetMemberId) {
      query = query.eq("person_member_id", targetMemberId);
    }

    const { data: openThreads } = await query;
    const threadsList = (openThreads ?? []) as Pick<
      ThreadRow,
      "id" | "person_name" | "summary" | "category"
    >[];

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await dictatePostCallRecap({
      buffer,
      filename: format.filename,
      contentType: format.contentType,
      languageCode: resolved.viewer.language_code,
      memberNames: resolved.members.map((m) => m.name),
      openThreads: threadsList,
    });

    // Apply closed threads and any new follow-up discovered in the recap
    if (result.closeThreadIds.length > 0) {
      await supabase
        .from("threads")
        .update({
          status: "done",
          resolution_note: result.cleanText,
          closed_at: new Date().toISOString(),
        })
        .in("id", result.closeThreadIds)
        .eq("courtyard_id", resolved.courtyard.id);
    }

    let createdFollowUp: ThreadRow | null = null;
    if (result.newFollowUp) {
      const targetMember =
        resolved.members.find((m) => m.id === targetMemberId) ?? resolved.viewer;
      let urgencyProb = 0.55;
      let urgencyScore = 2.1;
      try {
        const scored = await scoreThreadWithPrism({
          person: targetMember.name,
          category: result.newFollowUp.category,
          summary: result.newFollowUp.summary,
          statedDate: result.newFollowUp.stated_date,
          sourceSentence: result.cleanText,
        });
        urgencyProb = scored.urgencyProb;
        urgencyScore = scored.urgencyScore;
      } catch {
        // Fallback score
      }

      const { data: inserted } = await supabase
        .from("threads")
        .insert({
          courtyard_id: resolved.courtyard.id,
          person_member_id: targetMember.id,
          person_name: targetMember.name,
          category: result.newFollowUp.category,
          summary: result.newFollowUp.summary,
          stated_date: result.newFollowUp.stated_date,
          source_sentence: result.cleanText,
          status: "open",
          prism_urgency_prob: urgencyProb,
          prism_score: urgencyScore,
          prism_scored_at: new Date().toISOString(),
        })
        .select("*")
        .single();
      if (inserted) createdFollowUp = inserted as ThreadRow;
    }

    await supabase.from("call_recaps").insert({
      courtyard_id: resolved.courtyard.id,
      member_id: resolved.viewer.id,
      target_member_id: targetMemberId,
      raw_transcript: result.transcript,
      clean_text: result.cleanText,
      corrections: result.corrections,
      applied_updates: {
        closed_thread_ids: result.closeThreadIds,
        created_thread_id: createdFollowUp?.id ?? null,
      },
    });

    metric("dictate.recaps", 1, { outcome: "success" });

    return Response.json({
      ...result,
      createdFollowUp,
    });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const mapped = mapSarvamError(err);
    metric("dictate.recaps", 1, { outcome: "error", code: mapped.code });
    return Response.json(
      { error: mapped.userMessage, retryable: mapped.retryable },
      { status: mapped.status }
    );
  }
}
