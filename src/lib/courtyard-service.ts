import { createHash } from "node:crypto";
import { isAiConfigured } from "@/lib/ai/config";
import {
  buildCallPrepBrief,
  extractFamilyThreads,
  scoreThreadUrgency,
  synthesizeSpeech,
  transcribeSpeech,
  translateFamilyText,
} from "@/lib/ai/service";
import { extensionForAudioContentType } from "@/lib/audio/format";
import { getDbAdmin } from "@/lib/db/server";
import {
  removePrivatePaths,
  uploadPrivateBytes,
} from "@/lib/db/storage";
import {
  DEMO_CALL_BRIEFS,
  DEMO_COURTYARD_NAME,
  DEMO_DOCUMENT,
  DEMO_MEMBERS,
  DEMO_NOTES,
} from "@/lib/demo/seed-data";
import { pickBulbulV4Speaker, SUPPORTED_LANGUAGE_CODES } from "@/lib/languages";
import { generateAccessToken, hashAccessToken } from "@/lib/tokens";
import type {
  CallPriorityCard,
  CallRecapRow,
  CourtyardRow,
  CourtyardSnapshot,
  DocumentRow,
  MemberRole,
  MemberRow,
  NoteRenditionRow,
  NoteRow,
  NoteWithAuthor,
  SpeakerGender,
  ThreadRow,
} from "@/lib/types";

export interface TokenResolution {
  courtyard: CourtyardRow;
  viewer: MemberRow;
  viewerKind: "coordinator" | "member" | "elder";
  members: MemberRow[];
}

export class NotFoundAccessError extends Error {
  constructor(message = "Courtyard or member link not found.") {
    super(message);
    this.name = "NotFoundAccessError";
  }
}

export async function resolveAccessToken(
  rawToken: string
): Promise<TokenResolution> {
  const token = rawToken.trim();
  if (!token) throw new NotFoundAccessError();

  const db = getDbAdmin();
  const tokenHash = hashAccessToken(token);

  // Check member token first
  const { data: memberMatch } = await db
    .from<MemberRow & { token_hash?: string }>("members")
    .select("*")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (memberMatch) {
    const [{ data: courtyard }, { data: members }] = await Promise.all([
      db
        .from<CourtyardRow>("courtyards")
        .select("*")
        .eq("id", memberMatch.courtyard_id)
        .single(),
      db
        .from<MemberRow>("members")
        .select("*")
        .eq("courtyard_id", memberMatch.courtyard_id)
        .order("created_at", { ascending: true }),
    ]);

    if (!courtyard) throw new NotFoundAccessError();

    const viewerKind: "coordinator" | "member" | "elder" =
      memberMatch.role === "elder"
        ? "elder"
        : memberMatch.role === "coordinator"
          ? "coordinator"
          : "member";

    return {
      courtyard,
      viewer: memberMatch,
      viewerKind,
      members: members ?? [],
    };
  }

  // Otherwise check courtyard coordinator token
  const { data: courtyardMatch } = await db
    .from<CourtyardRow & { coordinator_token_hash?: string }>("courtyards")
    .select("*")
    .eq("coordinator_token_hash", tokenHash)
    .maybeSingle();

  if (!courtyardMatch) throw new NotFoundAccessError();

  const { data: members } = await db
    .from<MemberRow>("members")
    .select("*")
    .eq("courtyard_id", courtyardMatch.id)
    .order("created_at", { ascending: true });

  const memberList = (members ?? []) as MemberRow[];
  const coordinator =
    memberList.find((m) => m.role === "coordinator") ?? memberList[0];

  if (!coordinator) throw new NotFoundAccessError("Courtyard has no members.");

  return {
    courtyard: courtyardMatch as CourtyardRow,
    viewer: coordinator,
    viewerKind: "coordinator",
    members: memberList,
  };
}

