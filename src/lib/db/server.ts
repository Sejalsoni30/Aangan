import {
  getFirestoreDbClient,
  type FirestoreDbClient,
} from "@/lib/firebase/firestore-adapter";
import { FirebaseConfigError, isFirebaseConfigured } from "@/lib/firebase/server";
import {
  getSupabaseAdmin,
  isSupabaseConfigured,
  SupabaseConfigError,
} from "@/lib/supabase/server";

export type DatabaseProvider = "firebase" | "supabase";

export class DatabaseConfigError extends Error {
  constructor(
    message = "No database backend configured. Add Firebase (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY) or Supabase (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) environment variables."
  ) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

export function isDatabaseConfigError(err: unknown): boolean {
  return (
    err instanceof DatabaseConfigError ||
    err instanceof FirebaseConfigError ||
    err instanceof SupabaseConfigError
  );
}

/**
 * Resolve the active database backend.
 * Set DATABASE_PROVIDER=firebase|supabase to pin a specific provider,
 * otherwise prefers Firebase when configured and falls back to Supabase.
 */
export function resolveDatabaseProvider(): DatabaseProvider | null {
  const forced = process.env.DATABASE_PROVIDER?.trim().toLowerCase();
  if (forced === "firebase") {
    return isFirebaseConfigured() ? "firebase" : null;
  }
  if (forced === "supabase") {
    return isSupabaseConfigured() ? "supabase" : null;
  }

  if (isFirebaseConfigured()) return "firebase";
  if (isSupabaseConfigured()) return "supabase";
  return null;
}

export function isDatabaseConfigured(): boolean {
  return resolveDatabaseProvider() !== null;
}

/**
 * Return the active server-only DB client (Cloud Firestore adapter or Supabase Admin).
 */
export function getDbAdmin(): FirestoreDbClient {
  const forced = process.env.DATABASE_PROVIDER?.trim().toLowerCase();
  if (forced === "firebase") {
    if (!isFirebaseConfigured()) throw new FirebaseConfigError();
    return getFirestoreDbClient();
  }
  if (forced === "supabase") {
    if (!isSupabaseConfigured()) throw new SupabaseConfigError();
    return getSupabaseAdmin() as unknown as FirestoreDbClient;
  }

  if (isFirebaseConfigured()) {
    return getFirestoreDbClient();
  }
  if (isSupabaseConfigured()) {
    return getSupabaseAdmin() as unknown as FirestoreDbClient;
  }

  throw new DatabaseConfigError();
}
