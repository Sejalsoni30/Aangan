"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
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

export function LandingWorkspace() {
  const router = useRouter();
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [showMicCheck, setShowMicCheck] = useState(false);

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
            "Could not open the demo family right now. Check Supabase & Sarvam env vars."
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

  return (
    <div className="space-y-14">
      {/* Minimalist Top Bar */}
      <header className="flex items-center justify-between border-b border-[#E6E2DA] pb-5">
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C84B24]" />
          <span className="text-sm font-semibold tracking-tight text-[#141413]">
            Aangan
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowMicCheck((v) => !v)}
          className="text-xs font-medium text-[#6B6862] transition-colors hover:text-[#141413]"
        >
          {showMicCheck ? "Close voice test" : "Saaras v4 mic test"}
        </button>
      </header>

      {/* Optional Minimalist Saaras Mic Check Drawer */}
      {showMicCheck && (
        <section className="rounded-2xl border border-[#E6E2DA] bg-white p-5">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
            Direct Saaras v4 Test
          </p>
          <SaarasTestBench />
        </section>
      )}

      {/* Calm Editorial Hero */}
      <section className="max-w-xl">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6862]">
          Family Voice Bridge
        </p>
        <h1 className="mt-3 text-4xl font-semibold leading-[1.12] tracking-tight text-[#141413] sm:text-5xl">
          Hear your family. Know when to call.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-[#6B6862]">
          Short voice notes across 11 Indian languages, spoken in each listener&rsquo;s own tongue—turning quiet updates into one clear call today.
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleLaunchDemo()}
            disabled={demoLoading}
            className="h-12 rounded-xl bg-[#C84B24] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#A93B18] disabled:opacity-60"
          >
            {demoLoading ? "Preparing demo family…" : "Try the demo family"}
          </button>
          <a
            href="#create-courtyard"
            className="inline-flex h-12 items-center rounded-xl border border-[#E6E2DA] bg-white px-5 text-sm font-medium text-[#141413] transition-colors hover:bg-[#F2EFE9]"
          >
            Create courtyard
          </a>
        </div>

        {demoError && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
          >
            {demoError}
          </p>
        )}
      </section>

      {/* Created Courtyard Links */}
      {createdResult && (
        <section className="rounded-2xl border border-[#CBE2D1] bg-[#F3FAF5] p-6">
          <h2 className="text-base font-semibold text-[#14281D]">
            {createdResult.courtyard.name} is ready
          </h2>
          <p className="mt-1 text-xs text-[#3F624D]">
            Private unguessable links—no passwords or downloads required.
          </p>

          <div className="mt-4 divide-y divide-[#CBE2D1] rounded-xl border border-[#CBE2D1] bg-white px-4">
            <div className="flex items-center justify-between gap-2 py-3">
              <span className="text-xs font-semibold text-[#141413]">
                Coordinator Home
              </span>
              <Link
                href={`/c/${createdResult.courtyard.coordinator_token}`}
                className="text-xs font-semibold text-[#1E6B43] hover:underline"
              >
                Open Home →
              </Link>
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
                  className="flex items-center justify-between gap-2 py-3"
                >
                  <span className="text-xs text-[#141413]">
                    {m.name} ({m.relation})
                  </span>
                  <Link
                    href={path}
                    className="text-xs font-semibold text-[#C84B24] hover:underline"
                  >
                    Open {m.role === "elder" ? "Elder screen" : "Member link"} →
                  </Link>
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
          <h2 className="text-xl font-semibold tracking-tight text-[#141413]">
            Create your family courtyard
          </h2>
          <span className="text-xs text-[#6B6862]">
            No login · Private links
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

      <footer className="border-t border-[#E6E2DA] pt-6 text-xs text-[#9C978E]">
        11 Indian languages · Saaras v4 · Mayura · Bulbul v4 · Sarvam 105B · Sarvam Prism · Document AI · Dictate
      </footer>
    </div>
  );
}
