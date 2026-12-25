import { connection } from "next/server";

export async function GET() {
  await connection();

  return Response.json({
    ok: true,
    sarvamConfigured: Boolean(process.env.SARVAM_API_KEY?.trim()),
    timestamp: new Date().toISOString(),
  });
}
