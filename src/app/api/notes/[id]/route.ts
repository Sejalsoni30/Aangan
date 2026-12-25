import {
  deleteNoteFromCourtyard,
  NotFoundAccessError,
} from "@/lib/courtyard-service";
import { mapSarvamError } from "@/lib/sarvam/client";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const url = new URL(request.url);
    const token = url.searchParams.get("token")?.trim();
    if (!token) {
      return Response.json(
        { error: "Missing family access token." },
        { status: 400 }
      );
    }

    await deleteNoteFromCourtyard(token, id);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const message =
      err instanceof Error ? err.message : "Could not delete voice note.";
    const mapped = mapSarvamError(err);
    return Response.json(
      { error: mapped.code === "unexpected_error" ? message : mapped.userMessage },
      { status: mapped.status === 500 && message.includes("Only the") ? 403 : mapped.status }
    );
  }
}
