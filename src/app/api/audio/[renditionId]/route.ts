import { readFile } from "node:fs/promises";
import path from "node:path";
import { mapAiError, synthesizeSpeech } from "@/lib/ai/service";
import { extensionForAudioContentType } from "@/lib/audio/format";
import { NotFoundAccessError, resolveAccessToken } from "@/lib/courtyard-service";
import { getDbAdmin } from "@/lib/db/server";
import { downloadPrivateBytes, uploadPrivateBytes } from "@/lib/db/storage";
import type { NoteRenditionRow, NoteRow } from "@/lib/types";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ renditionId: string }> }
) {
  try {
    const { renditionId } = await params;
    const url = new URL(request.url);
    const token = url.searchParams.get("token")?.trim();
    const slowMode = url.searchParams.get("slow") === "1";

    if (!token) {
      return Response.json({ error: "Missing access token." }, { status: 401 });
    }

    const resolved = await resolveAccessToken(token);
    const db = getDbAdmin();

    const { data: rendition } = await db
      .from<NoteRenditionRow>("note_renditions")
      .select("*")
      .eq("id", renditionId)
      .maybeSingle();

    if (!rendition) {
      return Response.json({ error: "Audio rendition not found." }, { status: 404 });
    }

    const { data: noteInfo } = await db
      .from<NoteRow>("notes")
      .select("id, courtyard_id, author_member_id")
      .eq("id", rendition.note_id)
      .maybeSingle();

    if (!noteInfo) {
      return Response.json({ error: "Parent note not found." }, { status: 404 });
    }

    if (noteInfo.courtyard_id !== resolved.courtyard.id) {
      return Response.json({ error: "Forbidden." }, { status: 403 });
    }

    const audioPath = rendition.tts_audio_path;

    // 1. Check pre-generated demo audio asset if flagged `demo:<noteKey>/<lang>.mp3`
    if (audioPath && audioPath.startsWith("demo:") && !slowMode) {
      const relative = audioPath.slice("demo:".length);
      const segments = relative.split("/").map((s) => path.basename(s));
      if (segments.length === 2) {
        const diskPath = path.join(
          process.cwd(),
          "public",
          "demo-audio",
          segments[0],
          segments[1]
        );
        try {
          const bytes = await readFile(diskPath);
          const isWav =
            bytes.byteLength >= 4 &&
            bytes.subarray(0, 4).toString("ascii") === "RIFF";
          return new Response(new Uint8Array(bytes), {
            headers: {
              "Content-Type": isWav ? "audio/wav" : "audio/mpeg",
              "Cache-Control": "private, max-age=3600",
            },
          });
        } catch {
          // Pre-generated file not on disk yet; fall through to on-demand synthesis & cache
        }
      }
    }

    // 2. Check private Storage / Firestore blob cache
    if (audioPath && !audioPath.startsWith("demo:") && !slowMode) {
      const cached = await downloadPrivateBytes(audioPath);
      if (cached) {
        return new Response(cached.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": cached.contentType || "audio/mpeg",
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
    }

    // 3. Synthesize via active TTS provider (Gemini or Bulbul) and cache in private Storage
    const author = resolved.members.find((m) => m.id === noteInfo.author_member_id);
    const tts = await synthesizeSpeech({
      text: rendition.translated_text,
      languageCode: rendition.language_code,
      speakerGender: author?.speaker_gender ?? "Female",
      speaker: rendition.tts_speaker || undefined,
      pace: slowMode ? 0.85 : resolved.viewerKind === "elder" ? 0.92 : 1.0,
    });

    if (!slowMode) {
      const ext = extensionForAudioContentType(tts.contentType);
      const storagePath = `courtyards/${resolved.courtyard.id}/notes/${noteInfo.id}/${rendition.language_code}.${ext}`;
      try {
        await uploadPrivateBytes(storagePath, tts.audioBuffer, tts.contentType);
        await db
          .from<NoteRenditionRow>("note_renditions")
          .update({
            tts_audio_path: storagePath,
            tts_content_type: tts.contentType,
          })
          .eq("id", rendition.id);
      } catch {
        // Return synthesized audio even if storage caching fails
      }
    }

    return new Response(new Uint8Array(tts.audioBuffer), {
      headers: {
        "Content-Type": tts.contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const mapped = mapAiError(err);
    return Response.json({ error: mapped.userMessage }, { status: mapped.status });
  }
}
