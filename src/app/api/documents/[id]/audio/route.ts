import { NotFoundAccessError, resolveAccessToken } from "@/lib/courtyard-service";
import { getDbAdmin } from "@/lib/db/server";
import { downloadPrivateBytes } from "@/lib/db/storage";
import { mapSarvamError } from "@/lib/sarvam/client";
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
      .select("id, courtyard_id, readback_audio_path")
      .eq("id", id)
      .eq("courtyard_id", resolved.courtyard.id)
      .maybeSingle();

    if (!docRow || !docRow.readback_audio_path) {
      return Response.json({ error: "Readback audio not ready." }, { status: 404 });
    }

    const downloaded = await downloadPrivateBytes(docRow.readback_audio_path as string);
    if (!downloaded) {
      return Response.json({ error: "Readback audio file missing." }, { status: 404 });
    }

    return new Response(downloaded.bytes as unknown as BodyInit, {
      headers: {
        "Content-Type": downloaded.contentType || "audio/mpeg",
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
