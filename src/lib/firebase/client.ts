import {
  getApps,
  initializeApp,
  type FirebaseApp,
  type FirebaseOptions,
} from "firebase/app";

/**
 * Lazily reads public Firebase Web SDK configuration exclusively from environment
 * variables (`NEXT_PUBLIC_FIREBASE_*`) so no keys are ever hardcoded or committed to Git.
 */
export function getFirebaseClientConfig(): FirebaseOptions | null {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim();
  const messagingSenderId =
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim();
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim();

  if (!apiKey || !projectId || !appId) {
    return null;
  }

  return {
    apiKey,
    ...(authDomain ? { authDomain } : {}),
    projectId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
    appId,
  };
}

export function isFirebaseClientConfigured(): boolean {
  return Boolean(getFirebaseClientConfig());
}

export function getFirebaseClientApp(): FirebaseApp | null {
  const existing = getApps();
  if (existing.length > 0) return existing[0];

  const config = getFirebaseClientConfig();
  if (!config) return null;

  return initializeApp(config);
}
