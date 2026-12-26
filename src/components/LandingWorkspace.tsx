"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  PhoneIcon,
  ShareIcon,
} from "@/components/Icons";
import { SaarasTestBench } from "@/components/SaarasTestBench";
import { AANGAN_LANGUAGES } from "@/lib/languages";
import type { MemberRole, SpeakerGender } from "@/lib/types";

interface DraftMember {
  name: string;
  relation: string;
  language_code: string;
  speaker_gender: SpeakerGender;
  role: MemberRole;
  phone: string;
}

interface CreatedMemberLink {
  id: string;
  name: string;
  relation: string;
  role: MemberRole;
  access_token?: string;
}

interface HealthStatus {
  ok: boolean;
  aiProvider?: "gemini" | "sarvam" | null;
  aiConfigured?: boolean;
  geminiConfigured?: boolean;
  sarvamConfigured: boolean;
  databaseProvider?: "firebase" | "supabase" | null;
  databaseConfigured?: boolean;
  firebaseConfigured?: boolean;
  supabaseConfigured: boolean;
}

const PREVIEW_SAMPLES: Record<
  string,
  {
    translatedNote: string;
    why: string;
    questions: [string, string, string];
  }
> = {
  "en-IN": {
    translatedNote:
      "Knee has been aching slightly since Tuesday; Dr. Mehta's checkup is tomorrow at 10:30 AM.",
    why: "Health follow-up · Clinic visit scheduled tomorrow morning.",
    questions: [
      "How is the knee pain feeling today?",
      "Do you need a ride to Dr. Mehta at 10:30 AM?",
      "Are your morning blood pressure tablets still in stock?",
    ],
  },
  "hi-IN": {
    translatedNote:
      "मंगलवार से घुटने में हल्का दर्द है; कल सुबह 10:30 बजे डॉ. मेहता से अपॉइंटमेंट है।",
    why: "स्वास्थ्य अपडेट · कल सुबह क्लिनिक जाने का समय तय है।",
    questions: [
      "आज घुटने का दर्द कैसा लग रहा है?",
      "क्या कल 10:30 बजे क्लिनिक जाने के लिए किसी साथ की ज़रूरत है?",
      "क्या सुबह की दवाइयाँ पूरी बची हैं?",
    ],
  },
  "ta-IN": {
    translatedNote:
      "செவ்வாய்க்கிழமை முதல் முழங்காலில் லேசான வலி; நாளை காலை 10:30 மணிக்கு டாக்டர் மேத்தா சந்திப்பு.",
    why: "உடல்நலப் பின்தொடர்தல் · நாளை காலை மருத்துவமனைச் சந்திப்பு.",
    questions: [
      "இன்று முழங்கால் வலி எப்படி இருக்கிறது?",
      "நாளை 10:30 மணிக்கு மருத்துவமனை செல்ல துணை தேவையா?",
      "காலை மாத்திரைகள் கையிருப்பில் உள்ளதா?",
    ],
  },
  "bn-IN": {
    translatedNote:
      "মঙ্গলবার থেকে হাঁটুতে হালকা ব্যথা; আগামীকাল সকাল ১০:৩০-এ ডঃ মেহতার সাথে দেখা।",
    why: "স্বাস্থ্য আপডেট · আগামীকাল সকালে ডাক্তার দেখানোর সময় রয়েছে।",
    questions: [
      "আজ হাঁটুর ব্যথা এখন কেমন আছে?",
      "কাল সকাল ১০:৩০-এ ক্লিনিকে যাওয়ার জন্য সাহায্য লাগবে কি?",
      "সকালের ওষুধ কি এখনও যথেষ্ট আছে?",
    ],
  },
  "mr-IN": {
    translatedNote:
      "मंगळवारपासून गुडघ्यात थोडी दुखणी आहे; उद्या सकाळी १०:३० ला डॉ. मेहतांची भेट आहे.",
    why: "आरोग्य अपडेट · उद्या सकाळी दवाखान्यात जाण्याचे नियोजन आहे.",
    questions: [
      "आज गुडघ्याचा त्रास कसा आहे?",
      "उद्या १०:३० ला दवाखान्यात जाण्यासाठी मदत हवी आहे का?",
      "सकाळच्या गोळ्या अजून शिल्लक आहेत का?",
    ],
  },
  "gu-IN": {
    translatedNote:
      "મંગળવારથી ઘૂંટણમાં હળવો દુખાવો છે; કાલે સવારે ૧૦:૩૦ વાગ્યે ડૉ. મહેતાની મુલાકાત છે.",
    why: "સ્વાસ્થ્ય નોંધ · આવતીકાલે સવારે ક્લિનિકની મુલાકાત નક્કી છે.",
    questions: [
      "આજે ઘૂંટણનો દુખાવો કેવો લાગે છે?",
      "કાલે ૧૦:૩૦ વાગ્યે ક્લિનિક જવા માટે કોઈની મદદ જોઈએ છે?",
      "સવારની દવાઓ પૂરતી બચી છે ને?",
    ],
  },
  "te-IN": {
    translatedNote:
      "మంగళవారం నుండి మోకాలిలో కొంచెం నొప్పిగా ఉంది; రేపు ఉదయం 10:30 గంటలకు డాక్టర్ మెహతా అపాయింట్‌మెంట్.",
    why: "ఆరోగ్య సమాచారం · రేపు ఉదయం క్లినిక్ సందర్శన ఉంది.",
    questions: [
      "ఈరోజు మోకాలి నొప్పి ఎలా ఉంది?",
      "రేపు 10:30 కి క్లినిక్‌కు వెళ్లడానికి సహాయం అవసరమా?",
      "ఉదయం వేసుకునే మందులు సరిపడా ఉన్నాయా?",
    ],
  },
  "kn-IN": {
    translatedNote:
      "ಮಂಗಳವಾರದಿಂದ ಮೊಣಕಾಲಿನಲ್ಲಿ ಸ್ವಲ್ಪ ನೋವಿದೆ; ನಾಳೆ ಬೆಳಿಗ್ಗೆ 10:30ಕ್ಕೆ ಡಾ. ಮೆಹ್ತಾ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್.",
    why: "ಆರೋಗ್ಯ ಮಾಹಿತಿ · ನಾಳೆ ಬೆಳಿಗ್ಗೆ ಕ್ಲಿನಿಕ್ ಭೇಟಿ ನಿಗದಿಯಾಗಿದೆ.",
    questions: [
      "ಇಂದು ಮೊಣಕಾಲಿನ ನೋವು ಹೇಗಿದೆ?",
      "ನಾಳೆ 10:30ಕ್ಕೆ ಕ್ಲಿನಿಕ್‌ಗೆ ಹೋಗಲು ಸಹಾಯ ಬೇಕೇ?",
      "ಬೆಳಗಿನ ಮಾತ್ರೆಗಳು ಇನ್ನೂ ಸಾಕಷ್ಟಿವೆಯೇ?",
    ],
  },
  "ml-IN": {
    translatedNote:
      "ചൊവ്വാഴ്ച മുതൽ മുട്ടിൽ ചെറിയ വേദനയുണ്ട്; നാಳೆ രാവിലെ 10:30-ന് ഡോ. മേത്തയെ കാണാനുണ്ട്.",
    why: "ആരോഗ്യ വിവരം · നാളെ രാവിലെ ക്ലിനിക് സന്ദർശനം നിശ്ചയിച്ചിട്ടുണ്ട്.",
    questions: [
      "ഇന്ന് മുട്ടുവേദനയ്ക്ക് കുറവുണ്ടോ?",
      "നാളെ 10:30-ന് ക്ലിനിക്കിൽ പോകാൻ ആരെങ്കിലും കൂടെ വേണോ?",
      "രാവിലത്തെ മരുന്നുകൾ തീരാറായിട്ടുണ്ടോ?",
    ],
  },
  "pa-IN": {
    translatedNote:
      "ਮੰਗਲਵਾਰ ਤੋਂ ਗੋਡੇ ਵਿੱਚ ਹਲਕਾ ਦਰਦ ਹੈ; ਕੱਲ੍ਹ ਸਵੇਰੇ 10:30 ਵਜੇ ਡਾ. ਮਹਿਤਾ ਨਾਲ ਮੁਲਾਕਾਤ ਹੈ।",
    why: "ਸਿਹਤ ਜਾਣਕਾਰੀ · ਕੱਲ੍ਹ ਸਵੇਰੇ ਕਲੀਨਿਕ ਜਾਣ ਦਾ ਸਮਾਂ ਤੈਅ ਹੈ।",
    questions: [
      "ਅੱਜ ਗੋਡੇ ਦਾ ਦਰਦ ਕਿਵੇਂ ਮਹਿਸੂਸ ਹੋ ਰਿਹਾ ਹੈ?",
      "ਕੀ ਕੱਲ੍ਹ 10:30 ਵਜੇ ਕਲੀਨਿਕ ਜਾਣ ਲਈ ਕਿਸੇ ਦੀ ਮਦਦ ਚਾਹੀਦੀ ਹੈ?",
      "ਕੀ ਸਵੇਰ ਦੀਆਂ ਦਵਾਈਆਂ ਹਾਲੇ ਮੌਜੂਦ ਹਨ?",
    ],
  },
  "od-IN": {
    translatedNote:
      "ମଙ୍ଗଳବାରଠାରୁ ଆଣ୍ଠୁରେ ହାଲୁକା ଯନ୍ତ୍ରଣା ହେଉଛି; ଆସନ୍ତାକାଲି ସକାଳ ୧୦:୩୦ରେ ଡାକ୍ତର ମେହତାଙ୍କ ସହ ସାକ୍ଷାତ ଅଛି।",
    why: "ସ୍ୱାସ୍ଥ୍ୟ ସୂଚନା · ଆସନ୍ତାକାଲି ସକାଳେ କ୍ଲିନିକ୍ ଯିବାର ସମୟ ସ୍ଥିର ହୋଇଛି।",
    questions: [
      "ଆଜି ଆଣ୍ଠୁ ଯନ୍ତ୍ରଣା କେମିତି ଅଛି?",
      "କାଲି ୧୦:୩୦ରେ କ୍ଲିନିକ୍ ଯିବାକୁ ସାହାଯ୍ୟ ଦରକାର କି?",
      "ସକାଳ ଔଷଧ ସବୁ ଠିକ୍ ଭାବରେ ଅଛି ତ?",
    ],
  },
};

