import { connection } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export async function GET() {
  await connection();

  return Response.json({
    ok: true,
    sarvamConfigured: Boolean(process.env.SARVAM_API_KEY?.trim()),
    supabaseConfigured: isSupabaseConfigured(),
    timestamp: new Date().toISOString(),
  });
}
