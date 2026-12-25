import { metric } from "@vercel/functions";
import { z } from "zod";
import { createCourtyardWithMembers } from "@/lib/courtyard-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { mapSarvamError } from "@/lib/sarvam/client";

const CreateCourtyardSchema = z.object({
  courtyardName: z.string().min(2).max(80),
  members: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        relation: z.string().min(1).max(40),
        language_code: z.string().min(4).max(12),
        speaker_gender: z.enum(["Female", "Male"]).optional(),
        role: z.enum(["coordinator", "member", "elder"]).optional(),
        phone: z.string().max(24).optional(),
      })
    )
    .min(1)
    .max(20),
});

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const limit = checkRateLimit(`courtyards:${clientIp}`, 15, 10 * 60 * 1000);
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many courtyards created recently. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const json = await request.json();
    const parsed = CreateCourtyardSchema.safeParse(json);
    if (!parsed.success) {
      return Response.json(
        {
          error: "Please enter a courtyard name and at least one family member.",
        },
        { status: 400 }
      );
    }

    const result = await createCourtyardWithMembers(parsed.data);
    metric("courtyards.created", 1, { outcome: "success" });

    return Response.json(result, { status: 201 });
  } catch (err) {
    metric("courtyards.created", 1, { outcome: "error" });
    const mapped = mapSarvamError(err);
    return Response.json(
      { error: mapped.userMessage },
      { status: mapped.status }
    );
  }
}
