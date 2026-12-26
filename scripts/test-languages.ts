import { readFileSync } from "node:fs";
import path from "node:path";
import { isAiConfigured, resolveAiProvider } from "../src/lib/ai/config";
import {
  synthesizeSpeech,
  transcribeSpeech,
  translateFamilyText,
} from "../src/lib/ai/service";
import { AANGAN_LANGUAGES } from "../src/lib/languages";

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

const SAMPLE_LINES: Record<string, string> = {
  "hi-IN": "नमस्ते नानी, आज शाम को मैं आपको फोन करूँगा।",
  "en-IN": "Hello Grandma, I will call you this evening after dinner.",
  "bn-IN": "হ্যালো দিদিমা, আজ সন্ধ্যায় আমি তোমাকে ফোন করব।",
  "ta-IN": "வணக்கம் பாட்டி, இன்று மாலை நான் உங்களுக்கு போன் செய்கிறேன்.",
  "te-IN": "నమస్కారం అమ్మమ్మ, ఈ రోజు సాయంత్రం నేను మీకు ఫోన్ చేస్తాను.",
  "mr-IN": "नमस्कार आजी, आज संध्याकाळी मी तुला फोन करेन.",
  "gu-IN": "નમસ્તે નાની, આજે સાંજે હું તમને ફોન કરીશ.",
  "kn-IN": "ನಮಸ್ಕಾರ ಅಜ್ಜಿ, ಇಂದು ಸಂಜೆ ನಾನು ನಿಮಗೆ ಫೋನ್ ಮಾಡುತ್ತೇನೆ.",
  "ml-IN": "നമസ്കാരം മുത്തശ്ശി, ഇന്ന് വൈകുന്നേരം ഞാൻ വിളിക്കാം.",
  "pa-IN": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਨਾਨੀ ਜੀ, ਅੱਜ ਸ਼ਾਮ ਨੂੰ ਮੈਂ ਤੁਹਾਨੂੰ ਫ਼ੋਨ ਕਰਾਂਗਾ।",
  "od-IN": "ନମସ୍କାର ଆଈ, ଆଜି ସନ୍ଧ୍ୟାରେ ମୁଁ ତୁମକୁ ଫୋନ୍ କରିବି।",
};

async function run() {
  loadEnvLocal();

  if (!isAiConfigured()) {
    console.error("ERROR: GEMINI_API_KEY (or SARVAM_API_KEY) is not set in .env.local or environment.");
    process.exit(1);
  }

  console.log(
    `Testing Aangan voice loop across 11 languages using [${resolveAiProvider()}] (Speech -> Text -> Translate -> Speech)...\n`
  );
  const results: Array<{ code: string; label: string; pass: boolean; detail: string }> = [];

  for (const lang of AANGAN_LANGUAGES) {
    const started = Date.now();
    const seedSentence = SAMPLE_LINES[lang.code];
    try {
      // 1. Seed spoken clip
      const seedAudio = await synthesizeSpeech({
        text: seedSentence,
        languageCode: lang.code,
        speakerGender: "Female",
      });

      // 2. Speech -> Text
      const stt = await transcribeSpeech({
        buffer: seedAudio.audioBuffer,
        filename: seedAudio.contentType.includes("wav") ? "sample.wav" : "sample.mp3",
        contentType: seedAudio.contentType,
        languageCode: lang.code,
        mode: "codemix",
      });
      if (!stt.transcript.trim()) {
        throw new Error("STT returned empty transcript");
      }

      // 3. Text -> Translate (to English or Hindi, then back to target language)
      const bridgeTarget = lang.code === "en-IN" ? "hi-IN" : "en-IN";
      const toBridge = await translateFamilyText({
        text: stt.transcript,
        sourceLanguageCode: lang.code,
        targetLanguageCode: bridgeTarget,
      });
      if (!toBridge.translatedText.trim()) {
        throw new Error(`Translation to ${bridgeTarget} returned empty text`);
      }

      const backToTarget = await translateFamilyText({
        text: toBridge.translatedText,
        sourceLanguageCode: bridgeTarget,
        targetLanguageCode: lang.code,
      });
      if (!backToTarget.translatedText.trim()) {
        throw new Error(`Back-translation to ${lang.code} returned empty text`);
      }

      // 4. Text -> Speech
      const outAudio = await synthesizeSpeech({
        text: backToTarget.translatedText,
        languageCode: lang.code,
        speakerGender: "Female",
      });
      if (outAudio.audioBuffer.byteLength < 1000) {
        throw new Error("TTS audio output unexpectedly small");
      }

      const ms = Date.now() - started;
      results.push({
        code: lang.code,
        label: lang.label,
        pass: true,
        detail: `PASS (${ms} ms, speaker=${outAudio.speaker}, audio=${outAudio.audioBuffer.byteLength} B)`,
      });
      console.log(`[PASS] ${lang.code.padEnd(6)} ${lang.label.padEnd(10)} -> ${ms} ms (${outAudio.speaker})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        code: lang.code,
        label: lang.label,
        pass: false,
        detail: `FAIL: ${msg}`,
      });
      console.error(`[FAIL] ${lang.code.padEnd(6)} ${lang.label.padEnd(10)} -> ${msg}`);
    }
  }

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nSummary: ${passed}/${results.length} languages passed.`);
  if (passed !== results.length) {
    process.exit(1);
  }
}

void run();
