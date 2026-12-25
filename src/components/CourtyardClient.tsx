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

type TabKey = "today" | "threads" | "scan" | "family";

export function CourtyardClient({ token, mode }: CourtyardClientProps) {
  const [snapshot, setSnapshot] = useState<CourtyardSnapshot | null>(null);
  const [langOverride, setLangOverride] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("today");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recapTarget, setRecapTarget] = useState<CallPriorityCard | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingCourtyard, setDeletingCourtyard] = useState(false);
  const [deleted, setDeleted] = useState(false);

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
      if (res.ok) setDeleted(true);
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
      <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-5 text-center">
        <h1 className="text-xl font-semibold text-[#141413]">Courtyard deleted</h1>
        <p className="mt-2 text-sm text-[#6B6862]">
          All voice notes, cached audio, and threads were removed.
        </p>
        <Link
          href="/"
          className="mt-6 rounded-xl bg-[#141413] px-5 py-2.5 text-xs font-semibold text-white"
        >
          Back to Aangan
        </Link>
      </main>
    );
  }

  if (loading && !snapshot) {
    return (
      <main className="mx-auto flex max-w-2xl flex-1 items-center justify-center px-5">
        <p className="text-sm text-[#6B6862]">Opening courtyard…</p>
      </main>
    );
  }

  if (error && !snapshot) {
    return (
      <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-5 text-center">
        <h1 className="text-xl font-semibold text-[#141413]">Unable to open link</h1>
        <p className="mt-2 text-sm text-red-700">{error}</p>
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            className="rounded-xl bg-[#C84B24] px-4 py-2 text-xs font-semibold text-white"
          >
            Retry
          </button>
          <Link
            href="/"
            className="rounded-xl border border-[#E6E2DA] bg-white px-4 py-2 text-xs font-semibold text-[#141413]"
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

  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
    { key: "today", label: "Today" },
    { key: "threads", label: "Threads", count: openThreads.length },
    { key: "scan", label: "Scan" },
    ...(mode === "coordinator" ? [{ key: "family" as const, label: "Family" }] : []),
  ];

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10">
      {/* Minimalist Top Bar */}
      <header className="border-b border-[#E6E2DA] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-xs font-semibold tracking-wide text-[#6B6862] hover:text-[#141413]"
            >
              ← {ui.appName}
            </Link>
            {snapshot.courtyard.is_demo && (
              <span className="rounded-full border border-[#E6E2DA] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#6B6862]">
                Demo
              </span>
            )}
          </div>

          <select
            aria-label="Listen and read in"
            value={activeLang}
            onChange={(e) => void handleLanguageChange(e.target.value)}
            className="h-9 rounded-lg border border-[#E6E2DA] bg-white px-2.5 text-xs font-medium text-[#141413] focus:border-[#C84B24] focus:outline-none"
          >
            {AANGAN_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label} — {l.nativeLabel}
              </option>
            ))}
          </select>
        </div>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[#141413]">
          {snapshot.courtyard.name}
        </h1>
        <p className="mt-1 text-xs text-[#6B6862]">
          {snapshot.viewer.name} · {snapshot.viewer.relation}
        </p>

        {/* Demo perspective switcher */}
        {snapshot.courtyard.is_demo && mode === "coordinator" && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#9C978E]">
              Try view:
            </span>
            {snapshot.members.map((m) =>
              m.access_token ? (
                <Link
                  key={m.id}
                  href={m.role === "elder" ? `/e/${m.access_token}` : `/m/${m.access_token}`}
                  className="rounded-full border border-[#E6E2DA] bg-white px-3 py-1 text-xs font-medium text-[#141413] hover:border-[#C84B24]"
                >
                  {m.name} {m.role === "elder" ? "(Elder)" : ""}
                </Link>
              ) : null
            )}
          </div>
        )}

        {/* Underline navigation */}
        <nav className="mt-5 -mb-5 flex gap-6">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`border-b-2 pb-3 text-xs font-semibold tracking-wide transition-colors ${
                  active
                    ? "border-[#141413] text-[#141413]"
                    : "border-transparent text-[#6B6862] hover:text-[#141413]"
                }`}
              >
                {tab.label}
                {typeof tab.count === "number" && tab.count > 0 ? (
                  <span className="ml-1.5 text-[#C84B24]">{tab.count}</span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Tab Content */}
      <div className="mt-6 space-y-6">
        {activeTab === "today" && (
          <>
            {snapshot.callQueue.length === 0 ? (
              <div className="rounded-2xl border border-[#CBE2D1] bg-[#F3FAF5] px-5 py-4 text-sm text-[#14281D]">
                {ui.allCaughtUp}
              </div>
            ) : (
              <div className="space-y-4">
                {snapshot.callQueue.map((card, index) => (
                  <CallTodayCard
                    key={card.member.id}
                    card={card}
                    token={token}
                    viewerLanguage={activeLang}
                    isTop={index === 0}
                    onUpdated={() => loadSnapshot()}
                    onOpenRecap={(target) => setRecapTarget(target)}
                  />
                ))}
              </div>
            )}

            <VoiceRecorder
              token={token}
              defaultLanguage={activeLang}
              onSubmitted={() => loadSnapshot()}
            />

            <section>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862]">
                {ui.familyNotesTitle}
              </h2>
              {snapshot.notes.length === 0 ? (
                <p className="mt-3 text-sm text-[#6B6862]">{ui.noNotesYet}</p>
              ) : (
                <div className="mt-2 rounded-2xl border border-[#E6E2DA] bg-white px-5">
                  {snapshot.notes.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      token={token}
                      viewerLanguage={activeLang}
                      canDelete={
                        mode === "coordinator" ||
                        note.author_member_id === snapshot.viewer.id
                      }
                      onDeleted={() => loadSnapshot()}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === "threads" && (
          <section className="rounded-2xl border border-[#E6E2DA] bg-white p-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862]">
              {ui.openThreadsTitle}
            </h2>
            {openThreads.length === 0 && doneThreads.length === 0 ? (
              <p className="mt-3 text-sm text-[#6B6862]">
                Grounded threads appear here automatically when a voice note mentions health, events, worries, requests, or good news.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#F0EDE6]">
                {openThreads.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-col gap-2 py-4 first:pt-1 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6862]">
                        <span className="font-semibold text-[#141413]">
                          {t.person_name}
                        </span>
                        <span>· {t.category.replace("_", " ")}</span>
                        {t.stated_date && <span>· {t.stated_date}</span>}
                        {t.prism_urgency_prob !== null && (
                          <span className="text-[#1E6B43]">
                            · {Math.round(t.prism_urgency_prob * 100)}% priority
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-medium text-[#141413]">
                        {t.summary}
                      </p>
                      <p className="mt-1 text-xs italic text-[#9C978E]">
                        &ldquo;{t.source_sentence}&rdquo;
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleThread(t.id, "done")}
                      className="h-9 shrink-0 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3.5 text-xs font-semibold text-[#141413] hover:bg-[#F2EFE9]"
                    >
                      {ui.doneButton}
                    </button>
                  </div>
                ))}

                {doneThreads.length > 0 && (
                  <details className="pt-4">
                    <summary className="cursor-pointer text-xs font-medium text-[#6B6862]">
                      Completed ({doneThreads.length})
                    </summary>
                    <div className="mt-2 space-y-2">
                      {doneThreads.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-2 py-1.5 text-xs text-[#6B6862]"
                        >
                          <span className="line-through">
                            {t.person_name}: {t.summary}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleToggleThread(t.id, "open")}
                            className="font-medium text-[#C84B24]"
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
        )}

        {activeTab === "scan" && (
          <DocumentScanner
            token={token}
            languageCode={activeLang}
            documents={snapshot.documents}
            onSharedThread={() => loadSnapshot()}
          />
        )}

        {activeTab === "family" && mode === "coordinator" && (
          <section className="space-y-6 rounded-2xl border border-[#E6E2DA] bg-white p-5 sm:p-6">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862]">
                Private Member Links
              </h2>
              <p className="mt-1 text-xs text-[#6B6862]">
                Share each person&rsquo;s token link directly. Elders get the two-button large screen.
              </p>

              <div className="mt-4 divide-y divide-[#F0EDE6]">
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
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#141413]">
                          {m.name}
                        </p>
                        <p className="text-xs text-[#6B6862]">
                          {m.relation} · {getLanguageDisplayName(m.language_code)} ·{" "}
                          {m.role === "elder"
                            ? "Elder screen"
                            : m.role === "coordinator"
                              ? "Coordinator"
                              : "Member"}
                        </p>
                      </div>
                      {m.access_token && (
                        <div className="flex gap-2">
                          <Link
                            href={path}
                            className="rounded-lg border border-[#E6E2DA] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6]"
                          >
                            Open
                          </Link>
                          <button
                            type="button"
                            onClick={() => void copyLink(m.id, path)}
                            className="rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-medium text-white"
                          >
                            {copiedId === m.id ? "Copied" : "Copy"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={(e) => void handleAddMember(e)}
              className="grid gap-3 border-t border-[#E6E2DA] pt-5 sm:grid-cols-2"
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Name (e.g. Dada)"
                required
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm"
              />
              <input
                type="text"
                value={newRelation}
                onChange={(e) => setNewRelation(e.target.value)}
                placeholder="Relation (e.g. Grandfather)"
                required
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm"
              />
              <select
                value={newLang}
                onChange={(e) => setNewLang(e.target.value)}
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm"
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
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm"
              >
                <option value="member">Family Member</option>
                <option value="elder">Elder 2-button view</option>
              </select>
              <select
                value={newGender}
                onChange={(e) => setNewGender(e.target.value as SpeakerGender)}
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm"
              >
                <option value="Female">Female voice</option>
                <option value="Male">Male voice</option>
              </select>
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="Phone (optional)"
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm"
              />
              <button
                type="submit"
                disabled={addingMember}
                className="h-10 rounded-xl bg-[#141413] px-4 text-xs font-semibold text-white sm:col-span-2 disabled:opacity-60"
              >
                {addingMember ? "Adding…" : "+ Add member"}
              </button>
            </form>

            <div className="flex justify-end border-t border-[#E6E2DA] pt-4">
              <button
                type="button"
                onClick={() => void handleDeleteCourtyard()}
                disabled={deletingCourtyard}
                className="text-xs font-medium text-red-700 hover:underline"
              >
                {deletingCourtyard ? "Deleting…" : ui.deleteCourtyard}
              </button>
            </div>
          </section>
        )}
      </div>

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
