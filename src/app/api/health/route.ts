import { connection } from "next/server";
import {
  isAiConfigured,
  isSarvamConfigured,
  resolveAiProvider,
} from "@/lib/ai/config";
import {
  isDatabaseConfigured,
  resolveDatabaseProvider,
} from "@/lib/db/server";
import { isFirebaseConfigured } from "@/lib/firebase/server";
import { isGeminiConfigured } from "@/lib/gemini/client";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export async function GET() {
  await connection();

  return Response.json({
    ok: true,
    aiProvider: resolveAiProvider(),
    aiConfigured: isAiConfigured(),
    geminiConfigured: isGeminiConfigured(),
    sarvamConfigured: isSarvamConfigured(),
    databaseProvider: resolveDatabaseProvider(),
    databaseConfigured: isDatabaseConfigured(),
    firebaseConfigured: isFirebaseConfigured(),
    firebaseWebConfigured: Boolean(
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() &&
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() &&
        process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim()
    ),
    supabaseConfigured: isSupabaseConfigured(),
    timestamp: new Date().toISOString(),
  });
}
