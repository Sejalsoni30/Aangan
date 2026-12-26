"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRightIcon,
  BellAlertIcon,
  CameraIcon,
  CheckIcon,
  CopyIcon,
  MicIcon,
  PauseIcon,
  PhoneIcon,
  PlayIcon,
  ShareIcon,
  ShieldIcon,
  VolumeIcon,
} from "@/components/Icons";
import { NetworkBadge } from "@/components/NetworkBadge";
import { SaarasTestBench } from "@/components/SaarasTestBench";
import { ScrollReveal } from "@/components/ScrollReveal";
import { WaveformBars } from "@/components/WaveformBars";
import { getUiStrings } from "@/lib/i18n/strings";
import { AANGAN_LANGUAGES, getLanguageDisplayName } from "@/lib/languages";
import {
  PREVIEW_DOCUMENTS,
  PREVIEW_ORIGINAL_LANGUAGE,
  PREVIEW_ORIGINAL_TEXT,
  PREVIEW_SAMPLES,
  type PreviewDocKind,
} from "@/lib/preview-samples";
import type { MemberRole, SpeakerGender } from "@/lib/types";

type PreviewPlaybackKind =
  | "original"
  | "translated"
  | "doc-prescription"
  | "doc-bill";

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
  language_code?: string;
  access_token?: string;
}

interface HealthStatus {
  ok: boolean;
  aiProvider?: "gemini" | null;
  aiConfigured?: boolean;
  geminiConfigured?: boolean;
  databaseProvider?: "firebase" | "supabase" | null;
  databaseConfigured?: boolean;
  firebaseConfigured?: boolean;
  supabaseConfigured: boolean;
}