function fingerprintThreads(threads: ThreadRow[]): string {
  const payload = threads
    .map((t) => `${t.id}:${t.status}:${t.summary}:${t.stated_date ?? ""}`)
    .join("|");
  return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

/**
 * Load full courtyard state, ranked "Call today" cards (Sarvam Prism + 105B briefs),
 * notes translated into the viewer's language, and elder document scans.
 */
export async function getCourtyardSnapshot(
  rawToken: string,
  overrideLang?: string
): Promise<CourtyardSnapshot> {
  const resolved = await resolveAccessToken(rawToken);
  const db = getDbAdmin();
  const viewerLang =
    overrideLang && SUPPORTED_LANGUAGE_CODES.has(overrideLang)
      ? overrideLang
      : resolved.viewer.language_code;

  const [
    { data: noteRows },
    { data: threadRows },
    { data: docRows },
    { data: briefRows },
    { data: recapRows },
  ] = await Promise.all([
    db
      .from<NoteRow>("notes")
      .select("*")
      .eq("courtyard_id", resolved.courtyard.id)
      .order("created_at", { ascending: false })
      .limit(40),
    db
      .from<ThreadRow>("threads")
      .select("*")
      .eq("courtyard_id", resolved.courtyard.id)
      .order("created_at", { ascending: false }),
    db
      .from<DocumentRow>("documents")
      .select("*")
      .eq("courtyard_id", resolved.courtyard.id)
      .order("created_at", { ascending: false })
      .limit(20),
    db
      .from<{
        courtyard_id: string;
        target_member_id: string;
        viewer_language: string;
        why: string;
        things_to_ask: string[];
        threads_fingerprint: string;
      }>("call_briefs")
      .select("*")
      .eq("courtyard_id", resolved.courtyard.id)
      .eq("viewer_language", viewerLang),
    db
      .from<CallRecapRow>("call_recaps")
      .select("*")
      .eq("courtyard_id", resolved.courtyard.id)
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  const notes = (noteRows ?? []) as Array<{
    id: string;
    courtyard_id: string;
    author_member_id: string;
    source_language: string;
    raw_transcript: string;
    input_mode: "voice" | "text" | "document";
    duration_seconds: number | null;
    created_at: string;
  }>;
  const threads = (threadRows ?? []) as ThreadRow[];
  const documents = (docRows ?? []) as DocumentRow[];

  const noteIds = notes.map((n) => n.id);
  const renditionsMap = new Map<string, NoteRenditionRow>();

  if (noteIds.length > 0) {
    const { data: renditionRows } = await db
      .from<NoteRenditionRow>("note_renditions")
      .select("*")
      .in("note_id", noteIds)
      .eq("language_code", viewerLang);

    for (const r of (renditionRows ?? []) as NoteRenditionRow[]) {
      renditionsMap.set(r.note_id, r);
    }
  }

  const memberById = new Map(resolved.members.map((m) => [m.id, m]));

  // Ensure every note has a cached rendition in viewerLang if needed (lazy translate only if missing)
  const notesWithAuthors: NoteWithAuthor[] = await Promise.all(
    notes.map(async (note) => {
      const author = memberById.get(note.author_member_id);
      let rendition = renditionsMap.get(note.id) ?? null;

      if (!rendition && isAiConfigured()) {
        try {
          const translated = await translateFamilyText({
            text: note.raw_transcript,
            sourceLanguageCode: note.source_language,
            targetLanguageCode: viewerLang,
            speakerGender: author?.speaker_gender ?? "Female",
          });
          const speaker = pickBulbulV4Speaker(
            viewerLang,
            author?.speaker_gender ?? "Female"
          );
          const { data: inserted } = await db
            .from<NoteRenditionRow>("note_renditions")
            .upsert(
              {
                note_id: note.id,
                language_code: viewerLang,
                translated_text: translated.translatedText,
                tts_speaker: speaker,
                tts_audio_path: null,
              },
              { onConflict: "note_id,language_code" }
            )
            .select("*")
            .single();
          if (inserted) rendition = inserted as NoteRenditionRow;
        } catch {
          // Graceful fallback: UI can still read raw_transcript
        }
      }

      return {
        id: note.id,
        courtyard_id: note.courtyard_id,
        author_member_id: note.author_member_id,
        author_name: author?.name ?? "Family",
        author_relation: author?.relation ?? "Member",
        source_language: note.source_language,
        raw_transcript: note.raw_transcript,
        input_mode: note.input_mode,
        duration_seconds: note.duration_seconds,
        created_at: note.created_at,
        rendition,
      };
    })
  );

  // Build ranked call queue from open threads (scored by Sarvam Prism)
  const openThreads = threads.filter((t) => t.status === "open");
  const openByMember = new Map<string, ThreadRow[]>();
  for (const thread of openThreads) {
    const member =
      (thread.person_member_id ? memberById.get(thread.person_member_id) : undefined) ??
      resolved.members.find(
        (m) => m.name.toLowerCase() === thread.person_name.toLowerCase()
      );
    const targetId = member?.id ?? resolved.viewer.id;
    const list = openByMember.get(targetId) ?? [];
    list.push(thread);
    openByMember.set(targetId, list);
  }

  const briefByMember = new Map(
    ((briefRows ?? []) as Array<{
      target_member_id: string;
      why: string;
      things_to_ask: string[];
      threads_fingerprint: string;
    }>).map((b) => [b.target_member_id, b])
  );

  const callQueue: CallPriorityCard[] = await Promise.all(
    Array.from(openByMember.entries()).map(async ([memberId, memberThreads]) => {
      const member = memberById.get(memberId) ?? resolved.viewer;
      const maxProb = Math.max(
        ...memberThreads.map((t) => t.prism_urgency_prob ?? 0.5)
      );
      const maxScore = Math.max(
        ...memberThreads.map((t) => t.prism_score ?? 2.0)
      );
      const fp = fingerprintThreads(memberThreads);
      const cached = briefByMember.get(member.id);

      let why = cached?.why ?? "";
      let thingsToAsk = cached?.things_to_ask ?? [];

      if (!cached || cached.threads_fingerprint !== fp) {
        if (isAiConfigured()) {
          try {
            const generated = await buildCallPrepBrief({
              targetMember: member,
              openThreads: memberThreads,
              viewerLanguageCode: viewerLang,
            });
            why = generated.why;
            thingsToAsk = generated.thingsToAsk;

            await db.from("call_briefs").upsert(
              {
                courtyard_id: resolved.courtyard.id,
                target_member_id: member.id,
                viewer_language: viewerLang,
                why,
                things_to_ask: thingsToAsk,
                threads_fingerprint: fp,
              },
              { onConflict: "courtyard_id,target_member_id,viewer_language" }
            );
          } catch {
            // Fall through to grounded summary fallback
          }
        }
        if (!why) {
          why = memberThreads[0].summary;
          thingsToAsk = memberThreads.slice(0, 3).map((t) => `Ask about: ${t.summary}`);
          while (thingsToAsk.length < 3) {
            thingsToAsk.push(`Check how ${member.name} is feeling today.`);
          }
        }
      }

      return {
        member,
        urgencyProb: maxProb,
        urgencyScore: maxScore,
        why,
        thingsToAsk,
        openThreads: memberThreads,
      };
    })
  );

  callQueue.sort((a, b) => {
    if (b.urgencyProb !== a.urgencyProb) return b.urgencyProb - a.urgencyProb;
    return b.urgencyScore - a.urgencyScore;
  });

  // Expose member invite tokens ONLY to the coordinator
  const sanitizedMembers: MemberRow[] = resolved.members.map((m) => ({
    id: m.id,
    courtyard_id: m.courtyard_id,
    name: m.name,
    relation: m.relation,
    language_code: m.language_code,
    speaker_gender: m.speaker_gender,
    role: m.role,
    phone: m.phone,
    created_at: m.created_at,
    ...(resolved.viewerKind === "coordinator"
      ? { access_token: m.access_token }
      : {}),
  }));

  const recaps: CallRecapRow[] = (
    (recapRows ?? []) as Array<{
      id: string;
      courtyard_id: string;
      member_id: string | null;
      target_member_id: string | null;
      clean_text: string;
      corrections: Array<{ original?: string; corrected?: string }> | null;
      applied_updates: {
        closed_thread_ids?: string[];
        created_thread_id?: string | null;
      } | null;
      created_at: string;
    }>
  ).map((recap) => ({
    id: recap.id,
    courtyard_id: recap.courtyard_id,
    member_id: recap.member_id,
    target_member_id: recap.target_member_id,
    author_name:
      (recap.member_id ? memberById.get(recap.member_id)?.name : null) ?? "Family",
    target_member_name: recap.target_member_id
      ? (memberById.get(recap.target_member_id)?.name ?? null)
      : null,
    clean_text: recap.clean_text,
    corrections: Array.isArray(recap.corrections) ? recap.corrections : [],
    applied_updates: recap.applied_updates ?? {},
    created_at: recap.created_at,
  }));

  return {
    courtyard: {
      id: resolved.courtyard.id,
      name: resolved.courtyard.name,
      is_demo: resolved.courtyard.is_demo,
      created_at: resolved.courtyard.created_at,
      ...(resolved.viewerKind === "coordinator"
        ? { coordinator_token: resolved.courtyard.coordinator_token }
        : {}),
    },
    viewer: {
      id: resolved.viewer.id,
      courtyard_id: resolved.viewer.courtyard_id,
      name: resolved.viewer.name,
      relation: resolved.viewer.relation,
      language_code: viewerLang,
      speaker_gender: resolved.viewer.speaker_gender,
      role: resolved.viewer.role,
      phone: resolved.viewer.phone,
      created_at: resolved.viewer.created_at,
    },
    viewerKind: resolved.viewerKind,
    members: sanitizedMembers,
    notes: notesWithAuthors,
    threads,
    callQueue,
    documents,
    recaps,
  };
}

export interface CreateCourtyardInput {
  courtyardName: string;
  members: Array<{
    name: string;
    relation: string;
    language_code: string;
    speaker_gender?: SpeakerGender;
    role?: MemberRole;
    phone?: string;
  }>;
}

export async function createCourtyardWithMembers(input: CreateCourtyardInput) {
  const db = getDbAdmin();
  const coordinatorToken = generateAccessToken();

  const { data: courtyard, error: courtyardErr } = await db
    .from<CourtyardRow & { coordinator_token_hash?: string }>("courtyards")
    .insert({
      name: input.courtyardName.trim(),
      coordinator_token: coordinatorToken,
      coordinator_token_hash: hashAccessToken(coordinatorToken),
      is_demo: false,
    })
    .select("*")
    .single();

  if (courtyardErr || !courtyard) {
    throw new Error(courtyardErr?.message ?? "Failed to create courtyard.");
  }

  const memberPayloads = input.members.map((m, idx) => {
    const token = generateAccessToken();
    return {
      courtyard_id: courtyard.id,
      name: m.name.trim(),
      relation: m.relation.trim(),
      language_code: SUPPORTED_LANGUAGE_CODES.has(m.language_code)
        ? m.language_code
        : "hi-IN",
      speaker_gender: (m.speaker_gender === "Male" ? "Male" : "Female") as SpeakerGender,
      role: (m.role ?? (idx === 0 ? "coordinator" : "member")) as MemberRole,
      phone: m.phone?.trim() || null,
      access_token: token,
      token_hash: hashAccessToken(token),
    };
  });

  const { data: members, error: membersErr } = await db
    .from<MemberRow>("members")
    .insert(memberPayloads)
    .select("*");

  if (membersErr || !members) {
    await db.from("members").delete().eq("courtyard_id", courtyard.id);
    await db.from("courtyards").delete().eq("id", courtyard.id);
    throw new Error(membersErr?.message ?? "Failed to add courtyard members.");
  }

  return {
    courtyard: {
      id: courtyard.id,
      name: courtyard.name,
      coordinator_token: coordinatorToken,
    },
    members: members as MemberRow[],
  };
}

export async function addMemberToCourtyard(
  coordinatorOrMemberToken: string,
  memberInput: {
    name: string;
    relation: string;
    language_code: string;
    speaker_gender?: SpeakerGender;
    role?: MemberRole;
    phone?: string;
  }
) {
  const resolved = await resolveAccessToken(coordinatorOrMemberToken);
  if (resolved.viewerKind !== "coordinator") {
    throw new Error("Only the courtyard coordinator can add new family members.");
  }

  const db = getDbAdmin();
  const token = generateAccessToken();

  const { data: member, error } = await db
    .from<MemberRow & { token_hash?: string }>("members")
    .insert({
      courtyard_id: resolved.courtyard.id,
      name: memberInput.name.trim(),
      relation: memberInput.relation.trim(),
      language_code: SUPPORTED_LANGUAGE_CODES.has(memberInput.language_code)
        ? memberInput.language_code
        : "hi-IN",
      speaker_gender: memberInput.speaker_gender === "Male" ? "Male" : "Female",
      role: memberInput.role ?? "member",
      phone: memberInput.phone?.trim() || null,
      access_token: token,
      token_hash: hashAccessToken(token),
    })
    .select("*")
    .single();

  if (error || !member) {
    throw new Error(error?.message ?? "Could not add family member.");
  }

  return member as MemberRow;
}

/**
 * Full core-loop note pipeline:
 * Audio/Text -> Saaras v4 -> Translate (Mayura/Sarvam-Translate) -> Bulbul v4 Flash (cached MP3)
 * -> Sarvam 105B tool calling (threads) -> Sarvam Prism (urgency ranking).
 */
export async function processFamilyNote(params: {
  token: string;
  audioBuffer?: Buffer;
  audioFilename?: string;
  audioContentType?: string;
  typedText?: string;
  spokenLanguageOverride?: string;
  durationSeconds?: number;
}) {
  const resolved = await resolveAccessToken(params.token);
  const db = getDbAdmin();
  const author = resolved.viewer;

  const keyterms = resolved.members
    .flatMap((m) => [m.name, m.relation])
    .filter(Boolean);

  let rawTranscript = params.typedText?.trim() ?? "";
  let sourceLanguage =
    params.spokenLanguageOverride &&
    SUPPORTED_LANGUAGE_CODES.has(params.spokenLanguageOverride)
      ? params.spokenLanguageOverride
      : author.language_code;
  let sttRequestId: string | null = null;
  let inputMode: "voice" | "text" = "text";

  if (params.audioBuffer && params.audioFilename && params.audioContentType) {
    inputMode = "voice";
    const stt = await transcribeSpeech({
      buffer: params.audioBuffer,
      filename: params.audioFilename,
      contentType: params.audioContentType,
      languageCode:
        params.spokenLanguageOverride || author.language_code || "unknown",
      mode: "codemix",
      keyterms,
    });
    rawTranscript = stt.transcript.trim();
    if (stt.language_code && SUPPORTED_LANGUAGE_CODES.has(stt.language_code)) {
      sourceLanguage = stt.language_code;
    }
    sttRequestId = stt.request_id;
  }

  if (!rawTranscript) {
    throw new Error("Could not hear speech in that clip. Please speak clearly or type your note.");
  }

  // Insert note first to get deterministic noteId for private Storage paths
  const { data: note, error: noteErr } = await db
    .from<NoteRow>("notes")
    .insert({
      courtyard_id: resolved.courtyard.id,
      author_member_id: author.id,
      source_language: sourceLanguage,
      raw_transcript: rawTranscript,
      duration_seconds: params.durationSeconds ?? null,
      input_mode: inputMode,
      stt_request_id: sttRequestId,
    })
    .select("*")
    .single();

  if (noteErr || !note) {
    throw new Error(noteErr?.message ?? "Failed to save note.");
  }

  // Store original voice audio privately if uploaded
  if (params.audioBuffer && params.audioContentType) {
    const ext = params.audioFilename?.split(".").pop() || "webm";
    const origPath = `courtyards/${resolved.courtyard.id}/notes/${note.id}/original.${ext}`;
    try {
      await uploadPrivateBytes(origPath, params.audioBuffer, params.audioContentType);
      await db
        .from<NoteRow>("notes")
        .update({ original_audio_path: origPath })
        .eq("id", note.id);
    } catch {
      // Non-fatal if storage bucket check fails; note & TTS still proceed
    }
  }

  // Determine all distinct listener languages (+ English for 105B clarity if helpful)
  const targetLangs = Array.from(
    new Set([
      sourceLanguage,
      ...resolved.members.map((m) => m.language_code),
      "en-IN",
    ])
  ).filter((code) => SUPPORTED_LANGUAGE_CODES.has(code));

  // Translate + synthesize Bulbul v4 Flash MP3 for each unique member language in parallel
  const listenerLangs = new Set(resolved.members.map((m) => m.language_code));
  listenerLangs.add(sourceLanguage);

  const renditionRecords = await Promise.all(
    targetLangs.map(async (targetLang) => {
      const translated = await translateFamilyText({
        text: rawTranscript,
        sourceLanguageCode: sourceLanguage,
        targetLanguageCode: targetLang,
        speakerGender: author.speaker_gender,
      });

      const speaker = pickBulbulV4Speaker(targetLang, author.speaker_gender);
      let ttsAudioPath: string | null = null;
      let ttsContentType = "audio/mpeg";

      if (listenerLangs.has(targetLang) && translated.translatedText) {
        try {
          const isElderListener = resolved.members.some(
            (m) => m.language_code === targetLang && m.role === "elder"
          );
          const tts = await synthesizeSpeech({
            text: translated.translatedText,
            languageCode: targetLang,
            speakerGender: author.speaker_gender,
            speaker,
            pace: isElderListener ? 0.92 : 1.0,
          });
          const ext = extensionForAudioContentType(tts.contentType);
          const audioPath = `courtyards/${resolved.courtyard.id}/notes/${note.id}/${targetLang}.${ext}`;
          await uploadPrivateBytes(audioPath, tts.audioBuffer, tts.contentType);
          ttsAudioPath = audioPath;
          ttsContentType = tts.contentType;
        } catch {
          // Audio can still be synthesized on-demand on first play
        }
      }

      return {
        note_id: note.id,
        language_code: targetLang,
        translated_text: translated.translatedText,
        tts_speaker: speaker,
        tts_audio_path: ttsAudioPath,
        tts_content_type: ttsContentType,
      };
    })
  );

  if (renditionRecords.length > 0) {
    await db
      .from("note_renditions")
      .upsert(renditionRecords, { onConflict: "note_id,language_code" });
  }

  const englishRendition = renditionRecords.find((r) => r.language_code === "en-IN");

  // Extract grounded threads using active AI model
  const extractedDrafts = await extractFamilyThreads({
    transcript: rawTranscript,
    englishTranscript: englishRendition?.translated_text,
    authorName: author.name,
    authorRelation: author.relation,
    members: resolved.members,
  });

  // Score every thread urgency and store
  const createdThreads: ThreadRow[] = [];
  for (const draft of extractedDrafts) {
    const matchedMember =
      resolved.members.find(
        (m) =>
          m.name.toLowerCase() === draft.person.toLowerCase() ||
          m.relation.toLowerCase() === draft.person.toLowerCase()
      ) ?? author;

    let urgencyProb = 0.5;
    let urgencyScore = 2.0;
    try {
      const scored = await scoreThreadUrgency({
        person: matchedMember.name,
        category: draft.category,
        summary: draft.summary,
        statedDate: draft.stated_date,
        sourceSentence: draft.source_sentence,
      });
      urgencyProb = scored.urgencyProb;
      urgencyScore = scored.urgencyScore;
    } catch {
      // Fallback probability if Prism temporarily unavailable
    }

    const { data: threadRow } = await db
      .from<ThreadRow>("threads")
      .insert({
        courtyard_id: resolved.courtyard.id,
        note_id: note.id,
        person_member_id: matchedMember.id,
        person_name: matchedMember.name,
        category: draft.category,
        summary: draft.summary,
        stated_date: draft.stated_date,
        source_sentence: draft.source_sentence,
        status: "open",
        prism_urgency_prob: urgencyProb,
        prism_score: urgencyScore,
        prism_scored_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (threadRow) {
      createdThreads.push(threadRow as ThreadRow);
    }
  }

  return {
    note,
    threads: createdThreads,
  };
}

export async function createIsolatedDemoCourtyard(demoSessionId: string) {
  const db = getDbAdmin();

  // Check if visitor already has an isolated demo courtyard in this session
  const { data: existingCourtyard } = await db
    .from<CourtyardRow>("courtyards")
    .select("*")
    .eq("is_demo", true)
    .eq("demo_session_id", demoSessionId)
    .maybeSingle();

  if (existingCourtyard) {
    const { data: members } = await db
      .from<MemberRow>("members")
      .select("*")
      .eq("courtyard_id", existingCourtyard.id)
      .order("created_at", { ascending: true });
    return {
      courtyard: existingCourtyard as CourtyardRow,
      members: (members ?? []) as MemberRow[],
    };
  }

  const coordinatorToken = generateAccessToken();
  const { data: courtyard, error: courtyardErr } = await db
    .from<CourtyardRow & { coordinator_token_hash?: string }>("courtyards")
    .insert({
      name: DEMO_COURTYARD_NAME,
      coordinator_token: coordinatorToken,
      coordinator_token_hash: hashAccessToken(coordinatorToken),
      is_demo: true,
      demo_session_id: demoSessionId,
    })
    .select("*")
    .single();

  if (courtyardErr || !courtyard) {
    throw new Error(courtyardErr?.message ?? "Could not create demo courtyard.");
  }

  const memberInsert = DEMO_MEMBERS.map((m) => {
    const token = generateAccessToken();
    return {
      courtyard_id: courtyard.id,
      name: m.name,
      relation: m.relation,
      language_code: m.language_code,
      speaker_gender: m.speaker_gender,
      role: m.role,
      phone: m.phone,
      access_token: token,
      token_hash: hashAccessToken(token),
    };
  });

  const { data: insertedMembers, error: memberErr } = await db
    .from<MemberRow>("members")
    .insert(memberInsert)
    .select("*");

  if (memberErr || !insertedMembers) {
    await db.from("members").delete().eq("courtyard_id", courtyard.id);
    await db.from("courtyards").delete().eq("id", courtyard.id);
    throw new Error(memberErr?.message ?? "Could not seed demo members.");
  }

  const memberByKey = new Map<string, MemberRow>();
  DEMO_MEMBERS.forEach((seed, idx) => {
    const row = insertedMembers[idx] as MemberRow | undefined;
    if (row) memberByKey.set(seed.key, row);
  });

  const now = Date.now();

  for (const noteSeed of DEMO_NOTES) {
    const author = memberByKey.get(noteSeed.authorKey);
    if (!author) continue;

    const noteCreatedAt = new Date(now - noteSeed.hoursAgo * 3600 * 1000).toISOString();
    const { data: noteRow } = await db
      .from<NoteRow>("notes")
      .insert({
        courtyard_id: courtyard.id,
        author_member_id: author.id,
        source_language: noteSeed.source_language,
        raw_transcript: noteSeed.raw_transcript,
        duration_seconds: noteSeed.duration_seconds,
        input_mode: "voice",
        created_at: noteCreatedAt,
      })
      .select("*")
      .single();

    if (!noteRow) continue;

    const renditionRows = Object.entries(noteSeed.renditions).map(
      ([langCode, translatedText]) => ({
        note_id: noteRow.id,
        language_code: langCode,
        translated_text: translatedText,
        tts_speaker: pickBulbulV4Speaker(langCode, author.speaker_gender),
        // Prefixed with `demo:` so /api/audio can serve pre-generated static MP3s or synthesize on demand
        tts_audio_path: `demo:${noteSeed.key}/${langCode}.mp3`,
        tts_content_type: "audio/mpeg",
      })
    );

    await db.from("note_renditions").insert(renditionRows);

    for (const threadSeed of noteSeed.threads) {
      const targetMember = memberByKey.get(threadSeed.personKey) ?? author;
      await db.from("threads").insert({
        courtyard_id: courtyard.id,
        note_id: noteRow.id,
        person_member_id: targetMember.id,
        person_name: targetMember.name,
        category: threadSeed.category,
        summary: threadSeed.summary,
        stated_date: threadSeed.stated_date,
        source_sentence: threadSeed.source_sentence,
        status: "open",
        prism_urgency_prob: threadSeed.prism_urgency_prob,
        prism_score: threadSeed.prism_score,
        prism_scored_at: noteCreatedAt,
        created_at: noteCreatedAt,
      });
    }
  }

  // Seed initial call_briefs so the demo renders in < 1 second without waiting on LLM
  const { data: openThreads } = await db
    .from<ThreadRow>("threads")
    .select("*")
    .eq("courtyard_id", courtyard.id)
    .eq("status", "open");

  const threadsByMember = new Map<string, ThreadRow[]>();
  for (const t of (openThreads ?? []) as ThreadRow[]) {
    if (!t.person_member_id) continue;
    const list = threadsByMember.get(t.person_member_id) ?? [];
    list.push(t);
    threadsByMember.set(t.person_member_id, list);
  }

  for (const [key, langs] of Object.entries(DEMO_CALL_BRIEFS)) {
    const targetMember = memberByKey.get(key);
    if (!targetMember) continue;
    const memberThreads = threadsByMember.get(targetMember.id) ?? [];
    const fp = fingerprintThreads(memberThreads);

    for (const [langCode, brief] of Object.entries(langs)) {
      await db.from("call_briefs").upsert(
        {
          courtyard_id: courtyard.id,
          target_member_id: targetMember.id,
          viewer_language: langCode,
          why: brief.why,
          things_to_ask: brief.things_to_ask,
          threads_fingerprint: fp,
        },
        { onConflict: "courtyard_id,target_member_id,viewer_language" }
      );
    }
  }

  // Seed one synthetic scanned prescription so Demo Scan tab shows instant readback
  const docOwner = memberByKey.get(DEMO_DOCUMENT.memberKey);
  if (docOwner) {
    await db.from("documents").insert({
      courtyard_id: courtyard.id,
      member_id: docOwner.id,
      sarvam_job_id: "demo-opd-slip",
      storage_path: null,
      language_code: DEMO_DOCUMENT.language_code,
      status: "completed",
      extracted_json: DEMO_DOCUMENT.extracted_json,
      readback_text: DEMO_DOCUMENT.readback_text,
      readback_audio_path: DEMO_DOCUMENT.readback_audio_path,
    });
  }

  return {
    courtyard: courtyard as CourtyardRow,
    members: insertedMembers as MemberRow[],
  };
}

export async function deleteNoteFromCourtyard(token: string, noteId: string) {
  const resolved = await resolveAccessToken(token);
  const db = getDbAdmin();

  const { data: note } = await db
    .from<NoteRow>("notes")
    .select("id, courtyard_id, author_member_id, original_audio_path")
    .eq("id", noteId)
    .eq("courtyard_id", resolved.courtyard.id)
    .maybeSingle();

  if (!note) {
    throw new NotFoundAccessError("Voice note not found in this courtyard.");
  }

  if (
    resolved.viewerKind !== "coordinator" &&
    note.author_member_id !== resolved.viewer.id
  ) {
    throw new Error("Only the note author or coordinator can delete this note.");
  }

  const { data: renditions } = await db
    .from<NoteRenditionRow>("note_renditions")
    .select("tts_audio_path")
    .eq("note_id", note.id);

  const storagePaths = [
    note.original_audio_path,
    ...((renditions ?? []).map((r) => r.tts_audio_path)),
  ];

  await removePrivatePaths(storagePaths);
  await db.from("note_renditions").delete().eq("note_id", note.id);
  await db.from("threads").delete().eq("note_id", note.id);
  const { error } = await db.from("notes").delete().eq("id", note.id);
  if (error) {
    throw new Error(error.message);
  }
}

export async function deleteWholeCourtyard(token: string) {
  const resolved = await resolveAccessToken(token);
  if (resolved.viewerKind !== "coordinator") {
    throw new Error("Only the coordinator link can delete the whole courtyard.");
  }

  const db = getDbAdmin();
  const courtyardId = resolved.courtyard.id;

  const [{ data: notes }, { data: docs }] = await Promise.all([
    db
      .from<NoteRow>("notes")
      .select("id, original_audio_path")
      .eq("courtyard_id", courtyardId),
    db
      .from<DocumentRow>("documents")
      .select("storage_path, readback_audio_path")
      .eq("courtyard_id", courtyardId),
  ]);

  const noteIds = (notes ?? []).map((n) => n.id);
  let renditionPaths: Array<string | null> = [];
  if (noteIds.length > 0) {
    const { data: renditions } = await db
      .from<NoteRenditionRow>("note_renditions")
      .select("tts_audio_path")
      .in("note_id", noteIds);
    renditionPaths = (renditions ?? []).map((r) => r.tts_audio_path);
  }

  const allPaths = [
    ...((notes ?? []).map((n) => n.original_audio_path)),
    ...renditionPaths,
    ...((docs ?? []).flatMap((d) => [
      d.storage_path,
      d.readback_audio_path,
    ])),
  ];

  await removePrivatePaths(allPaths);

  if (noteIds.length > 0) {
    await db.from("note_renditions").delete().in("note_id", noteIds);
  }
  await Promise.all([
    db.from("threads").delete().eq("courtyard_id", courtyardId),
    db.from("call_briefs").delete().eq("courtyard_id", courtyardId),
    db.from("documents").delete().eq("courtyard_id", courtyardId),
    db.from("call_recaps").delete().eq("courtyard_id", courtyardId),
    db.from("notes").delete().eq("courtyard_id", courtyardId),
    db.from("members").delete().eq("courtyard_id", courtyardId),
  ]);

  const { error } = await db.from("courtyards").delete().eq("id", courtyardId);
  if (error) {
    throw new Error(error.message);
  }
}
