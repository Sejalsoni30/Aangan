import { readFile } from "node:fs/promises";
import path from "node:path";
import { NotFoundAccessError, resolveAccessToken } from "@/lib/courtyard-service";
import { mapSarvamError } from "@/lib/sarvam/client";
import { synthesizeWithBulbul } from "@/lib/sarvam/tts";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import {
  downloadPrivateBytes,
  uploadPrivateBytes,
} from "@/lib/supabase/storage";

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
    const supabase = getSupabaseAdmin();

    const { data: rendition } = await supabase
      .from("note_renditions")
      .select("*, notes!inner(id, courtyard_id, author_member_id)")
      .eq("id", renditionId)
      .maybeSingle();

    if (!rendition) {
      return Response.json({ error: "Audio rendition not found." }, { status: 404 });
    }

    const noteInfo = rendition.notes as unknown as {
      id: string;
      courtyard_id: string;
      author_member_id: string;
    };

    if (noteInfo.courtyard_id !== resolved.courtyard.id) {
      return Response.json({ error: "Forbidden." }, { status: 403 });
    }

    const audioPath = rendition.tts_audio_path as string | null;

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
          return new Response(new Uint8Array(bytes), {
            headers: {
              "Content-Type": "audio/mpeg",
              "Cache-Control": "private, max-age=3600",
            },
          });
        } catch {
          // Pre-generated file not on disk yet; fall through to on-demand synthesis & cache
        }
      }
    }

    // 2. Check private Supabase Storage cache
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

    // 3. Synthesize via Bulbul v4 Flash and cache in Supabase Storage
    const author = resolved.members.find((m) => m.id === noteInfo.author_member_id);
    const tts = await synthesizeWithBulbul({
      text: rendition.translated_text as string,
      languageCode: rendition.language_code as string,
      speakerGender: author?.speaker_gender ?? "Female",
      speaker: (rendition.tts_speaker as string) || undefined,
      pace: slowMode ? 0.85 : resolved.viewerKind === "elder" ? 0.92 : 1.0,
    });

    if (!slowMode) {
      const storagePath = `courtyards/${resolved.courtyard.id}/notes/${noteInfo.id}/${rendition.language_code}.mp3`;
      try {
        await uploadPrivateBytes(storagePath, tts.audioBuffer, tts.contentType);
        await supabase
          .from("note_renditions")
          .update({ tts_audio_path: storagePath })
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
    const mapped = mapSarvamError(err);
    return Response.json({ error: mapped.userMessage }, { status: mapped.status });
  }
}