export function LandingWorkspace() {
  const router = useRouter();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [previewLang, setPreviewLang] = useState("en-IN");
  const [previewDocKind, setPreviewDocKind] = useState<PreviewDocKind>("prescription");
  const [revealedDocs, setRevealedDocs] = useState<Record<PreviewDocKind, boolean>>({
    prescription: false,
    bill: false,
  });
  const [simEscalation, setSimEscalation] = useState<"routine" | "urgent">("urgent");
  const [previewPlaying, setPreviewPlaying] = useState<PreviewPlaybackKind | null>(null);
  const [previewLoading, setPreviewLoading] = useState<PreviewPlaybackKind | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [previewEngineLabel, setPreviewEngineLabel] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewBlobCacheRef = useRef<Map<string, string>>(new Map());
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
  const [recapDemoState, setRecapDemoState] = useState<
    "idle" | "recording" | "resolved"
  >("idle");
  const recapTimerRef = useRef<number | null>(null);
  const [elderPreviewMember, setElderPreviewMember] =
    useState<CreatedMemberLink | null>(null);
  const [elderPreviewHint, setElderPreviewHint] = useState<string | null>(null);

  function handleRunRecapDemo() {
    if (recapDemoState === "recording") return;
    if (recapTimerRef.current !== null) {
      window.clearTimeout(recapTimerRef.current);
    }
    setRecapDemoState("recording");
    recapTimerRef.current = window.setTimeout(() => {
      recapTimerRef.current = null;
      setRecapDemoState("resolved");
    }, 900);
  }

  useEffect(() => {
    if (!elderPreviewMember) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setElderPreviewMember(null);
        setElderPreviewHint(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [elderPreviewMember]);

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

  useEffect(() => {
    const cache = previewBlobCacheRef.current;
    return () => {
      if (recapTimerRef.current !== null) {
        window.clearTimeout(recapTimerRef.current);
        recapTimerRef.current = null;
      }
      previewAudioRef.current?.pause();
      previewAudioRef.current = null;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      for (const objectUrl of cache.values()) {
        URL.revokeObjectURL(objectUrl);
      }
      cache.clear();
    };
  }, []);

  const stopPreviewPlayback = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPreviewPlaying(null);
    setPreviewLoading(null);
    setPreviewProgress(0);
  };

  const playWithSpeechFallback = (
    kind: PreviewPlaybackKind,
    text: string,
    langCode: string,
    reason?: string
  ) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setPreviewPlaying(null);
      setPreviewLoading(null);
      setPreviewError(
        reason || "Audio preview requires GEMINI_API_KEY or browser speech support."
      );
      return;
    }

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = langCode;
    utter.rate = kind === "translated" ? 0.98 : 0.92;
    const voices = window.speechSynthesis.getVoices();
    const shortCode = langCode.split("-")[0]?.toLowerCase();
    const matchingVoice =
      voices.find((v) => v.lang.toLowerCase() === langCode.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(shortCode || ""));
    if (matchingVoice) utter.voice = matchingVoice;

    utter.onend = () => {
      setPreviewPlaying(null);
      setPreviewProgress(0);
    };
    utter.onerror = () => {
      setPreviewPlaying(null);
      setPreviewProgress(0);
      setPreviewError("Could not play browser speech on this device.");
    };

    setPreviewLoading(null);
    setPreviewPlaying(kind);
    setPreviewProgress(100);
    setPreviewEngineLabel("Browser voice preview (connect GEMINI_API_KEY for studio audio)");
    window.speechSynthesis.speak(utter);
  };

  const resolvePreviewAudioSpec = (kind: PreviewPlaybackKind): {
    targetLang: string;
    text: string;
  } => {
    if (kind === "original") {
      return {
        targetLang: PREVIEW_ORIGINAL_LANGUAGE,
        text: PREVIEW_ORIGINAL_TEXT,
      };
    }
    if (kind === "doc-prescription") {
      return {
        targetLang: previewLang,
        text:
          PREVIEW_DOCUMENTS.prescription.summaries[previewLang] ??
          PREVIEW_DOCUMENTS.prescription.summaries["en-IN"],
      };
    }
    if (kind === "doc-bill") {
      return {
        targetLang: previewLang,
        text:
          PREVIEW_DOCUMENTS.bill.summaries[previewLang] ??
          PREVIEW_DOCUMENTS.bill.summaries["en-IN"],
      };
    }
    return {
      targetLang: previewLang,
      text:
        PREVIEW_SAMPLES[previewLang]?.translatedNote ??
        PREVIEW_SAMPLES["en-IN"].translatedNote,
    };
  };

  const handleTogglePreviewAudio = async (kind: PreviewPlaybackKind) => {
    const wasSame = previewPlaying === kind;
    stopPreviewPlayback();
    setPreviewError(null);
    if (wasSame) return;

    const { targetLang, text } = resolvePreviewAudioSpec(kind);
    const cacheKey = `${kind}:${targetLang}`;

    try {
      setPreviewLoading(kind);
      let objectUrl = previewBlobCacheRef.current.get(cacheKey);
      let sourceLabel = "Gemini TTS studio audio";

      if (!objectUrl) {
        const res = await fetch(
          `/api/preview-audio?kind=${kind}&lang=${encodeURIComponent(targetLang)}`
        );
        if (!res.ok) {
          playWithSpeechFallback(kind, text, targetLang);
          return;
        }
        const headerModel = res.headers.get("X-Aangan-Audio-Source");
        if (headerModel && headerModel !== "gemini-cache") {
          sourceLabel = `Gemini TTS (${headerModel})`;
        }
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        previewBlobCacheRef.current.set(cacheKey, objectUrl);
      }

      const audio = new Audio(objectUrl);
      previewAudioRef.current = audio;
      audio.ontimeupdate = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setPreviewProgress((audio.currentTime / audio.duration) * 100);
        }
      };
      audio.onended = () => {
        setPreviewPlaying(null);
        setPreviewProgress(0);
      };
      audio.onerror = () => {
        previewBlobCacheRef.current.delete(cacheKey);
        playWithSpeechFallback(kind, text, targetLang);
      };

      await audio.play();
      setPreviewLoading(null);
      setPreviewPlaying(kind);
      setPreviewEngineLabel(sourceLabel);
    } catch {
      playWithSpeechFallback(kind, text, targetLang);
    }
  };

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
            "Could not open the demo family right now. Configure GEMINI_API_KEY and Firebase or Supabase env vars."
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
  const aiReady = Boolean(health?.aiConfigured || health?.geminiConfigured);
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
      : activeDbLabel;

  return (
    <div className="flex flex-col">
      {/* Sticky Translucent Studio Top Bar */}
      <header className="sticky top-3 z-40 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E0D6]/90 bg-[#F6F4EF]/85 px-4 py-3 shadow-[0_8px_30px_rgb(20,20,19,0.04)] backdrop-blur-md">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C84B24]" />
          <span className="text-sm font-semibold tracking-tight text-[#141413]">
            Aangan
          </span>
          <span className="hidden rounded-full border border-[#E6E2DA] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#6B6862] sm:inline-block">
            11 Indian languages
          </span>
          <NetworkBadge compact />
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          {health && (
            <span className="hidden items-center gap-1.5 text-[11px] text-[#6B6862] md:inline-flex">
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
          <a
            href="#create-courtyard"
            className="hidden h-8 items-center rounded-full bg-[#141413] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#2B2B29] sm:inline-flex"
          >
            Create
          </a>
        </div>
      </header>

      {/* Optional Minimalist Voice Mic Check Drawer */}
      {showMicCheck && (
        <section className="mt-4 rounded-3xl border border-[#E6E2DA] bg-white p-6 shadow-[0_14px_35px_-15px_rgba(20,20,19,0.08)]">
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

      <div className="mt-5 space-y-14 sm:mt-6 sm:space-y-16">
      {/* Editorial Motion-First Hero + Elevated Product Studio Frame */}
      <section className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="aangan-hero-enter lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E6E2DA] bg-white px-3 py-1 shadow-2xs">
            <span className="h-1.5 w-1.5 rounded-full bg-[#1E6B43]" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862]">
              Family Voice Bridge · 11 Languages
            </span>
          </div>

          <h1 className="mt-4 text-4xl font-semibold leading-[1.06] tracking-[-0.03em] text-[#141413] sm:text-[50px]">
            Hear your family.{" "}
            <span className="text-[#C84B24]">Know when to call.</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-[#6B6862]">
            Elders speak in their comfort tongue. Each listener hears the note in theirs—and Gemini AI turns quiet updates into one thoughtful phone call today.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleLaunchDemo()}
              disabled={demoLoading}
              className="aangan-btn-sheen inline-flex h-12 items-center gap-2 rounded-xl bg-[#C84B24] px-6 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(200,75,36,0.55)] transition-all hover:-translate-y-0.5 hover:bg-[#A93B18] disabled:opacity-60"
            >
              <span>{demoLoading ? "Preparing demo family…" : "Try the demo family"}</span>
              <ArrowRightIcon className="h-4 w-4" />
            </button>
            <a
              href="#create-courtyard"
              className="inline-flex h-12 items-center rounded-xl border border-[#E6E2DA] bg-white px-5 text-sm font-medium text-[#141413] shadow-2xs transition-all hover:-translate-y-0.5 hover:border-[#141413]/30 hover:bg-[#F2EFE9]"
            >
              Create courtyard
            </a>
          </div>

          <p className="mt-3.5 text-xs text-[#9C978E]">
            No logins or downloads · Private unguessable links · Synthetic judge demo
          </p>

          <div className="mt-6 grid grid-cols-3 gap-4 border-t border-[#E6E2DA] pt-4">
            <div>
              <p className="font-mono text-lg font-semibold tracking-tight text-[#141413]">
                11 scripts
              </p>
              <p className="text-[11px] text-[#6B6862]">
                Auto code-mixed STT
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold tracking-tight text-[#141413]">
                2 buttons
              </p>
              <p className="text-[11px] text-[#6B6862]">
                High-contrast elder UI
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold tracking-tight text-[#141413]">
                &gt;90% SOS
              </p>
              <p className="text-[11px] text-[#6B6862]">
                Quiet until urgent
              </p>
            </div>
          </div>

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

        {/* Interactive Studio Product Preview Frame */}
        <div className="aangan-hero-enter aangan-hero-delay-1 relative lg:col-span-6">
          <div
            aria-hidden="true"
            className="aangan-float-slow pointer-events-none absolute -inset-4 -z-10 rounded-[2rem] bg-[radial-gradient(circle_at_25%_20%,rgba(200,75,36,0.12),transparent_55%),radial-gradient(circle_at_85%_85%,rgba(30,107,67,0.12),transparent_55%)] blur-xl"
          />
          <div className="rounded-3xl border border-[#E6E2DA] bg-white/95 p-5 shadow-[0_24px_60px_-15px_rgba(20,20,19,0.09)] backdrop-blur-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0EDE6] pb-3.5">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#C84B24]" />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9C978E]">
                    Sample Call Today
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#141413]">
                    Call Nani today
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                      recapDemoState === "resolved"
                        ? "border-[#CBE2D1] bg-[#E7F4EC] text-[#1E6B43]"
                        : "border-[#CBE2D1] bg-[#F3FAF5] text-[#1E6B43]"
                    }`}
                  >
                    {recapDemoState === "resolved" ? (
                      <>
                        <CheckIcon className="h-3 w-3" />
                        <span>Resolved · 0%</span>
                      </>
                    ) : (
                      <span>84% priority</span>
                    )}
                  </span>
                </div>
              </div>

              <select
                aria-label="Preview listener language"
                value={previewLang}
                onChange={(e) => {
                  stopPreviewPlayback();
                  setPreviewError(null);
                  setPreviewLang(e.target.value);
                }}
                className="h-8 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-2 text-xs font-medium text-[#141413] focus:border-[#C84B24] focus:outline-none"
              >
                {AANGAN_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} — {lang.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

          <div className="mt-4 space-y-3 rounded-xl border border-[#F0EDE6] bg-[#FAF9F6] p-3.5">
            <div>
              <div className="flex items-center justify-between text-[11px] text-[#6B6862]">
                <span>Spoken by Nani · Hindi (Original)</span>
                <span>18s</span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-[#141413]">
                &ldquo;{PREVIEW_ORIGINAL_TEXT}&rdquo;
              </p>
            </div>

            {previewLang !== PREVIEW_ORIGINAL_LANGUAGE && (
              <div className="border-t border-[#EAE5DC] pt-3">
                <div className="flex items-center justify-between text-[11px] text-[#1E6B43]">
                  <span className="font-medium">
                    Translated · {getLanguageDisplayName(previewLang)}
                  </span>
                </div>
                <p className="mt-1 text-sm font-medium leading-relaxed text-[#141413]">
                  &ldquo;{previewSample.translatedNote}&rdquo;
                </p>
              </div>
            )}

            {/* Real Play Original + Play Translated Audio Controls */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleTogglePreviewAudio("original")}
                disabled={previewLoading !== null && previewLoading !== "original"}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                  previewPlaying === "original"
                    ? "border-[#141413] bg-[#141413] text-white"
                    : "border-[#E6E2DA] bg-white text-[#141413] hover:bg-[#F2EFE9]"
                }`}
              >
                {previewPlaying === "original" ? (
                  <PauseIcon className="h-3 w-3" />
                ) : (
                  <PlayIcon className="h-3 w-3" />
                )}
                <span>
                  {previewLoading === "original"
                    ? "Loading…"
                    : previewPlaying === "original"
                      ? "Stop Original"
                      : "Play Original (Hindi)"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleTogglePreviewAudio("translated")}
                disabled={previewLoading !== null && previewLoading !== "translated"}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-white transition-colors disabled:opacity-60 ${
                  previewPlaying === "translated"
                    ? "bg-[#141413] hover:bg-[#2B2B29]"
                    : "bg-[#1E6B43] hover:bg-[#175434]"
                }`}
              >
                {previewPlaying === "translated" ? (
                  <PauseIcon className="h-3 w-3" />
                ) : (
                  <PlayIcon className="h-3 w-3" />
                )}
                <span>
                  {previewLoading === "translated"
                    ? "Loading…"
                    : previewPlaying === "translated"
                      ? "Stop Translated"
                      : `Play Translated (${getLanguageDisplayName(previewLang)})`}
                </span>
              </button>
            </div>

            {(previewPlaying === "original" ||
              previewPlaying === "translated") && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <WaveformBars
                    tone={
                      previewPlaying === "translated" ? "sage" : "terracotta"
                    }
                    bars={5}
                  />
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#E6E2DA]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-150 ${
                        previewPlaying === "translated"
                          ? "bg-[#1E6B43]"
                          : "bg-[#C84B24]"
                      }`}
                      style={{ width: `${Math.max(8, previewProgress)}%` }}
                    />
                  </div>
                </div>
                {previewEngineLabel && (
                  <p className="text-[10px] text-[#6B6862]">{previewEngineLabel}</p>
                )}
              </div>
            )}

            {previewError && (
              <p className="text-[11px] text-red-700">{previewError}</p>
            )}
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

          <div className="mt-4 space-y-2 border-t border-[#F0EDE6] pt-3.5 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[#1E6B43]">
                <PhoneIcon className="h-3.5 w-3.5" />
                One tap calls · Post-call recap updates threads
              </span>
              {recapDemoState === "idle" && (
                <button
                  type="button"
                  onClick={handleRunRecapDemo}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E2DA] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#141413] transition-colors hover:border-[#C84B24]"
                >
                  <MicIcon className="h-3 w-3 text-[#C84B24]" />
                  <span>Speak 10s recap</span>
                </button>
              )}
            </div>

            {recapDemoState === "recording" && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#F0D6C9] bg-[#FDF8F5] px-3 py-2 text-[#C84B24]">
                <div className="flex items-center gap-2">
                  <WaveformBars tone="terracotta" bars={5} />
                  <span className="font-medium">
                    Listening to 10s recap · Closing resolved threads…
                  </span>
                </div>
              </div>
            )}

            {recapDemoState === "resolved" && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#CBE2D1] bg-[#F3FAF5] px-3 py-2 text-[#14281D]">
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#1E6B43]">
                    Post-call recap · Priority dropped 84% → Resolved (0%)
                  </p>
                  <p className="text-[11px] text-[#3F624D]">
                    &ldquo;Spoke with Nani; couriered BP tablets and confirmed Sunday chai.&rdquo;
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRecapDemoState("idle")}
                  className="rounded-full border border-[#CBE2D1] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1E6B43] hover:bg-[#E7F4EC]"
                >
                  Reset
                </button>
              </div>
            )}
          </div>
          </div>
        </div>
      </section>

      {/* Kinetic 11-Language Interactive Script Switcher & Marquee */}
      <ScrollReveal>
        <section className="overflow-hidden rounded-3xl border border-[#E6E2DA] bg-white shadow-[0_12px_36px_-18px_rgba(20,20,19,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9C978E]">
                Interactive Script Switcher
              </span>
              <p className="mt-0.5 text-xs font-medium text-[#141413]">
                Switch Nani&rsquo;s live preview across 11 Indian scripts
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {AANGAN_LANGUAGES.map((lang) => {
                const active = previewLang === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      stopPreviewPlayback();
                      setPreviewError(null);
                      setPreviewLang(lang.code);
                    }}
                    className={`rounded-full px-3 py-1 text-xs transition-all ${
                      active
                        ? "bg-[#141413] font-medium text-white shadow-2xs"
                        : "bg-[#FAF9F6] text-[#6B6862] hover:bg-[#F2EFE9] hover:text-[#141413]"
                    }`}
                  >
                    {lang.nativeLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-hidden border-t border-[#F0EDE6] bg-[#FAF9F6] py-2.5 text-[11px] text-[#9C978E]">
            <div className="aangan-marquee-track gap-6 whitespace-nowrap">
              {[0, 1].map((dup) => (
                <div key={dup} className="flex items-center gap-6 px-3">
                  <span>हिन्दी · Hindi</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>বাংলা · Bengali</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>தமிழ் · Tamil</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>తెలుగు · Telugu</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>मराठी · Marathi</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>ગુજરાતી · Gujarati</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>ಕನ್ನಡ · Kannada</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>മലയാളം · Malayalam</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>ਪੰਜਾਬੀ · Punjabi</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>ଓଡ଼ିଆ · Odia</span>
                  <span className="text-[#C84B24]">•</span>
                  <span>Code-mixed Hinglish Ready</span>
                  <span className="text-[#1E6B43]">•</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Interactive Before -> After Prescription & Bill Scanner Showcase */}
      {(() => {
        const docSample = PREVIEW_DOCUMENTS[previewDocKind];
        const docPlaybackKind: PreviewPlaybackKind =
          previewDocKind === "prescription" ? "doc-prescription" : "doc-bill";
        const isDocRevealed = revealedDocs[previewDocKind];
        const isDocPlaying = previewPlaying === docPlaybackKind;
        const isDocLoading = previewLoading === docPlaybackKind;
        const summaryText =
          docSample.summaries[previewLang] ?? docSample.summaries["en-IN"];

        const triggerScanAndPlay = () => {
          setRevealedDocs((prev) => ({ ...prev, [previewDocKind]: true }));
          void handleTogglePreviewAudio(docPlaybackKind);
        };

        return (
          <ScrollReveal>
            <section className="rounded-3xl border border-[#E6E2DA] bg-white p-6 shadow-[0_18px_50px_-18px_rgba(20,20,19,0.06)] sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0EDE6] pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9C978E]">
                    Before → After · Elder Paper Scan
                  </p>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight text-[#141413]">
                    Tap a messy prescription or bill to hear what it actually says
                  </h2>
                </div>

              <div className="flex gap-1.5 rounded-xl bg-[#FAF9F6] p-1 border border-[#E6E2DA]">
                {(["prescription", "bill"] as PreviewDocKind[]).map((k) => {
                  const active = previewDocKind === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        stopPreviewPlayback();
                        setPreviewError(null);
                        setPreviewDocKind(k);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[#141413] text-white"
                          : "text-[#6B6862] hover:text-[#141413]"
                      }`}
                    >
                      {PREVIEW_DOCUMENTS[k].tabLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 grid items-stretch gap-5 md:grid-cols-2">
              {/* BEFORE: Tappable Slightly Blurry Paper Slip */}
              <button
                type="button"
                onClick={triggerScanAndPlay}
                className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-dashed border-[#D6D0C4] bg-[#FDFBF6] p-4 text-left transition-all hover:border-[#C84B24]"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#9C978E]">
                  <span>Before · Elder&rsquo;s Photo</span>
                  <span className="rounded border border-[#E6E2DA] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#6B6862]">
                    {docSample.stampText}
                  </span>
                </div>

                <div
                  className={`mt-3 rounded-lg border border-[#EAE4D8] bg-white p-3.5 font-mono text-[11px] leading-relaxed text-[#4E4A44] shadow-2xs transition-all duration-300 ${
                    isDocRevealed
                      ? "blur-0 opacity-100"
                      : "blur-[1.3px] opacity-85 group-hover:blur-[0.6px]"
                  }`}
                >
                  <p className="border-b border-[#F0EDE6] pb-1.5 font-bold tracking-wide text-[#2A2825]">
                    {docSample.paperHeader}
                  </p>
                  <p className="mt-1 text-[10px] text-[#7D776E]">
                    {docSample.paperSubheader}
                  </p>
                  <div className="mt-2 space-y-1 text-[11px]">
                    {docSample.rawMessyLines.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs font-semibold text-[#C84B24]">
                  <span className="inline-flex items-center gap-1.5">
                    <CameraIcon className="h-3.5 w-3.5" />
                    {isDocRevealed
                      ? "Tap to replay summary"
                      : "Tap photo to scan & read aloud →"}
                  </span>
                </div>
              </button>

              {/* AFTER: Plain-Language Summary + Spoken Readback */}
              <div className="flex flex-col justify-between rounded-xl border border-[#EAE5DC] bg-[#FAF9F6] p-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1E6B43]">
                      After · {getLanguageDisplayName(previewLang)} Summary
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {docSample.chips.map((chip) => (
                        <span
                          key={chip}
                          className="rounded-full border border-[#E6E2DA] bg-white px-2 py-0.5 text-[10px] font-medium text-[#6B6862]"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>

                  {isDocRevealed ? (
                    <p className="mt-3 text-sm font-medium leading-relaxed text-[#141413]">
                      {summaryText}
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      <p className="text-sm leading-relaxed text-[#6B6862]">
                        Tap the blurry {previewDocKind} photo on the left—or press{" "}
                        <strong className="font-semibold text-[#141413]">
                          Scan &amp; Read Aloud
                        </strong>{" "}
                        below—to extract exact dates &amp; amounts and hear it spoken in{" "}
                        {getLanguageDisplayName(previewLang)}.
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-2.5 border-t border-[#E6E2DA] pt-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={triggerScanAndPlay}
                      disabled={isDocLoading}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-white transition-colors disabled:opacity-60 ${
                        isDocPlaying
                          ? "bg-[#141413] hover:bg-[#2B2B29]"
                          : "bg-[#1E6B43] hover:bg-[#175434]"
                      }`}
                    >
                      {isDocPlaying ? (
                        <PauseIcon className="h-3.5 w-3.5" />
                      ) : (
                        <PlayIcon className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isDocLoading
                          ? "Preparing audio…"
                          : isDocPlaying
                            ? "Stop audio"
                            : isDocRevealed
                              ? `Read Aloud (${getLanguageDisplayName(previewLang)})`
                              : "Scan & Read Aloud"}
                      </span>
                    </button>

                    {!isDocRevealed && (
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedDocs((prev) => ({
                            ...prev,
                            [previewDocKind]: true,
                          }))
                        }
                        className="h-9 rounded-full border border-[#E6E2DA] bg-white px-3.5 text-xs font-medium text-[#141413] hover:bg-[#F2EFE9]"
                      >
                        Show summary only
                      </button>
                    )}
                  </div>

                  {isDocPlaying && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5">
                        <WaveformBars tone="sage" bars={5} />
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#E6E2DA]">
                          <div
                            className="h-full rounded-full bg-[#1E6B43] transition-[width] duration-150"
                            style={{ width: `${Math.max(8, previewProgress)}%` }}
                          />
                        </div>
                      </div>
                      {previewEngineLabel && (
                        <p className="text-[10px] text-[#6B6862]">
                          {previewEngineLabel}
                        </p>
                      )}
                    </div>
                  )}

                  <p className="text-[11px] text-[#6B6862]">{docSample.threadHint}</p>
                </div>
              </div>
            </div>
            </section>
          </ScrollReveal>
        );
      })()}

      {/* Asymmetric MotionSites-Style 4-Card Bento Workflow Architecture */}
      <ScrollReveal>
        <section className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C84B24]">
                Product Architecture
              </p>
              <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#141413] sm:text-3xl">
                Designed for calm elders and busy children
              </h2>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-[#6B6862]">
              Every screen is stripped down to human warmth: two big elder buttons at one end, ranked family context at the other.
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Dark Studio Elder Spotlight Card */}
            <div className="aangan-card-hover relative overflow-hidden rounded-3xl border border-[#272624] bg-[#141413] p-6 text-[#FAF9F6] lg:col-span-5">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#C84B24]/25 blur-3xl"
              />
              <p className="font-mono text-[11px] text-[#F08A65]">01 · Speak</p>
              <h3 className="mt-2 text-lg font-semibold tracking-tight text-white">
                Effortless voice for elders
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#B6B1A8]">
                Two giant high-contrast buttons—plus bill &amp; prescription photos—with spoken guidance and zero menus.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex flex-col items-center justify-center gap-1 rounded-xl bg-[#C84B24] px-3 py-3 text-center">
                  <MicIcon className="h-4 w-4 text-white" />
                  <span className="text-[11px] font-bold text-white">
                    बोलने के लिए दबाएँ
                  </span>
                </div>
                <div className="flex flex-col items-center justify-center gap-1 rounded-xl bg-[#1E6B43] px-3 py-3 text-center">
                  <VolumeIcon className="h-4 w-4 text-white" />
                  <span className="text-[11px] font-bold text-white">
                    सुनें
                  </span>
                </div>
              </div>
            </div>

            {/* Translation & Low-Bandwidth Bento Card */}
            <div className="aangan-card-hover rounded-3xl border border-[#E6E2DA] bg-white p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[11px] text-[#C84B24]">02 · Translate</p>
                <span className="rounded-full border border-[#CBE2D1] bg-[#F3FAF5] px-2.5 py-0.5 text-[10px] font-semibold text-[#1E6B43]">
                  ~18 KB compressed voice
                </span>
              </div>
              <h3 className="mt-2 text-lg font-semibold tracking-tight text-[#141413]">
                Every listener&rsquo;s own tongue
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6B6862]">
                Multimodal speech-to-text handles code-mixed Hinglish and regional nuance across 11 Indian languages, caching spoken audio per listener.
              </p>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[#F0EDE6] bg-[#FAF9F6] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9C978E]">
                    Input
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#141413]">
                    Code-mixed Hindi + local words
                  </p>
                </div>
                <div className="rounded-xl border border-[#F0EDE6] bg-[#FAF9F6] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9C978E]">
                    Meaning
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#141413]">
                    Grounded dates &amp; context
                  </p>
                </div>
                <div className="rounded-xl border border-[#CBE2D1] bg-[#F3FAF5] p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#1E6B43]">
                    Output
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#141413]">
                    Natural audio in listener language
                  </p>
                </div>
              </div>
            </div>

            {/* Priority Signal Ranking Bento Card */}
            <div className="aangan-card-hover rounded-3xl border border-[#E6E2DA] bg-white p-6 lg:col-span-7">
              <p className="font-mono text-[11px] text-[#C84B24]">03 · Call Queue</p>
              <h3 className="mt-2 text-lg font-semibold tracking-tight text-[#141413]">
                One clear priority call—grounded in exact quotes
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6B6862]">
                Extracts health, events, worries, and requests cleanly so you always know who needs a real phone call first today.
              </p>

              <div className="mt-4 space-y-2.5">
                {[
                  { label: "Nani · BP tablets & dizziness", pct: 84, bar: "bg-[#C84B24]" },
                  { label: "Dada · Electricity bill due Friday", pct: 52, bar: "bg-[#1E6B43]" },
                  { label: "Bua · Sweet mango harvest news", pct: 18, bar: "bg-[#9C978E]" },
                ].map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#141413]">{row.label}</span>
                      <span className="font-mono text-[#6B6862]">{row.pct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F0EDE6]">
                      <div
                        className={`h-full rounded-full ${row.bar}`}
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Post-Call Loop Card */}
            <div className="aangan-card-hover flex flex-col justify-between rounded-3xl border border-[#F0D6C9] bg-[#FDF8F5] p-6 lg:col-span-5">
              <div>
                <p className="font-mono text-[11px] text-[#C84B24]">04 · Close Loop</p>
                <h3 className="mt-2 text-lg font-semibold tracking-tight text-[#141413]">
                  10s post-call recap updates everyone
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#6B6862]">
                  After hanging up, speak a quick recap. Resolved topics automatically drop from priority so siblings stay aligned.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#141413]">
                <span className="rounded-full border border-[#F0D6C9] bg-white px-2.5 py-1">
                  Speak recap
                </span>
                <span className="text-[#C84B24]">→</span>
                <span className="rounded-full border border-[#CBE2D1] bg-[#F3FAF5] px-2.5 py-1 text-[#1E6B43]">
                  84% → Resolved
                </span>
              </div>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Dark Editorial Showcase Band — Trust, Privacy & >90% SOS Escalation */}
      <ScrollReveal>
        <section className="relative overflow-hidden rounded-3xl border border-[#272624] bg-[#141413] p-6 text-[#FAF9F6] shadow-[0_24px_70px_-20px_rgba(20,20,19,0.35)] sm:p-9">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-[#1E6B43]/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -right-20 h-64 w-64 rounded-full bg-[#C84B24]/20 blur-3xl"
          />

          <div className="relative grid gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7FD1A0]">
                <ShieldIcon className="h-3.5 w-3.5" />
                <span>Trust &amp; Family Safety</span>
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-white">
                Built for real parents—private by design, loud when urgent
              </h2>
              <p className="text-xs leading-relaxed text-[#B6B1A8]">
                Families only adopt tools they trust. Every note stays inside private unguessable links with zero noisy group-chat spam unless priority crosses 90%.
              </p>

              <ul className="space-y-2.5 pt-2 text-xs text-[#DFDCD5]">
                <li className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                  <strong className="font-semibold text-white">Private token links only:</strong>{" "}
                  Tokens are SHA-256 hashed server-side; Firestore and Storage deny all direct browser reads or writes.
                </li>
                <li className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                  <strong className="font-semibold text-white">Medical &amp; scam caution:</strong>{" "}
                  Paper scans quote only what is printed and always remind elders to confirm with a doctor or family.
                </li>
                <li className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                  <strong className="font-semibold text-white">One-click erase:</strong>{" "}
                  Delete any individual voice note or permanently wipe the entire courtyard and cached audio anytime.
                </li>
              </ul>
            </div>

            {/* Frosted Obsidian Priority Escalation Console */}
            <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-5 backdrop-blur-xs sm:p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9C978E]">
                    Interactive Escalation Preview
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-white">
                    See what happens when a note crosses 90% priority
                  </p>
                </div>

                <div className="flex gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
                  <button
                    type="button"
                    onClick={() => setSimEscalation("routine")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      simEscalation === "routine"
                        ? "bg-white text-[#141413]"
                        : "text-[#B6B1A8] hover:text-white"
                    }`}
                  >
                    Routine (32%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimEscalation("urgent")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      simEscalation === "urgent"
                        ? "bg-[#C84B24] text-white"
                        : "text-[#B6B1A8] hover:text-white"
                    }`}
                  >
                    Urgent SOS (94%)
                  </button>
                </div>
              </div>

              {simEscalation === "routine" ? (
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border border-white/10 bg-black/25 p-4">
                    <div className="flex items-center justify-between text-[11px] text-[#B6B1A8]">
                      <span>
                        Nani · Voice Note (Hindi → {getLanguageDisplayName(previewLang)})
                      </span>
                      <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[11px] text-[#DFDCD5]">
                        32% priority
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-white">
                      &ldquo;Had lunch early today and watered the balcony jasmine plants.&rdquo;
                    </p>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div className="h-full w-[32%] rounded-full bg-[#7FD1A0] transition-all duration-500" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#7FD1A0]/25 bg-[#1E6B43]/20 px-4 py-3 text-xs text-[#DFDCD5]">
                    <span>Saved calmly to Courtyard · Warm check-in for weekend call</span>
                    <span className="font-semibold text-[#7FD1A0]">No urgent push</span>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border border-red-400/35 bg-red-950/35 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-white">
                        Nani · Health Note Detected
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-red-400/40 bg-red-500/20 px-2.5 py-0.5 font-semibold text-red-200">
                        <BellAlertIcon className="h-3 w-3" />
                        Urgent Alert · 94%
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium text-white">
                      &ldquo;Feeling dizzy since morning and my BP tablets finished yesterday.&rdquo;
                    </p>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div className="h-full w-[94%] rounded-full bg-[#F87171] transition-all duration-500" />
                    </div>
                  </div>

                  {/* WhatsApp Fallback Alert Mockup */}
                  <div className="rounded-xl border border-[#7FD1A0]/30 bg-[#1E6B43]/20 p-4">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[#7FD1A0]">
                      <span>WhatsApp Coordinator Fallback Alert Preview</span>
                      <span>&gt;90% Escalation Rule</span>
                    </div>
                    <div className="mt-2 rounded-lg border border-white/10 bg-[#FAF9F6] p-3 text-xs leading-relaxed text-[#141413]">
                      <p className="font-semibold text-[#B91C1C]">
                        Aangan Urgent Alert (94%) — Call Nani now
                      </p>
                      <p className="mt-1 text-[#262523]">
                        Nani reported dizziness since morning and ran out of BP tablets yesterday. Open Courtyard or tap to dial +91 ••••••0001.
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#6B6862]">
                        <span className="rounded bg-white px-2 py-0.5 font-medium text-[#141413]">
                          Pinned #1 on Call Today
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 font-medium text-[#1E6B43]">
                          1-tap WhatsApp sibling share ready
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Created Courtyard Links */}
      {createdResult && (
        <section className="rounded-2xl border border-[#CBE2D1] bg-[#F3FAF5] p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#14281D]">
                {createdResult.courtyard.name} is ready
              </h2>
              <p className="mt-1 text-xs text-[#3F624D]">
                Bookmark Coordinator Home and share each member&rsquo;s private link via WhatsApp or copy.
              </p>
            </div>
            {createdResult.members.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const elder =
                    createdResult.members.find((m) => m.role === "elder") ??
                    createdResult.members[0];
                  setElderPreviewHint(null);
                  setElderPreviewMember(elder);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#141413] bg-[#141413] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#2B2B29]"
              >
                <VolumeIcon className="h-3.5 w-3.5" />
                <span>Preview Elder View</span>
              </button>
            )}
          </div>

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
                    {m.role === "elder" && (
                      <button
                        type="button"
                        onClick={() => {
                          setElderPreviewHint(null);
                          setElderPreviewMember(m);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#F0D6C9] bg-[#FDF8F5] px-2.5 py-1 text-xs font-medium text-[#C84B24] hover:bg-[#FAEEE7]"
                      >
                        Preview
                      </button>
                    )}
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

      {/* Elevated Studio Create Courtyard Form */}
      <ScrollReveal>
        <section
          id="create-courtyard"
          className="rounded-3xl border border-[#E6E2DA] bg-white p-6 shadow-[0_14px_45px_-18px_rgba(20,20,19,0.06)] sm:p-8"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#F0EDE6] pb-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C84B24]">
                Start Your Courtyard
              </p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#141413]">
                Create your family courtyard
              </h2>
              <p className="mt-1 text-xs text-[#6B6862]">
                Add the family members you keep up with—each person receives one private link in their own language.
              </p>
            </div>
            <span className="rounded-full border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-1 text-xs font-medium text-[#6B6862]">
              No login · Instant links
            </span>
          </div>

          <form onSubmit={(e) => void handleCreateCourtyard(e)} className="mt-6 space-y-6">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
                Step 01 · Courtyard name
                <input
                  type="text"
                  value={courtyardName}
                  onChange={(e) => setCourtyardName(e.target.value)}
                  placeholder="e.g. Joshi Family"
                  required
                  className="mt-2 h-11 w-full rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3.5 text-sm font-normal normal-case tracking-normal text-[#141413] placeholder:text-[#9C978E] focus:border-[#C84B24] focus:bg-white focus:outline-none"
                />
              </label>
            </div>

            <div className="space-y-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
                Step 02 · Members &amp; Comfort Languages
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
                className="aangan-btn-sheen h-11 rounded-xl bg-[#141413] px-6 text-xs font-semibold text-white transition-all hover:-translate-y-0.5 hover:bg-[#2B2B29] disabled:opacity-60"
              >
                {creating ? "Creating…" : "Create private links"}
              </button>
            </div>
          </form>
        </section>
      </ScrollReveal>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E6E2DA] pt-6 text-xs text-[#9C978E]">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-[#C84B24]" />
          <span className="font-semibold text-[#141413]">Aangan</span>
          <span>·</span>
          <span>11 Indian languages · Gemini AI · Firebase &amp; Supabase</span>
        </div>
        <span>Server-side keys only · One-click courtyard deletion</span>
      </footer>

      {/* One-Tap Elder Two-Button Preview Modal */}
      {elderPreviewMember && (() => {
        const previewUi = getUiStrings(
          elderPreviewMember.language_code ?? "hi-IN"
        );
        const livePath =
          elderPreviewMember.role === "elder"
            ? `/e/${elderPreviewMember.access_token}`
            : elderPreviewMember.role === "coordinator"
              ? `/c/${elderPreviewMember.access_token}`
              : `/m/${elderPreviewMember.access_token}`;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Elder View Preview"
            onClick={() => {
              setElderPreviewMember(null);
              setElderPreviewHint(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/45 p-4 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl border border-[#E6E2DA] bg-[#FAF9F6] p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#E6E2DA] pb-3">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C84B24]">
                    Elder view preview
                  </p>
                  <p className="text-xs font-medium text-[#141413]">
                    {elderPreviewMember.name} ·{" "}
                    {getLanguageDisplayName(
                      elderPreviewMember.language_code ?? "hi-IN"
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setElderPreviewMember(null);
                    setElderPreviewHint(null);
                  }}
                  aria-label="Close Elder preview"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E6E2DA] bg-white text-sm font-medium text-[#6B6862] hover:text-[#141413]"
                >
                  ×
                </button>
              </div>

              <div className="mt-4 space-y-3 rounded-2xl border border-[#E6E2DA] bg-white p-4">
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold tracking-tight text-[#141413]">
                    {previewUi.appName}
                  </span>
                  <span className="rounded-full border border-[#E6E2DA] bg-[#FAF9F6] px-2 py-0.5 text-[10px] font-medium text-[#6B6862]">
                    {elderPreviewMember.relation}
                  </span>
                </div>
                <p className="text-xs font-medium text-[#6B6862]">
                  {previewUi.elderSubtitle}
                </p>

                <button
                  type="button"
                  onClick={() =>
                    setElderPreviewHint(
                      "Orange button starts one-tap 30s voice recording with live waveform."
                    )
                  }
                  className="flex min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#C84B24] px-4 py-4 text-center text-white shadow-sm transition-colors hover:bg-[#B2411D]"
                >
                  <MicIcon className="h-6 w-6" />
                  <span className="text-base font-bold leading-snug">
                    {previewUi.recordButton}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setElderPreviewHint(
                      "Green button plays family notes aloud in the elder's chosen language."
                    )
                  }
                  className="flex min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#1E6B43] px-4 py-4 text-center text-white shadow-sm transition-colors hover:bg-[#175535]"
                >
                  <VolumeIcon className="h-6 w-6" />
                  <span className="text-base font-bold leading-snug">
                    {previewUi.playLatestButton}
                  </span>
                </button>

                <div className="rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-2 text-center text-xs font-semibold text-[#141413]">
                  {previewUi.readPaperButton}
                </div>

                {elderPreviewHint && (
                  <p className="rounded-lg border border-[#CBE2D1] bg-[#F3FAF5] px-3 py-2 text-[11px] font-medium text-[#1E6B43]">
                    {elderPreviewHint}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setElderPreviewMember(null);
                    setElderPreviewHint(null);
                  }}
                  className="h-9 rounded-xl border border-[#E6E2DA] bg-white px-3.5 text-xs font-semibold text-[#141413] hover:bg-[#F2EFE9]"
                >
                  Close preview
                </button>
                {elderPreviewMember.access_token && (
                  <Link
                    href={livePath}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#C84B24] px-4 text-xs font-semibold text-white hover:bg-[#B2411D]"
                  >
                    <span>Open live Elder screen</span>
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          </div>
        );
      })()}
      </div>
    </div>
  );
}
