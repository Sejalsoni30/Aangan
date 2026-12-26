export const MAX_AUDIO_BYTES = 4.5 * 1024 * 1024; // Fits Vercel Functions 4.5 MB limit

const MIME_TO_AUDIO: Record<string, { ext: string; mime: string }> = {
  "audio/webm": { ext: "webm", mime: "audio/webm" },
  "video/webm": { ext: "webm", mime: "audio/webm" },
  "audio/mp4": { ext: "mp4", mime: "audio/mp4" },
  "video/mp4": { ext: "mp4", mime: "audio/mp4" },
  "audio/x-m4a": { ext: "m4a", mime: "audio/m4a" },
  "audio/m4a": { ext: "m4a", mime: "audio/m4a" },
  "audio/ogg": { ext: "ogg", mime: "audio/ogg" },
  "audio/opus": { ext: "opus", mime: "audio/opus" },
  "audio/wav": { ext: "wav", mime: "audio/wav" },
  "audio/x-wav": { ext: "wav", mime: "audio/wav" },
  "audio/wave": { ext: "wav", mime: "audio/wav" },
  "audio/mpeg": { ext: "mp3", mime: "audio/mpeg" },
  "audio/mp3": { ext: "mp3", mime: "audio/mpeg" },
  "audio/aac": { ext: "aac", mime: "audio/aac" },
  "audio/x-aac": { ext: "aac", mime: "audio/aac" },
  "audio/flac": { ext: "flac", mime: "audio/flac" },
  "audio/x-flac": { ext: "flac", mime: "audio/flac" },
  "audio/amr": { ext: "amr", mime: "audio/amr" },
};

const EXT_TO_AUDIO: Record<string, { ext: string; mime: string }> = {
  webm: { ext: "webm", mime: "audio/webm" },
  mp4: { ext: "mp4", mime: "audio/mp4" },
  m4a: { ext: "m4a", mime: "audio/m4a" },
  ogg: { ext: "ogg", mime: "audio/ogg" },
  opus: { ext: "opus", mime: "audio/opus" },
  wav: { ext: "wav", mime: "audio/wav" },
  mp3: { ext: "mp3", mime: "audio/mpeg" },
  aac: { ext: "aac", mime: "audio/aac" },
  flac: { ext: "flac", mime: "audio/flac" },
  amr: { ext: "amr", mime: "audio/amr" },
};

export function resolveAudioFormat(
  rawMime: string | undefined,
  rawName: string | undefined
): { filename: string; contentType: string } | null {
  const baseMime = (rawMime ?? "").split(";")[0]?.trim().toLowerCase();
  if (baseMime && MIME_TO_AUDIO[baseMime]) {
    const match = MIME_TO_AUDIO[baseMime];
    return { filename: `recording.${match.ext}`, contentType: match.mime };
  }

  const ext = (rawName ?? "").split(".").pop()?.trim().toLowerCase();
  if (ext && EXT_TO_AUDIO[ext]) {
    const match = EXT_TO_AUDIO[ext];
    return { filename: `recording.${match.ext}`, contentType: match.mime };
  }

  return null;
}

export function sanitizeKeyterms(raw: string[] | undefined): string[] | undefined {
  if (!raw || raw.length === 0) return undefined;
  const cleaned = Array.from(
    new Set(
      raw
        .map((term) => term.trim())
        .filter((term) => term.length > 0 && term.length <= 64)
    )
  ).slice(0, 50);

  return cleaned.length > 0 ? cleaned : undefined;
}

export function extensionForAudioContentType(contentType: string): string {
  const lower = contentType.toLowerCase();
  if (lower.includes("wav")) return "wav";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("mp4")) return "mp4";
  return "mp3";
}

/**
 * Gemini Speech Generation often returns raw 24 kHz 16-bit mono linear PCM
 * (`audio/L16;codec=pcm;rate=24000`). Prepend a standard 44-byte RIFF/WAV header
 * when the bytes aren't already packaged as WAV/MP3/OGG so any HTML5 <audio> can play it.
 */
export function normalizeSynthesizedAudio(
  rawBytes: Buffer,
  rawMimeType?: string
): { audioBuffer: Buffer; contentType: string } {
  const mime = (rawMimeType ?? "").toLowerCase();

  const hasRiffHeader =
    rawBytes.byteLength >= 12 &&
    rawBytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    rawBytes.subarray(8, 12).toString("ascii") === "WAVE";

  if (hasRiffHeader || mime.includes("wav")) {
    return { audioBuffer: rawBytes, contentType: "audio/wav" };
  }

  if (mime.includes("mpeg") || mime.includes("mp3")) {
    return { audioBuffer: rawBytes, contentType: "audio/mpeg" };
  }

  if (mime.includes("ogg") || mime.includes("opus")) {
    return { audioBuffer: rawBytes, contentType: "audio/ogg" };
  }

  const rateMatch = mime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  const channels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = rawBytes.byteLength;

  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataSize, 40);

  return {
    audioBuffer: Buffer.concat([header, rawBytes]),
    contentType: "audio/wav",
  };
}
