export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  dictateCode: string;
}

/**
 * Supported Aangan languages verified from Sarvam docs:
 * https://docs.sarvam.ai/api/getting-started/supported-languages.md
 * Note: Odia is `od-IN` on Saaras REST, Mayura, Sarvam-Translate, and Bulbul,
 * and `or-IN` on Dictate and Realtime WebSocket.
 */
export const AANGAN_LANGUAGES: readonly LanguageOption[] = [
  { code: "hi-IN", label: "Hindi", nativeLabel: "हिन्दी", dictateCode: "hi-IN" },
  { code: "en-IN", label: "English", nativeLabel: "English", dictateCode: "en-IN" },
  { code: "bn-IN", label: "Bengali", nativeLabel: "বাংলা", dictateCode: "bn-IN" },
  { code: "ta-IN", label: "Tamil", nativeLabel: "தமிழ்", dictateCode: "ta-IN" },
  { code: "te-IN", label: "Telugu", nativeLabel: "తెలుగు", dictateCode: "te-IN" },
  { code: "mr-IN", label: "Marathi", nativeLabel: "मराठी", dictateCode: "mr-IN" },
  { code: "gu-IN", label: "Gujarati", nativeLabel: "ગુજરાતી", dictateCode: "gu-IN" },
  { code: "kn-IN", label: "Kannada", nativeLabel: "ಕನ್ನಡ", dictateCode: "kn-IN" },
  { code: "ml-IN", label: "Malayalam", nativeLabel: "മലയാളം", dictateCode: "ml-IN" },
  { code: "pa-IN", label: "Punjabi", nativeLabel: "ਪੰਜਾਬੀ", dictateCode: "pa-IN" },
  { code: "od-IN", label: "Odia", nativeLabel: "ଓଡ଼ିଆ", dictateCode: "or-IN" },
] as const;

export const STT_LANGUAGE_CODES = new Set<string>([
  "unknown",
  ...AANGAN_LANGUAGES.map((lang) => lang.code),
]);

export const STT_MODES = ["codemix", "transcribe", "translate", "verbatim", "translit"] as const;
export type SttMode = (typeof STT_MODES)[number];

export function isValidSttMode(value: string): value is SttMode {
  return (STT_MODES as readonly string[]).includes(value);
}

export function getLanguageDisplayName(code: string | null | undefined): string {
  if (!code || code === "unknown") return "Auto-detect";
  const match = AANGAN_LANGUAGES.find((lang) => lang.code === code);
  return match ? `${match.label} (${match.nativeLabel})` : code;
}