export function LandingWorkspace() {
  const router = useRouter();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [previewLang, setPreviewLang] = useState("en-IN");
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [showMicCheck, setShowMicCheck] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [courtyardName, setCourtyardName] = useState("");
  const [members, setMembers] = useState<DraftMember[]>([
    {
      name: "",
      relation: "Self",
      language_code: "en-IN",
      speaker_gender: "Female",
      role: "coordinator",
      phone: "",
    },
    {
      name: "",
      relation: "Nani",
      language_code: "hi-IN",
      speaker_gender: "Female",
      role: "elder",
      phone: "",
    },
  ]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    courtyard: { name: string; coordinator_token: string };
    members: CreatedMemberLink[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HealthStatus | null) => {
        if (!cancelled && data) setHealth(data);
      })
      .catch(() => {
        // Non-blocking status check
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLaunchDemo = async () => {
    setDemoLoading(true);
    setDemoError(null);
    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = (await res.json()) as {
        coordinatorToken?: string;
        error?: string;
      };
      if (!res.ok || !payload.coordinatorToken) {
        setDemoError(
          payload.error ??
            "Could not open the demo family right now. Configure GEMINI_API_KEY (or SARVAM_API_KEY) and Firebase or Supabase env vars."
        );
        return;
      }
      router.push(`/c/${payload.coordinatorToken}`);
    } catch {
      setDemoError("Network error while creating demo family. Please try again.");
    } finally {
      setDemoLoading(false);
    }
  };

  const updateMember = (idx: number, patch: Partial<DraftMember>) => {
    setMembers((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  const addDraftMember = () => {
    setMembers((prev) => [
      ...prev,
      {
        name: "",
        relation: "",
        language_code: "hi-IN",
        speaker_gender: "Female",
        role: "member",
        phone: "",
      },
    ]);
  };

  const removeDraftMember = (idx: number) => {
    if (members.length <= 1) return;
    setMembers((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCreateCourtyard = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const validMembers = members.filter(
      (m) => m.name.trim().length > 0 && m.relation.trim().length > 0
    );
    if (!courtyardName.trim() || validMembers.length === 0) {
      setCreateError("Please enter a courtyard name and at least one member.");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/courtyards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courtyardName: courtyardName.trim(),
          members: validMembers.map((m) => ({
            ...m,
            phone: m.phone.trim() || undefined,
          })),
        }),
      });
      const data = (await res.json()) as {
        courtyard?: { name: string; coordinator_token: string };
        members?: CreatedMemberLink[];
        error?: string;
      };
      if (!res.ok || !data.courtyard || !data.members) {
        setCreateError(
          data.error ?? "Could not create courtyard. Check database configuration."
        );
        return;
      }
      setCreatedResult({
        courtyard: data.courtyard,
        members: data.members,
      });
    } catch {
      setCreateError("Network error while creating courtyard. Please retry.");
    } finally {
      setCreating(false);
    }
  };

  const handleCopyPath = async (id: string, path: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const handleShareWhatsApp = (memberName: string, path: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    const msg = `Namaste ${memberName} — open your private Aangan family voice link (no login needed): ${fullUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(msg)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const previewSample = PREVIEW_SAMPLES[previewLang] ?? PREVIEW_SAMPLES["en-IN"];
  const aiReady = Boolean(
    health?.aiConfigured || health?.geminiConfigured || health?.sarvamConfigured
  );
  const dbReady = Boolean(
    health?.databaseConfigured || health?.firebaseConfigured || health?.supabaseConfigured
  );
  const needsSetup = health !== null && (!aiReady || !dbReady);
  const activeDbLabel =
    health?.databaseProvider === "firebase"
      ? "Firebase DB ready"
      : health?.databaseProvider === "supabase"
        ? "Supabase DB ready"
        : "DB ready";
  const activeStatusLabel =
    health?.aiProvider === "gemini"
      ? `Gemini AI · ${activeDbLabel}`
      : health?.aiProvider === "sarvam"
        ? `Sarvam AI · ${activeDbLabel}`
        : activeDbLabel;

  return (
    <div className="space-y-16">
      {/* Minimalist Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6E2DA] pb-5">
        <div className="flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C84B24]" />
          <span className="text-sm font-semibold tracking-tight text-[#141413]">
            Aangan
          </span>
          <span className="hidden rounded-full border border-[#E6E2DA] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#6B6862] sm:inline-block">
            11 Indian languages
          </span>
        </div>

        <div className="flex items-center gap-4">
          {health && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#6B6862]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  needsSetup ? "bg-amber-500" : "bg-[#1E6B43]"
                }`}
              />
              {needsSetup ? "Local env setup needed" : activeStatusLabel}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowMicCheck((v) => !v)}
            className="text-xs font-medium text-[#6B6862] transition-colors hover:text-[#141413]"
          >
            {showMicCheck ? "Close voice test" : "Voice mic test"}
          </button>
        </div>
      </header>

      {/* Optional Minimalist Voice Mic Check Drawer */}
      {showMicCheck && (
        <section className="rounded-2xl border border-[#E6E2DA] bg-white p-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
              Live Voice-to-Text Test
            </p>
            <span className="text-xs text-[#6B6862]">
              Multimodal STT · auto-detects code-mixed speech
            </span>
          </div>
          <SaarasTestBench />
        </section>
      )}

      {/* Calm Asymmetric Editorial Hero + Live Product Preview */}
      <section className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6862]">
            Family Voice Bridge
          </p>
          <h1 className="mt-3 text-4xl font-semibold leading-[1.1] tracking-tight text-[#141413] sm:text-5xl">
            Hear your family. Know when to call.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-[#6B6862]">
            Elders speak in their comfort tongue. Each listener hears the note in theirs—and Gemini AI turns quiet updates into one thoughtful phone call today.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleLaunchDemo()}
              disabled={demoLoading}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#C84B24] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#A93B18] disabled:opacity-60"
            >
              <span>{demoLoading ? "Preparing demo family…" : "Try the demo family"}</span>
              <ArrowRightIcon className="h-4 w-4" />
            </button>
            <a
              href="#create-courtyard"
              className="inline-flex h-12 items-center rounded-xl border border-[#E6E2DA] bg-white px-5 text-sm font-medium text-[#141413] transition-colors hover:bg-[#F2EFE9]"
            >
              Create courtyard
            </a>
          </div>

          <p className="mt-4 text-xs text-[#9C978E]">
            No logins or downloads · Private unguessable links · Synthetic judge demo
          </p>

          {demoError && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
            >
              {demoError}
            </p>
          )}

          {needsSetup && !demoError && (
            <div className="mt-5 rounded-xl border border-[#E6E2DA] bg-white px-4 py-3 text-xs text-[#6B6862]">
              <span className="font-semibold text-[#141413]">Local keys notice: </span>
              Add{" "}
              {!aiReady ? (
                <code className="rounded bg-[#FAF9F6] px-1 py-0.5 font-mono text-[11px] text-[#141413]">
                  GEMINI_API_KEY
                </code>
              ) : null}
              {!aiReady && !dbReady ? " and " : null}
              {!dbReady ? (
                <code className="rounded bg-[#FAF9F6] px-1 py-0.5 font-mono text-[11px] text-[#141413]">
                  Firebase or Supabase DB credentials
                </code>
              ) : null}{" "}
              to{" "}
              <code className="rounded bg-[#FAF9F6] px-1 py-0.5 font-mono text-[11px] text-[#141413]">
                .env.local
              </code>{" "}
              to persist live voice notes and launch the interactive demo.
            </div>
          )}
        </div>

        {/* Interactive Minimalist Product Preview */}
        <div className="rounded-2xl border border-[#E6E2DA] bg-white p-5 sm:p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0EDE6] pb-3.5">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9C978E]">
                Sample Call Today
              </span>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="text-sm font-semibold text-[#141413]">
                  Call Nani today
                </span>
                <span className="rounded-full border border-[#CBE2D1] bg-[#F3FAF5] px-2 py-0.5 text-[11px] font-semibold text-[#1E6B43]">
                  84% priority
                </span>
              </div>
            </div>

            <select
              aria-label="Preview listener language"
              value={previewLang}
              onChange={(e) => setPreviewLang(e.target.value)}
              className="h-8 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-2 text-xs font-medium text-[#141413] focus:border-[#C84B24] focus:outline-none"
            >
              {AANGAN_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label} — {lang.nativeLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 rounded-xl border border-[#F0EDE6] bg-[#FAF9F6] p-3.5">
            <div className="flex items-center justify-between text-[11px] text-[#6B6862]">
              <span>Spoken by Nani · Hindi (18s)</span>
              <span>Translated preview</span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[#141413]">
              &ldquo;{previewSample.translatedNote}&rdquo;
            </p>
          </div>

          <p className="mt-4 text-xs font-medium text-[#6B6862]">
            {previewSample.why}
          </p>

          <ol className="mt-3 space-y-2 border-t border-[#F0EDE6] pt-3.5">
            {previewSample.questions.map((question, idx) => (
              <li
                key={idx}
                className="flex gap-2.5 text-xs leading-relaxed text-[#262523]"
              >
                <span className="font-mono text-[11px] text-[#C84B24]">
                  0{idx + 1}
                </span>
                <span>{question}</span>
              </li>
            ))}
          </ol>

          <div className="mt-4 flex items-center justify-between border-t border-[#F0EDE6] pt-3.5 text-[11px] text-[#9C978E]">
            <span className="inline-flex items-center gap-1.5 text-[#1E6B43]">
              <PhoneIcon className="h-3.5 w-3.5" />
              One tap calls · Post-call recap updates threads
            </span>
          </div>
        </div>
      </section>

      {/* Calm 3-Step Workflow Strip */}
      <section className="grid gap-6 border-t border-[#E6E2DA] pt-10 sm:grid-cols-3">
        <div>
          <p className="font-mono text-xs text-[#C84B24]">01 · Speak</p>
          <h2 className="mt-1.5 text-sm font-semibold text-[#141413]">
            Effortless voice for elders
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#6B6862]">
            Two large high-contrast buttons—or photograph a bill or prescription—with spoken instructions and zero menus.
          </p>
        </div>
        <div>
          <p className="font-mono text-xs text-[#C84B24]">02 · Translate</p>
          <h2 className="mt-1.5 text-sm font-semibold text-[#141413]">
            Every listener&rsquo;s own tongue
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#6B6862]">
            Multimodal speech-to-text handles code-mixed speech, adapts tone across 11 Indian languages, and caches spoken audio.
          </p>
        </div>
        <div>
          <p className="font-mono text-xs text-[#C84B24]">03 · Call</p>
          <h2 className="mt-1.5 text-sm font-semibold text-[#141413]">
            One clear priority call
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#6B6862]">
            Extracts grounded threads, ranks urgency, reads scanned bills aloud, and turns post-call recaps into updates.
          </p>
        </div>
      </section>

      {/* 11-Script Presence Strip */}
      <section className="rounded-2xl border border-[#E6E2DA] bg-white px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
            Preview across scripts
          </span>
          <div className="flex flex-wrap gap-1.5">
            {AANGAN_LANGUAGES.map((lang) => {
              const active = previewLang === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setPreviewLang(lang.code)}
                  className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
                    active
                      ? "bg-[#141413] font-medium text-white"
                      : "bg-[#FAF9F6] text-[#6B6862] hover:bg-[#F2EFE9] hover:text-[#141413]"
                  }`}
                >
                  {lang.nativeLabel}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Created Courtyard Links */}
      {createdResult && (
        <section className="rounded-2xl border border-[#CBE2D1] bg-[#F3FAF5] p-6">
          <h2 className="text-base font-semibold text-[#14281D]">
            {createdResult.courtyard.name} is ready
          </h2>
          <p className="mt-1 text-xs text-[#3F624D]">
            Bookmark Coordinator Home and share each member&rsquo;s private link via WhatsApp or copy.
          </p>

          <div className="mt-4 divide-y divide-[#CBE2D1] rounded-xl border border-[#CBE2D1] bg-white px-4">
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="text-xs font-semibold text-[#141413]">
                Coordinator Home
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyPath(
                      "coordinator-home",
                      `/c/${createdResult.courtyard.coordinator_token}`
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E6E2DA] px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6]"
                >
                  {copiedId === "coordinator-home" ? (
                    <CheckIcon className="h-3.5 w-3.5 text-[#1E6B43]" />
                  ) : (
                    <CopyIcon className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === "coordinator-home" ? "Copied" : "Copy"}</span>
                </button>
                <Link
                  href={`/c/${createdResult.courtyard.coordinator_token}`}
                  className="text-xs font-semibold text-[#1E6B43] hover:underline"
                >
                  Open Home →
                </Link>
              </div>
            </div>

            {createdResult.members.map((m) => {
              const path =
                m.role === "elder"
                  ? `/e/${m.access_token}`
                  : m.role === "coordinator"
                    ? `/c/${m.access_token}`
                    : `/m/${m.access_token}`;
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <span className="text-xs text-[#141413]">
                    {m.name} ({m.relation}) ·{" "}
                    <span className="text-[#6B6862]">
                      {m.role === "elder" ? "Elder 2-button screen" : m.role}
                    </span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyPath(m.id, path)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E6E2DA] px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6]"
                    >
                      {copiedId === m.id ? (
                        <CheckIcon className="h-3.5 w-3.5 text-[#1E6B43]" />
                      ) : (
                        <CopyIcon className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === m.id ? "Copied" : "Copy"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareWhatsApp(m.name, path)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBE2D1] bg-[#F3FAF5] px-2.5 py-1 text-xs font-medium text-[#1E6B43] hover:bg-[#E7F4EC]"
                    >
                      <ShareIcon className="h-3.5 w-3.5" />
                      <span>WhatsApp</span>
                    </button>
                    <Link
                      href={path}
                      className="text-xs font-semibold text-[#C84B24] hover:underline"
                    >
                      Open →
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Minimalist Create Courtyard Form */}
      <section
        id="create-courtyard"
        className="border-t border-[#E6E2DA] pt-10"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-[#141413]">
              Create your family courtyard
            </h2>
            <p className="mt-1 text-xs text-[#6B6862]">
              Add the family members you keep up with—each person receives one private link in their own language.
            </p>
          </div>
          <span className="text-xs text-[#6B6862]">
            No login · Instant links
          </span>
        </div>

        <form onSubmit={(e) => void handleCreateCourtyard(e)} className="mt-6 space-y-6">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
              Courtyard name
              <input
                type="text"
                value={courtyardName}
                onChange={(e) => setCourtyardName(e.target.value)}
                placeholder="e.g. Joshi Family"
                required
                className="mt-2 h-11 w-full rounded-xl border border-[#E6E2DA] bg-white px-3.5 text-sm font-normal normal-case tracking-normal text-[#141413] placeholder:text-[#9C978E] focus:border-[#C84B24] focus:outline-none"
              />
            </label>
          </div>

          <div className="space-y-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
              Members
            </span>

            {members.map((m, idx) => (
              <div
                key={idx}
                className="grid gap-2.5 rounded-2xl border border-[#E6E2DA] bg-white p-4 sm:grid-cols-3"
              >
                <input
                  type="text"
                  value={m.name}
                  onChange={(e) => updateMember(idx, { name: e.target.value })}
                  placeholder={idx === 0 ? "Your name" : "Name (e.g. Nani)"}
                  required
                  className="h-10 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm focus:border-[#C84B24] focus:outline-none"
                />
                <input
                  type="text"
                  value={m.relation}
                  onChange={(e) => updateMember(idx, { relation: e.target.value })}
                  placeholder="Relation"
                  required
                  className="h-10 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm focus:border-[#C84B24] focus:outline-none"
                />
                <select
                  value={m.language_code}
                  onChange={(e) =>
                    updateMember(idx, { language_code: e.target.value })
                  }
                  className="h-10 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-2.5 text-sm focus:border-[#C84B24] focus:outline-none"
                >
                  {AANGAN_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label} — {lang.nativeLabel}
                    </option>
                  ))}
                </select>
                <select
                  value={m.role}
                  onChange={(e) =>
                    updateMember(idx, { role: e.target.value as MemberRole })
                  }
                  className="h-10 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-2.5 text-sm focus:border-[#C84B24] focus:outline-none"
                >
                  <option value="coordinator">Coordinator</option>
                  <option value="elder">Elder (2-button)</option>
                  <option value="member">Member</option>
                </select>
                <select
                  value={m.speaker_gender}
                  onChange={(e) =>
                    updateMember(idx, {
                      speaker_gender: e.target.value as SpeakerGender,
                    })
                  }
                  className="h-10 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-2.5 text-sm focus:border-[#C84B24] focus:outline-none"
                >
                  <option value="Female">Female voice</option>
                  <option value="Male">Male voice</option>
                </select>
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    value={m.phone}
                    onChange={(e) => updateMember(idx, { phone: e.target.value })}
                    placeholder="Phone (optional)"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm focus:border-[#C84B24] focus:outline-none"
                  />
                  {members.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeDraftMember(idx)}
                      aria-label="Remove member"
                      className="px-2 text-xs text-[#6B6862] hover:text-red-700"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {createError && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
            >
              {createError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={addDraftMember}
              className="h-11 rounded-xl border border-[#E6E2DA] bg-white px-4 text-xs font-semibold text-[#141413] hover:bg-[#F2EFE9]"
            >
              + Add member
            </button>
            <button
              type="submit"
              disabled={creating}
              className="h-11 rounded-xl bg-[#141413] px-6 text-xs font-semibold text-white transition-colors hover:bg-[#2B2B29] disabled:opacity-60"
            >
              {creating ? "Creating…" : "Create private links"}
            </button>
          </div>
        </form>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E2DA] pt-6 text-xs text-[#9C978E]">
        <span>
          11 Indian languages · Gemini AI (with optional Sarvam fallback) · Firebase &amp; Supabase
        </span>
        <span>Server-side keys only · One-click courtyard deletion</span>
      </footer>
    </div>
  );
}
