"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CallTodayCard } from "@/components/CallTodayCard";
import { DocumentScanner } from "@/components/DocumentScanner";
import { NoteCard } from "@/components/NoteCard";
import { RecapDictateModal } from "@/components/RecapDictateModal";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { getUiStrings } from "@/lib/i18n/strings";
import { AANGAN_LANGUAGES, getLanguageDisplayName } from "@/lib/languages";
import type { CallPriorityCard, CourtyardSnapshot, MemberRole, SpeakerGender } from "@/lib/types";

interface CourtyardClientProps {
  token: string;
  mode: "coordinator" | "member";
}

export function CourtyardClient({ token, mode }: CourtyardClientProps) {
  const [snapshot, setSnapshot] = useState<CourtyardSnapshot | null>(null);
  const [langOverride, setLangOverride] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recapTarget, setRecapTarget] = useState<CallPriorityCard | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingCourtyard, setDeletingCourtyard] = useState(false);
  const [deleted, setDeleted] = useState(false);

  // Add member form state (coordinator only)
  const [newName, setNewName] = useState("");
  const [newRelation, setNewRelation] = useState("");
  const [newLang, setNewLang] = useState("hi-IN");
  const [newGender, setNewGender] = useState<SpeakerGender>("Female");
  const [newRole, setNewRole] = useState<MemberRole>("member");
  const [newPhone, setNewPhone] = useState("");
  const [addingMember, setAddingMember] = useState(false);

  const loadSnapshot = useCallback(
    async (explicitLang?: string | null) => {
      try {
        const lang = explicitLang ?? langOverride;
        const query = lang ? `?lang=${encodeURIComponent(lang)}` : "";
        const res = await fetch(
          `/api/courtyards/${encodeURIComponent(token)}${query}`
        );
        const data = (await res.json()) as CourtyardSnapshot & { error?: string };
        if (!res.ok) {
          setError(data.error ?? "Could not load this courtyard.");
          return;
        }
        setSnapshot(data);
        setError(null);
      } catch {
        setError("Network error loading courtyard. Please retry.");
      } finally {
        setLoading(false);
      }
    },
    [langOverride, token]
  );

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/courtyards/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as CourtyardSnapshot & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error ?? "Could not load this courtyard.");
        } else {
          setSnapshot(data);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Network error loading courtyard. Please retry.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleLanguageChange = async (nextLang: string) => {
    setLangOverride(nextLang);
    await loadSnapshot(nextLang);
  };

  const copyLink = async (id: string, path: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newRelation.trim()) return;
    setAddingMember(true);
    try {
      const res = await fetch(`/api/courtyards/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          relation: newRelation.trim(),
          language_code: newLang,
          speaker_gender: newGender,
          role: newRole,
          phone: newPhone.trim() || undefined,
        }),
      });
      if (res.ok) {
        setNewName("");
        setNewRelation("");
        setNewPhone("");
        await loadSnapshot();
      }
    } finally {
      setAddingMember(false);
    }
  };

  const handleDeleteCourtyard = async () => {
    if (!window.confirm("Delete this entire courtyard and all recordings permanently?")) {
      return;
    }
    setDeletingCourtyard(true);
    try {
      const res = await fetch(`/api/courtyards/${encodeURIComponent(token)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeleted(true);
      }
    } finally {
      setDeletingCourtyard(false);
    }
  };

  const handleToggleThread = async (threadId: string, nextStatus: "open" | "done") => {
    await fetch(`/api/threads/${threadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, status: nextStatus }),
    });
    await loadSnapshot();
  };

  if (deleted) {
    return (
      <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-4 text-center">
        <h1 className="text-2xl font-bold text-[#1C1917]">Courtyard deleted</h1>
        <p className="mt-2 text-sm text-[#57534E]">
          All voice notes, translated audio, and threads were removed.
        </p>
        <Link
          href="/"
          className="mt-6 rounded-xl bg-[#C9532D] px-5 py-3 text-sm font-bold text-white"
        >
          Back to Aangan home
        </Link>
      </main>
    );
  }

  if (loading && !snapshot) {
    return (
      <main className="mx-auto flex max-w-3xl flex-1 items-center justify-center px-4">
        <p className="text-base font-medium text-[#57534E]">Opening courtyard…</p>
      </main>
    );
  }

  if (error && !snapshot) {
    return (
      <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-4 text-center">
        <h1 className="text-2xl font-bold text-[#1C1917]">Unable to open link</h1>
        <p className="mt-2 text-sm text-red-700">{error}</p>
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            className="rounded-xl bg-[#C9532D] px-4 py-2.5 text-sm font-bold text-white"
          >
            Retry
          </button>
          <Link
            href="/"
            className="rounded-xl border border-[#D6CEC0] px-4 py-2.5 text-sm font-semibold"
          >
            Home
          </Link>
        </div>
      </main>
    );
  }

  if (!snapshot) return null;

  const activeLang = langOverride ?? snapshot.viewer.language_code;
  const ui = getUiStrings(activeLang);
  const openThreads = snapshot.threads.filter((t) => t.status === "open");
  const doneThreads = snapshot.threads.filter((t) => t.status === "done");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
      {/* Header */}
      <header className="rounded-3xl border border-[#E7DFD1] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/"
                className="text-xs font-bold uppercase tracking-wider text-[#C9532D]"
              >
                ← {ui.appName}
              </Link>
              {snapshot.courtyard.is_demo && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  Demo Family (Isolated Copy)
                </span>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold text-[#1C1917] sm:text-3xl">
              {snapshot.courtyard.name}
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Signed in via private link as{" "}
              <strong className="text-[#1C1917]">{snapshot.viewer.name}</strong> (
              {snapshot.viewer.relation})
            </p>
          </div>

          <label className="flex flex-col gap-1 text-xs font-semibold text-[#57534E]">
            Listen &amp; read in
            <select
              value={activeLang}
              onChange={(e) => void handleLanguageChange(e.target.value)}
              className="min-h-10 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3 text-sm font-medium text-[#1C1917]"
            >
              {AANGAN_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} — {l.nativeLabel}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Demo role quick-switcher so judges can test Coordinator / Elder / Member in 1 tap */}
        {snapshot.courtyard.is_demo && mode === "coordinator" && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#F0EAE0] pt-4">
            <span className="self-center text-xs font-semibold text-[#78716C]">
              Demo perspectives:
            </span>
            {snapshot.members.map((m) =>
              m.access_token ? (
                <Link
                  key={m.id}
                  href={m.role === "elder" ? `/e/${m.access_token}` : `/m/${m.access_token}`}
                  className="rounded-full border border-[#D6CEC0] bg-[#FAF6EE] px-3 py-1 text-xs font-semibold text-[#292524] hover:border-[#C9532D]"
                >
                  {m.name} ({m.role === "elder" ? "Elder Screen" : getLanguageDisplayName(m.language_code)})
                </Link>
              ) : null
            )}
          </div>
        )}
      </header>

      {/* Call Today Queue (Core Loop #8 + Prism urgency ranking) */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#1C1917]">{ui.callTodayHeading}</h2>
        {snapshot.callQueue.length === 0 ? (
          <div className="rounded-2xl border border-[#CBE2D1] bg-[#F3FAF5] p-5 text-sm font-medium text-[#14281D]">
            {ui.allCaughtUp}
          </div>
        ) : (
          snapshot.callQueue.map((card, index) => (
            <CallTodayCard
              key={card.member.id}
              card={card}
              token={token}
              viewerLanguage={activeLang}
              isTop={index === 0}
              onUpdated={() => loadSnapshot()}
              onOpenRecap={(target) => setRecapTarget(target)}
            />
          ))
        )}
      </section>

      {/* Voice Note Recorder */}
      <VoiceRecorder
        token={token}
        defaultLanguage={activeLang}
        onSubmitted={() => loadSnapshot()}
      />

      {/* Family Voice Notes Feed */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[#1C1917]">{ui.familyNotesTitle}</h2>
        {snapshot.notes.length === 0 ? (
          <p className="rounded-2xl border border-[#E7DFD1] bg-white p-5 text-sm text-[#57534E]">
            {ui.noNotesYet}
          </p>
        ) : (
          snapshot.notes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              token={token}
              viewerLanguage={activeLang}
              canDelete={
                mode === "coordinator" || note.author_member_id === snapshot.viewer.id
              }
              onDeleted={() => loadSnapshot()}
            />
          ))
        )}
      </section>

      {/* Grounded Threads (Sarvam 105B + Prism) */}
      <section className="rounded-3xl border border-[#E7DFD1] bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold text-[#1C1917]">{ui.openThreadsTitle}</h2>
        {openThreads.length === 0 && doneThreads.length === 0 ? (
          <p className="mt-2 text-sm text-[#57534E]">
            Threads are extracted automatically from voice notes when someone mentions health, events, worries, requests, or good news.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {openThreads.map((t) => (
              <div
                key={t.id}
                className="flex flex-col gap-2 rounded-2xl border border-[#E7DFD1] bg-[#FAF6EE] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[#C9532D] ring-1 ring-[#E7DFD1]">
                      {t.person_name} · {t.category.replace("_", " ")}
                    </span>
                    {t.stated_date && (
                      <span className="text-[#57534E]">Date: {t.stated_date}</span>
                    )}
                    {t.prism_urgency_prob !== null && (
                      <span className="text-[#1D6F42]">
                        Prism {Math.round(t.prism_urgency_prob * 100)}%
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[#1C1917]">
                    {t.summary}
                  </p>
                  <p className="mt-1 text-xs italic text-[#78716C]">
                    &ldquo;{t.source_sentence}&rdquo;
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleThread(t.id, "done")}
                  className="min-h-10 shrink-0 rounded-xl bg-[#1D6F42] px-4 text-xs font-bold text-white hover:bg-[#165733]"
                >
                  {ui.doneButton}
                </button>
              </div>
            ))}

            {doneThreads.length > 0 && (
              <details className="pt-2">
                <summary className="cursor-pointer text-xs font-semibold text-[#78716C]">
                  Completed threads ({doneThreads.length})
                </summary>
                <div className="mt-2 space-y-2">
                  {doneThreads.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#E7DFD1] bg-stone-50 px-3 py-2 text-xs text-[#57534E]"
                    >
                      <span className="line-through">
                        {t.person_name}: {t.summary}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleToggleThread(t.id, "open")}
                        className="font-semibold text-[#C9532D]"
                      >
                        Reopen
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </section>

      {/* Document AI Photo Scanner */}
      <DocumentScanner
        token={token}
        languageCode={activeLang}
        documents={snapshot.documents}
        onSharedThread={() => loadSnapshot()}
      />

      {/* Coordinator: Private Member Links + Add Member + Delete Courtyard */}
      {mode === "coordinator" && (
        <section className="rounded-3xl border border-[#E7DFD1] bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold text-[#1C1917]">
            Private Family Links (No Login)
          </h2>
          <p className="mt-1 text-xs text-[#57534E]">
            Share each person&rsquo;s private token link via WhatsApp. Elders get the two-button large screen (`/e/...`).
          </p>

          <div className="mt-4 space-y-2.5">
            {snapshot.members.map((m) => {
              const path =
                m.role === "elder"
                  ? `/e/${m.access_token}`
                  : m.role === "coordinator"
                    ? `/c/${m.access_token}`
                    : `/m/${m.access_token}`;
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7DFD1] bg-[#FAF6EE] px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-bold text-[#1C1917]">
                      {m.name}{" "}
                      <span className="font-normal text-[#57534E]">
                        ({m.relation} · {getLanguageDisplayName(m.language_code)})
                      </span>
                    </p>
                    <p className="text-xs text-[#78716C]">
                      {m.role === "elder"
                        ? "Elder 2-button screen"
                        : m.role === "coordinator"
                          ? "Coordinator Home"
                          : "Member courtyard"}
                    </p>
                  </div>
                  {m.access_token && (
                    <div className="flex gap-2">
                      <Link
                        href={path}
                        className="rounded-lg border border-[#D6CEC0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917]"
                      >
                        Open
                      </Link>
                      <button
                        type="button"
                        onClick={() => void copyLink(m.id, path)}
                        className="rounded-lg bg-[#C9532D] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        {copiedId === m.id ? "Copied" : "Copy link"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <form
            onSubmit={(e) => void handleAddMember(e)}
            className="mt-5 grid gap-3 border-t border-[#F0EAE0] pt-5 sm:grid-cols-2"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name (e.g. Dada)"
              required
              className="min-h-11 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3 text-sm"
            />
            <input
              type="text"
              value={newRelation}
              onChange={(e) => setNewRelation(e.target.value)}
              placeholder="Relation (e.g. Grandfather)"
              required
              className="min-h-11 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3 text-sm"
            />
            <select
              value={newLang}
              onChange={(e) => setNewLang(e.target.value)}
              className="min-h-11 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3 text-sm"
            >
              {AANGAN_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.nativeLabel})
                </option>
              ))}
            </select>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as MemberRole)}
              className="min-h-11 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3 text-sm"
            >
              <option value="member">Family Member view</option>
              <option value="elder">Elder 2-button view</option>
            </select>
            <select
              value={newGender}
              onChange={(e) => setNewGender(e.target.value as SpeakerGender)}
              className="min-h-11 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3 text-sm"
            >
              <option value="Female">Female voice</option>
              <option value="Male">Male voice</option>
            </select>
            <input
              type="tel"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Phone (optional, for tap-to-call)"
              className="min-h-11 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3 text-sm"
            />
            <button
              type="submit"
              disabled={addingMember}
              className="min-h-11 rounded-xl bg-[#1C1917] px-4 text-sm font-bold text-white sm:col-span-2 disabled:opacity-60"
            >
              {addingMember ? "Adding…" : "+ Add family member"}
            </button>
          </form>

          <div className="mt-6 flex justify-end border-t border-[#F0EAE0] pt-4">
            <button
              type="button"
              onClick={() => void handleDeleteCourtyard()}
              disabled={deletingCourtyard}
              className="rounded-xl border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              {deletingCourtyard ? "Deleting…" : ui.deleteCourtyard}
            </button>
          </div>
        </section>
      )}

      {recapTarget && (
        <RecapDictateModal
          card={recapTarget}
          token={token}
          onClose={() => setRecapTarget(null)}
          onApplied={() => loadSnapshot()}
        />
      )}
    </main>
  );
}
