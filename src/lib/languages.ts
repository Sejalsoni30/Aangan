export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  dictateCode: string;
  femaleSpeaker: string;
  maleSpeaker: string;
}

/**
 * Supported Aangan languages verified from Sarvam docs:
 * - Supported languages: https://docs.sarvam.ai/api/getting-started/supported-languages.md
 * - Bulbul v4 Flash voices: https://docs.sarvam.ai/api-reference/text-to-speech/convert.md
 * Note: Odia is `od-IN` on Saaras REST, Mayura, Sarvam-Translate, Bulbul, and Document AI,
 * and `or-IN` on Dictate and Realtime STT. Odia Bulbul v4 speaker IDs use `_or_`.
 */
export const AANGAN_LANGUAGES: readonly LanguageOption[] = [
  {
    code: "hi-IN",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    dictateCode: "hi-IN",
    femaleSpeaker: "aparna_hi_customer",
    maleSpeaker: "shubh_hi_customer",
  },
  {
    code: "en-IN",
    label: "English",
    nativeLabel: "English",
    dictateCode: "en-IN",
    femaleSpeaker: "aparna_en_companion",
    maleSpeaker: "shubh_en_narration_gentle",
  },
  {
    code: "bn-IN",
    label: "Bengali",
    nativeLabel: "বাংলা",
    dictateCode: "bn-IN",
    femaleSpeaker: "roopa_bn_conversational",
    maleSpeaker: "arnab_bn_conversation",
  },
  {
    code: "ta-IN",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    dictateCode: "ta-IN",
    femaleSpeaker: "nila_ta_customer",
    maleSpeaker: "arun_ta_customer",
  },
  {
    code: "te-IN",
    label: "Telugu",
    nativeLabel: "తెలుగు",
    dictateCode: "te-IN",
    femaleSpeaker: "sravani_te_companion",
    maleSpeaker: "charan_te_companion",
  },
  {
    code: "mr-IN",
    label: "Marathi",
    nativeLabel: "मराठी",
    dictateCode: "mr-IN",
    femaleSpeaker: "ishita_mr_conversational",
    maleSpeaker: "nilesh_mr_conversation",
  },
  {
    code: "gu-IN",
    label: "Gujarati",
    nativeLabel: "ગુજરાતી",
    dictateCode: "gu-IN",
    femaleSpeaker: "pooja_gu_conversational",
    maleSpeaker: "bhavik_gu_conversation",
  },
  {
    code: "kn-IN",
    label: "Kannada",
    nativeLabel: "ಕನ್ನಡ",
    dictateCode: "kn-IN",
    femaleSpeaker: "chaitra_kn_conversation",
    maleSpeaker: "chetan_kn_conversation",
  },
  {
    code: "ml-IN",
    label: "Malayalam",
    nativeLabel: "മലയാളം",
    dictateCode: "ml-IN",
    femaleSpeaker: "anagha_ml_companion",
    maleSpeaker: "midhun_ml_companion",
  },
  {
    code: "pa-IN",
    label: "Punjabi",
    nativeLabel: "ਪੰਜਾਬੀ",
    dictateCode: "pa-IN",
    femaleSpeaker: "harpreet_pa_narration",
    maleSpeaker: "anand_pa_conversation",
  },
  {
    code: "od-IN",
    label: "Odia",
    nativeLabel: "ଓଡ଼ିଆ",
    dictateCode: "or-IN",
    femaleSpeaker: "rashmita_or_companion",
    maleSpeaker: "niranjan_or_companion",
  },
] as const;

export const SUPPORTED_LANGUAGE_CODES = new Set<string>(
  AANGAN_LANGUAGES.map((lang) => lang.code)
);

export const STT_LANGUAGE_CODES = new Set<string>([
  "unknown",
  ...AANGAN_LANGUAGES.map((lang) => lang.code),
]);

export const STT_MODES = ["codemix", "transcribe", "translate", "verbatim", "translit"] as const;
export type SttMode = (typeof STT_MODES)[number];

export function isValidSttMode(value: string): value is SttMode {
  return (STT_MODES as readonly string[]).includes(value);
}

export function getLanguageOption(code: string | null | undefined): LanguageOption {
  return (
    AANGAN_LANGUAGES.find((lang) => lang.code === code) ?? AANGAN_LANGUAGES[0]
  );
}

export function getLanguageDisplayName(code: string | null | undefined): string {
  if (!code || code === "unknown") return "Auto-detect";
  const match = AANGAN_LANGUAGES.find((lang) => lang.code === code);
  return match ? `${match.label} (${match.nativeLabel})` : code;
}

export function pickBulbulV4Speaker(
  languageCode: string,
  gender: "Female" | "Male" = "Female"
): string {
  const lang = getLanguageOption(languageCode);
  return gender === "Male" ? lang.maleSpeaker : lang.femaleSpeaker;
}

export function toDictateLanguageCode(languageCode: string | null | undefined): string {
  if (!languageCode || languageCode === "unknown" || languageCode === "auto") {
    return "auto";
  }
  const match = AANGAN_LANGUAGES.find((lang) => lang.code === languageCode);
  return match ? match.dictateCode : "auto";
}
