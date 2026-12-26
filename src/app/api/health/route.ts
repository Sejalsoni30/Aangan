import { connection } from "next/server";
import {
  isDatabaseConfigured,
  resolveDatabaseProvider,
} from "@/lib/db/server";
import { isFirebaseConfigured } from "@/lib/firebase/server";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export async function GET() {
  await connection();

  return Response.json({
    ok: true,
    sarvamConfigured: Boolean(process.env.SARVAM_API_KEY?.trim()),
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
