import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEMO_MEMBERS, DEMO_NOTES } from "../src/lib/demo/seed-data";
import { synthesizeWithBulbul } from "../src/lib/sarvam/tts";

function loadEnvLocal() {
  for (const filename of [".env.local", ".env"]) {
    try {
      const content = readFileSync(path.join(process.cwd(), filename), "utf-8");
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
        if (key && !(key in process.env)) {
          process.env[key] = val;
        }
      }
    } catch {
      // ignore missing file
    }
  }
}

async function main() {
  loadEnvLocal();
  if (!process.env.SARVAM_API_KEY?.trim()) {
    console.error("ERROR: SARVAM_API_KEY is missing in .env.local.");
    process.exit(1);
  }

  const baseDir = path.join(process.cwd(), "public", "demo-audio");
  const genderByAuthor = new Map(DEMO_MEMBERS.map((m) => [m.key, m.speaker_gender]));

  for (const note of DEMO_NOTES) {
    const noteDir = path.join(baseDir, note.key);
    mkdirSync(noteDir, { recursive: true });
    const gender = genderByAuthor.get(note.authorKey) ?? "Female";

    for (const [langCode, text] of Object.entries(note.renditions)) {
      const outPath = path.join(noteDir, `${langCode}.mp3`);
      const tts = await synthesizeWithBulbul({
        text,
        languageCode: langCode,
        speakerGender: gender,
        pace: langCode === "hi-IN" ? 0.94 : 1.0,
      });
      writeFileSync(outPath, tts.audioBuffer);
      console.log(`Generated ${outPath} (${tts.audioBuffer.byteLength} bytes, ${tts.speaker})`);
    }
  }

  console.log("\nDone! Pre-generated demo audio saved under public/demo-audio/.");
}

void main();
