import { metric } from "@vercel/functions";
import { z } from "zod";
import { NotFoundAccessError, resolveAccessToken } from "@/lib/courtyard-service";
import { getDbAdmin } from "@/lib/db/server";
import { mapSarvamError } from "@/lib/sarvam/client";
import type { ThreadRow } from "@/lib/types";

const UpdateThreadSchema = z.object({
  token: z.string().min(1),
  status: z.enum(["open", "done"]),
  resolution_note: z.string().max(400).optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const json = await request.json();
    const parsed = UpdateThreadSchema.safeParse(json);
    if (!parsed.success) {
      return Response.json(
        { error: "Invalid thread update request." },
        { status: 400 }
      );
    }

    const resolved = await resolveAccessToken(parsed.data.token);
    const db = getDbAdmin();

    const { data: updated, error } = await db
      .from<ThreadRow>("threads")
      .update({
        status: parsed.data.status,
        resolution_note: parsed.data.resolution_note?.trim() || null,
        closed_at: parsed.data.status === "done" ? new Date().toISOString() : null,
      })
      .eq("id", id)
      .eq("courtyard_id", resolved.courtyard.id)
      .select("*")
      .maybeSingle();

    if (error || !updated) {
      return Response.json(
        { error: "Thread not found in this courtyard." },
        { status: 404 }
      );
    }

    metric("threads.updated", 1, { status: parsed.data.status });
    return Response.json({ thread: updated });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const mapped = mapSarvamError(err);
    return Response.json({ error: mapped.userMessage }, { status: mapped.status });
  }
}
