import { resolveDatabaseProvider } from "@/lib/db/server";
import {
  getFirebaseStorageAdmin,
  getFirebaseStorageBucketName,
} from "@/lib/firebase/server";
import {
  deleteFirestoreBlobs,
  loadFirestoreBlob,
  saveFirestoreBlob,
} from "@/lib/firebase/storage";
import {
  downloadPrivateBytes as downloadSupabaseBytes,
  removePrivatePaths as removeSupabasePaths,
  uploadPrivateBytes as uploadSupabaseBytes,
} from "@/lib/supabase/storage";

export async function uploadPrivateBytes(
  storagePath: string,
  bytes: Buffer | Uint8Array,
  contentType: string
): Promise<string> {
  const provider = resolveDatabaseProvider();

  if (provider === "firebase") {
    const bucketName = getFirebaseStorageBucketName();
    if (bucketName) {
      try {
        const storage = getFirebaseStorageAdmin();
        const file = storage.bucket(bucketName).file(storagePath);
        await file.save(Buffer.from(bytes), {
          contentType,
          resumable: false,
        });
        return storagePath;
      } catch {
        // Fall through to Firestore media_blobs when Cloud Storage bucket is unavailable on Spark plan
      }
    }

    const saved = await saveFirestoreBlob(storagePath, bytes, contentType);
    if (!saved) {
      throw new Error(
        `File ${storagePath} exceeds Firestore blob cache limit (700 KB). Set FIREBASE_STORAGE_BUCKET for larger uploads.`
      );
    }
    return storagePath;
  }

  return uploadSupabaseBytes(storagePath, bytes, contentType);
}

export async function downloadPrivateBytes(storagePath: string): Promise<{
  bytes: Uint8Array;
  contentType: string;
} | null> {
  const provider = resolveDatabaseProvider();

  if (provider === "firebase") {
    const bucketName = getFirebaseStorageBucketName();
    if (bucketName) {
      try {
        const file = getFirebaseStorageAdmin().bucket(bucketName).file(storagePath);
        const [exists] = await file.exists();
        if (exists) {
          const [buffer] = await file.download();
          const [meta] = await file.getMetadata();
          return {
            bytes: new Uint8Array(buffer),
            contentType: meta.contentType || "audio/mpeg",
          };
        }
      } catch {
        // Try Firestore blob cache fallback
      }
    }

    return loadFirestoreBlob(storagePath);
  }

  return downloadSupabaseBytes(storagePath);
}

export async function removePrivatePaths(
  paths: Array<string | null | undefined>
): Promise<void> {
  const cleanPaths = Array.from(
    new Set(paths.filter((p): p is string => Boolean(p && !p.startsWith("demo:"))))
  );
  if (cleanPaths.length === 0) return;

  const provider = resolveDatabaseProvider();

  if (provider === "firebase") {
    const bucketName = getFirebaseStorageBucketName();
    if (bucketName) {
      const bucket = getFirebaseStorageAdmin().bucket(bucketName);
      await Promise.all(
        cleanPaths.map((p) =>
          bucket
            .file(p)
            .delete({ ignoreNotFound: true })
            .catch(() => undefined)
        )
      );
    }
    await deleteFirestoreBlobs(cleanPaths);
    return;
  }

  await removeSupabasePaths(cleanPaths);
}
