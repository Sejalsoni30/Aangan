import { mapAiError, synthesizeSpeech } from "@/lib/ai/service";
import { NotFoundAccessError, resolveAccessToken } from "@/lib/courtyard-service";
import { getDbAdmin } from "@/lib/db/server";
import { downloadPrivateBytes } from "@/lib/db/storage";
import type { DocumentRow } from "@/lib/types";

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

    if (!docRow || !docRow.readback_text) {
      return Response.json({ error: "Readback audio not ready." }, { status: 404 });
    }

    if (
      docRow.readback_audio_path &&
      !docRow.readback_audio_path.startsWith("demo-doc:")
    ) {
      const downloaded = await downloadPrivateBytes(docRow.readback_audio_path);
      if (downloaded) {
        return new Response(downloaded.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": downloaded.contentType || "audio/mpeg",
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
    }

    const tts = await synthesizeSpeech({
      text: docRow.readback_text,
      languageCode: docRow.language_code || resolved.viewer.language_code,
      speakerGender: resolved.viewer.speaker_gender,
      pace: 0.9,
    });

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
