import {
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";

export class FirebaseConfigError extends Error {
  constructor(
    message = "Firebase is not configured. Add FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY (or FIREBASE_SERVICE_ACCOUNT_JSON) to .env.local or deployment env vars."
  ) {
    super(message);
    this.name = "FirebaseConfigError";
  }
}

interface ParsedServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

function normalizePrivateKey(raw: string): string {
  const unquoted = raw.trim().replace(/^["']|["']$/g, "");
  return unquoted.includes("\\n") ? unquoted.replace(/\\n/g, "\n") : unquoted;
}

function parseServiceAccountJson(raw: string): ParsedServiceAccount | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidates = [trimmed];
  if (!trimmed.startsWith("{")) {
    try {
      candidates.push(Buffer.from(trimmed, "base64").toString("utf-8"));
    } catch {
      // ignore invalid base64
    }
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      const projectId =
        typeof parsed.project_id === "string"
          ? parsed.project_id
          : typeof parsed.projectId === "string"
            ? parsed.projectId
            : "";
      const clientEmail =
        typeof parsed.client_email === "string"
          ? parsed.client_email
          : typeof parsed.clientEmail === "string"
            ? parsed.clientEmail
            : "";
      const privateKey =
        typeof parsed.private_key === "string"
          ? parsed.private_key
          : typeof parsed.privateKey === "string"
            ? parsed.privateKey
            : "";

      if (projectId && clientEmail && privateKey) {
        return {
          projectId: projectId.trim(),
          clientEmail: clientEmail.trim(),
          privateKey: normalizePrivateKey(privateKey),
        };
      }
    } catch {
      // try next candidate
    }
  }

  return null;
}

export function getFirebaseCredentials(): ParsedServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    const parsed = parseServiceAccountJson(rawJson);
    if (parsed) return parsed;
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();

  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }

  return {
    projectId,
    clientEmail,
    privateKey: normalizePrivateKey(privateKey),
  };
}

export function isFirebaseConfigured(): boolean {
  return Boolean(getFirebaseCredentials());
}

export function getFirebaseStorageBucketName(): string | null {
  const explicit = process.env.FIREBASE_STORAGE_BUCKET?.trim();
  return explicit || null;
}

const APP_NAME = "aangan-admin";
let firestoreSettingsApplied = false;

export function getFirebaseAdminApp(): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;

  const creds = getFirebaseCredentials();
  if (!creds) {
    throw new FirebaseConfigError();
  }

  const serviceAccount: ServiceAccount = {
    projectId: creds.projectId,
    clientEmail: creds.clientEmail,
    privateKey: creds.privateKey,
  };

  const storageBucket = getFirebaseStorageBucketName() ?? undefined;

  return initializeApp(
    {
      credential: cert(serviceAccount),
      ...(storageBucket ? { storageBucket } : {}),
    },
    APP_NAME
  );
}

export function getFirestoreAdmin(): Firestore {
  const app = getFirebaseAdminApp();
  const db = getFirestore(app);
  if (!firestoreSettingsApplied) {
    try {
      db.settings({ ignoreUndefinedProperties: true });
    } catch {
      // settings already frozen in warm serverless container
    }
    firestoreSettingsApplied = true;
  }
  return db;
}

export function getFirebaseStorageAdmin(): Storage {
  return getStorage(getFirebaseAdminApp());
}
