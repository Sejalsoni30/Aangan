import { metric } from "@vercel/functions";
import { cookies } from "next/headers";
import { createIsolatedDemoCourtyard } from "@/lib/courtyard-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { mapSarvamError } from "@/lib/sarvam/client";
import { generateAccessToken } from "@/lib/tokens";

const DEMO_COOKIE = "aangan_demo_sid";

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const limit = checkRateLimit(`demo:${clientIp}`, 20, 10 * 60 * 1000);
  if (!limit.allowed) {
    metric("demo.launch", 1, { outcome: "rate_limited" });
    return Response.json(
      { error: "Too many demo sessions created recently. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  try {
    const cookieStore = await cookies();
    const body = await request.json().catch(() => ({}));
    const resetRequested = Boolean((body as { reset?: boolean })?.reset);

    let sessionId = cookieStore.get(DEMO_COOKIE)?.value;
    if (!sessionId || resetRequested) {
      sessionId = generateAccessToken();
    }

    const demo = await createIsolatedDemoCourtyard(sessionId);
    metric("demo.launch", 1, { outcome: "success" });

    const response = Response.json({
      courtyardName: demo.courtyard.name,
      coordinatorToken: demo.courtyard.coordinator_token,
      members: demo.members.map((m) => ({
        id: m.id,
        name: m.name,
        relation: m.relation,
        role: m.role,
        language_code: m.language_code,
        access_token: m.access_token,
      })),
    });

    response.headers.set(
      "Set-Cookie",
      `${DEMO_COOKIE}=${sessionId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}`
    );

    return response;
  } catch (err) {
    metric("demo.launch", 1, { outcome: "error" });
    const mapped = mapSarvamError(err);
    return Response.json(
      { error: mapped.userMessage },
      { status: mapped.status }
    );
  }
}
