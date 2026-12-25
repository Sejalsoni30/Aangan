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

  const [courtyardName, setCourtyardName] = useState("");
  const [members, setMembers] = useState<DraftMember[]>([
    {
      name: "",
      relation: "Self (Coordinator)",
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
    <div className="space-y-8">
      {/* Hero + Demo Mode CTA */}
      <section className="rounded-3xl border border-[#C9532D]/30 bg-gradient-to-br from-white via-[#FFFDF9] to-[#FDF2E9] p-6 shadow-sm sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#E7DFD1] bg-white px-3.5 py-1 text-xs font-semibold tracking-wide text-[#A63F1E] uppercase">
          <span className="h-2 w-2 rounded-full bg-[#C9532D]" />
          Aangan · Sarvam Voice Bridge
        </div>

        <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#1C1917] sm:text-4xl">
          Voice notes in every Indian language. Calls that actually happen.
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#57534E]">
          Elders speak naturally in their own language. Aangan transcribes with{" "}
          <strong>Saaras v4</strong>, translates and speaks in each listener&rsquo;s language via{" "}
          <strong>Mayura / Sarvam-Translate</strong> and{" "}
          <strong>Bulbul v4 Flash</strong>, extracts grounded life threads with{" "}
          <strong>Sarvam 105B</strong>, and ranks who to call today with{" "}
          <strong>Sarvam Prism</strong>.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleLaunchDemo()}
            disabled={demoLoading}
            className="min-h-14 rounded-2xl bg-[#C9532D] px-6 text-base font-bold text-white shadow-md transition-colors hover:bg-[#A63F1E] disabled:opacity-60"
          >
            {demoLoading ? "Preparing your demo family…" : "Try the demo family →"}
          </button>
          <a
            href="#create-courtyard"
            className="inline-flex min-h-14 items-center rounded-2xl border border-[#D6CEC0] bg-white px-5 text-sm font-semibold text-[#1C1917] hover:bg-[#FAF6EE]"
          >
            Create your own courtyard
          </a>
        </div>

        {demoError && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">
            {demoError}
          </p>
        )}
      </section>

      {/* Created Courtyard Success Panel */}
      {createdResult && (
        <section className="rounded-3xl border border-[#CBE2D1] bg-[#F3FAF5] p-6 shadow-sm">
          <h2 className="text-xl font-bold text-[#14281D]">
            {createdResult.courtyard.name} is ready
          </h2>
          <p className="mt-1 text-sm text-[#3F624D]">
            Every person gets a private link with an unguessable token—no login needed.
          </p>

          <div className="mt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3.5 ring-1 ring-[#CBE2D1]">
              <span className="text-sm font-bold text-[#1C1917]">
                Coordinator Home (Call Nani today)
              </span>
              <Link
                href={`/c/${createdResult.courtyard.coordinator_token}`}
                className="rounded-lg bg-[#1D6F42] px-4 py-2 text-xs font-bold text-white"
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
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3.5 ring-1 ring-[#E7DFD1]"
                >
                  <span className="text-sm font-medium text-[#1C1917]">
                    {m.name} ({m.relation})
                  </span>
                  <Link
                    href={path}
                    className="rounded-lg border border-[#C9532D] px-3 py-1.5 text-xs font-bold text-[#C9532D]"
                  >
                    Open {m.role === "elder" ? "Elder screen" : "Member link"}
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Create Family Courtyard Form */}
      <section
        id="create-courtyard"
        className="rounded-3xl border border-[#E7DFD1] bg-white p-6 shadow-sm sm:p-8"
      >
        <h2 className="text-2xl font-bold text-[#1C1917]">
          Create a family courtyard
        </h2>
        <p className="mt-1 text-sm text-[#57534E]">
          Add each family member and the language they prefer to speak and listen in.
        </p>

        <form onSubmit={(e) => void handleCreateCourtyard(e)} className="mt-5 space-y-5">
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-[#44403C]">
            Courtyard name
            <input
              type="text"
              value={courtyardName}
              onChange={(e) => setCourtyardName(e.target.value)}
              placeholder="e.g. Joshi Family Courtyard"
              required
              className="min-h-12 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-4 text-base text-[#1C1917]"
            />
          </label>

          <div className="space-y-3">
            {members.map((m, idx) => (
              <div
                key={idx}
                className="grid gap-3 rounded-2xl border border-[#E7DFD1] bg-[#FAF6EE] p-4 sm:grid-cols-3"
              >
                <input
                  type="text"
                  value={m.name}
                  onChange={(e) => updateMember(idx, { name: e.target.value })}
                  placeholder={idx === 0 ? "Your name" : "Member name (e.g. Nani)"}
                  required
                  className="min-h-11 rounded-xl border border-[#D6CEC0] bg-white px-3 text-sm"
                />
                <input
                  type="text"
                  value={m.relation}
                  onChange={(e) => updateMember(idx, { relation: e.target.value })}
                  placeholder="Relation (e.g. Grandmother)"
                  required
                  className="min-h-11 rounded-xl border border-[#D6CEC0] bg-white px-3 text-sm"
                />
                <select
                  value={m.language_code}
                  onChange={(e) =>
                    updateMember(idx, { language_code: e.target.value })
                  }
                  className="min-h-11 rounded-xl border border-[#D6CEC0] bg-white px-3 text-sm"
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
                  className="min-h-11 rounded-xl border border-[#D6CEC0] bg-white px-3 text-sm"
                >
                  <option value="coordinator">Coordinator (Home screen)</option>
                  <option value="elder">Elder (2-button large screen)</option>
                  <option value="member">Family Member</option>
                </select>
                <select
                  value={m.speaker_gender}
                  onChange={(e) =>
                    updateMember(idx, {
                      speaker_gender: e.target.value as SpeakerGender,
                    })
                  }
                  className="min-h-11 rounded-xl border border-[#D6CEC0] bg-white px-3 text-sm"
                >
                  <option value="Female">Female voice</option>
                  <option value="Male">Male voice</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={m.phone}
                    onChange={(e) => updateMember(idx, { phone: e.target.value })}
                    placeholder="Phone (optional)"
                    className="min-h-11 flex-1 rounded-xl border border-[#D6CEC0] bg-white px-3 text-sm"
                  />
                  {members.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeDraftMember(idx)}
                      className="rounded-xl px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {createError && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              {createError}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={addDraftMember}
              className="min-h-12 rounded-xl border border-[#D6CEC0] px-4 text-sm font-semibold text-[#1C1917] hover:bg-[#FAF6EE]"
            >
              + Add another family member
            </button>
            <button
              type="submit"
              disabled={creating}
              className="min-h-12 flex-1 rounded-xl bg-[#1C1917] px-6 text-sm font-bold text-white hover:bg-[#292524] disabled:opacity-60"
            >
              {creating ? "Creating courtyard…" : "Create private courtyard links"}
            </button>
          </div>
        </form>
      </section>

      {/* Collapsible Standalone Saaras v4 Bench */}
      <details className="rounded-3xl border border-[#E7DFD1] bg-white p-5">
        <summary className="cursor-pointer text-sm font-bold text-[#44403C]">
          Quick standalone voice check (Saaras v4 STT test bench)
        </summary>
        <div className="mt-4">
          <SaarasTestBench />
        </div>
      </details>
    </div>
  );
}
