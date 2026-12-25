import { getSupabaseAdmin } from "@/lib/supabase/server";

const DEFAULT_BUCKET = "aangan-media";
let bucketEnsured = false;

export function getStorageBucketName(): string {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || DEFAULT_BUCKET;
}

/**
 * Ensure the private media bucket exists (idempotent).
 */
export async function ensurePrivateBucket(): Promise<void> {
  if (bucketEnsured) return;
  const supabase = getSupabaseAdmin();
  const bucket = getStorageBucketName();

  const { data: buckets, error: listErr } = await supabase.storage.listBuckets();
  if (listErr) {
    throw new Error(`Storage bucket check failed: ${listErr.message}`);
  }

  const exists = buckets?.some((b) => b.id === bucket || b.name === bucket);
  if (!exists) {
    const { error: createErr } = await supabase.storage.createBucket(bucket, {
      public: false,
      fileSizeLimit: 10 * 1024 * 1024,
    });
    if (createErr && !createErr.message.toLowerCase().includes("already exists")) {
      throw new Error(`Could not create private bucket ${bucket}: ${createErr.message}`);
    }
  }

  bucketEnsured = true;
}

export async function uploadPrivateBytes(
  path: string,
  bytes: Buffer | Uint8Array,
  contentType: string
): Promise<string> {
  await ensurePrivateBucket();
  const supabase = getSupabaseAdmin();
  const bucket = getStorageBucketName();

  const { error } = await supabase.storage.from(bucket).upload(path, bytes, {
    contentType,
    upsert: true,
  });

  if (error) {
    throw new Error(`Failed to upload ${path} to private storage: ${error.message}`);
  }

  return path;
}

export async function downloadPrivateBytes(path: string): Promise<{
  bytes: Uint8Array;
  contentType: string;
} | null> {
  const supabase = getSupabaseAdmin();
  const bucket = getStorageBucketName();

  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error || !data) {
    return null;
  }

  const arrayBuffer = await data.arrayBuffer();
  return {
    bytes: new Uint8Array(arrayBuffer),
    contentType: data.type || "audio/mpeg",
  };
}

export async function removePrivatePaths(paths: Array<string | null | undefined>): Promise<void> {
  const cleanPaths = Array.from(
    new Set(paths.filter((p): p is string => Boolean(p && !p.startsWith("demo:"))))
  );
  if (cleanPaths.length === 0) return;

  const supabase = getSupabaseAdmin();
  const bucket = getStorageBucketName();

  // Supabase storage remove accepts batches up to 1000 paths cleanly.
  const { error } = await supabase.storage.from(bucket).remove(cleanPaths);
  if (error) {
    throw new Error(`Failed to clean up storage objects: ${error.message}`);
  }
}
