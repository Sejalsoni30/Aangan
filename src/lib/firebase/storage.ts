import { createHash } from "node:crypto";
import { getFirestoreAdmin } from "@/lib/firebase/server";

const BLOB_COLLECTION = "media_blobs";

function blobDocId(storagePath: string): string {
  return createHash("sha256").update(storagePath).digest("hex");
}

export async function saveFirestoreBlob(
  storagePath: string,
  bytes: Buffer | Uint8Array,
  contentType: string
): Promise<boolean> {
  // Firestore single document limit is 1 MiB; base64 adds ~33% overhead.
  if (bytes.byteLength > 700 * 1024) {
    return false;
  }

  const db = getFirestoreAdmin();
  await db.collection(BLOB_COLLECTION).doc(blobDocId(storagePath)).set({
    path: storagePath,
    content_type: contentType,
    data_base64: Buffer.from(bytes).toString("base64"),
    size_bytes: bytes.byteLength,
    created_at: new Date().toISOString(),
  });
  return true;
}

export async function loadFirestoreBlob(storagePath: string): Promise<{
  bytes: Uint8Array;
  contentType: string;
} | null> {
  const db = getFirestoreAdmin();
  const snap = await db.collection(BLOB_COLLECTION).doc(blobDocId(storagePath)).get();
  if (!snap.exists) return null;

  const data = snap.data() as
    | { data_base64?: string; content_type?: string }
    | undefined;
  if (!data?.data_base64) return null;

  return {
    bytes: new Uint8Array(Buffer.from(data.data_base64, "base64")),
    contentType: data.content_type || "audio/mpeg",
  };
}

export async function deleteFirestoreBlobs(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const db = getFirestoreAdmin();
  const col = db.collection(BLOB_COLLECTION);

  for (let i = 0; i < paths.length; i += 450) {
    const chunk = paths.slice(i, i + 450);
    const batch = db.batch();
    for (const p of chunk) {
      batch.delete(col.doc(blobDocId(p)));
    }
    await batch.commit();
  }
}
