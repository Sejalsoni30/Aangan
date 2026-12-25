import { z } from "zod";
import {
  addMemberToCourtyard,
  deleteWholeCourtyard,
  getCourtyardSnapshot,
  NotFoundAccessError,
} from "@/lib/courtyard-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { mapSarvamError } from "@/lib/sarvam/client";

const AddMemberSchema = z.object({
  name: z.string().min(1).max(60),
  relation: z.string().min(1).max(40),
  language_code: z.string().min(4).max(12),
  speaker_gender: z.enum(["Female", "Male"]).optional(),
  role: z.enum(["coordinator", "member", "elder"]).optional(),
  phone: z.string().max(24).optional(),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const url = new URL(request.url);
    const langOverride = url.searchParams.get("lang") ?? undefined;
    const snapshot = await getCourtyardSnapshot(token, langOverride);
    return Response.json(snapshot);
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const mapped = mapSarvamError(err);
    return Response.json({ error: mapped.userMessage }, { status: mapped.status });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const clientIp = getClientIp(request);
  const limit = checkRateLimit(`add-member:${clientIp}`, 30, 10 * 60 * 1000);
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many requests. Please wait a minute and retry." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const { token } = await params;
    const json = await request.json();
    const parsed = AddMemberSchema.safeParse(json);
    if (!parsed.success) {
      return Response.json(
        { error: "Please provide member name, relation, and language." },
        { status: 400 }
      );
    }

    const member = await addMemberToCourtyard(token, parsed.data);
    return Response.json({ member }, { status: 201 });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Could not add member.";
    const mapped = mapSarvamError(err);
    return Response.json(
      { error: mapped.code === "unexpected_error" ? message : mapped.userMessage },
      { status: mapped.status === 500 && message.includes("coordinator") ? 403 : mapped.status }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    await deleteWholeCourtyard(token);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof NotFoundAccessError) {
      return Response.json({ error: err.message }, { status: 404 });
    }
    const message =
      err instanceof Error ? err.message : "Could not delete courtyard.";
    const mapped = mapSarvamError(err);
    return Response.json(
      { error: mapped.code === "unexpected_error" ? message : mapped.userMessage },
      { status: mapped.status === 500 && message.includes("coordinator") ? 403 : mapped.status }
    );
  }
}
