"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CallTodayCard } from "@/components/CallTodayCard";
import { CourtyardSkeleton } from "@/components/CourtyardSkeleton";
import { DocumentScanner } from "@/components/DocumentScanner";
import {
  BellAlertIcon,
  CheckIcon,
  CopyIcon,
  ShareIcon,
} from "@/components/Icons";
import { NoteCard } from "@/components/NoteCard";
import { NetworkBadge } from "@/components/NetworkBadge";
import { RecapDictateModal } from "@/components/RecapDictateModal";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { getUiStrings } from "@/lib/i18n/strings";
import { AANGAN_LANGUAGES, getLanguageDisplayName } from "@/lib/languages";
import type {
  CallPriorityCard,
  CourtyardSnapshot,
  MemberRole,
  SpeakerGender,
  ThreadCategory,
} from "@/lib/types";

interface CourtyardClientProps {
  token: string;
  mode: "coordinator" | "member";
}

type TabKey = "today" | "threads" | "scan" | "family";
type CategoryFilter = "all" | ThreadCategory;

const THREAD_FILTERS: Array<{ key: CategoryFilter; label: string }> = [
  { key: "all", label: "All" },
  { key: "health", label: "Health" },
  { key: "event", label: "Events" },
  { key: "worry", label: "Worries" },
  { key: "request", label: "Requests" },
  { key: "good_news", label: "Good news" },
];

export function CourtyardClient({ token, mode }: CourtyardClientProps) {
  const [snapshot, setSnapshot] = useState<CourtyardSnapshot | null>(null);
  const [langOverride, setLangOverride] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("today");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [recapTarget, setRecapTarget] = useState<CallPriorityCard | null>(null);
  const [demoSimUrgent, setDemoSimUrgent] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteCourtyard, setConfirmDeleteCourtyard] = useState(false);
  const [deletingCourtyard, setDeletingCourtyard] = useState(false);
  const [deleted, setDeleted] = useState(false);

  const [newName, setNewName] = useState("");
  const [newRelation, setNewRelation] = useState("");
  const [newLang, setNewLang] = useState("hi-IN");
  const [newGender, setNewGender] = useState<SpeakerGender>("Female");
  const [newRole, setNewRole] = useState<MemberRole>("member");
  const [newPhone, setNewPhone] = useState("");
  const [addingMember, setAddingMember] = useState(false);
  const [addMemberError, setAddMemberError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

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
    showToast(`Switched view to ${getLanguageDisplayName(nextLang)}`);
  };

  const copyLink = async (id: string, path: string, label?: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedId(id);
    showToast(label ? `Copied ${label} link` : "Link copied");
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const shareWhatsApp = (memberName: string, path: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    const text = `Namaste ${memberName} — open your private Aangan family voice link (no login required): ${fullUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newRelation.trim()) return;
    setAddingMember(true);
    setAddMemberError(null);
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
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAddMemberError(payload.error ?? "Could not add family member.");
        return;
      }
      const addedName = newName.trim();
      setNewName("");
      setNewRelation("");
      setNewPhone("");
      await loadSnapshot();
      showToast(`${addedName} added to family`);
    } catch {
      setAddMemberError("Network error adding member. Please retry.");
    } finally {
      setAddingMember(false);
    }
  };

  const handleDeleteCourtyard = async () => {
    setDeletingCourtyard(true);
    try {
      const res = await fetch(`/api/courtyards/${encodeURIComponent(token)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeleted(true);
      } else {
        showToast("Could not delete courtyard");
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
    showToast(nextStatus === "done" ? "Thread marked done" : "Thread reopened");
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
    return <CourtyardSkeleton />;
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
  const filteredOpenThreads =
    categoryFilter === "all"
      ? openThreads
      : openThreads.filter((t) => t.category === categoryFilter);

  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
    { key: "today", label: "Today" },
    { key: "threads", label: "Threads", count: openThreads.length },
    { key: "scan", label: "Scan", count: snapshot.documents.length || undefined },
    ...(mode === "coordinator" ? [{ key: "family" as const, label: "Family" }] : []),
  ];

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10">
      {/* Subtle Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          className="fixed right-4 bottom-5 z-50 inline-flex items-center gap-2 rounded-full border border-[#CBE2D1] bg-[#141413] px-4 py-2 text-xs font-medium text-white shadow-sm"
        >
          <CheckIcon className="h-3.5 w-3.5 text-[#7AE5A3]" />
          <span>{toast}</span>
        </div>
      )}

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
              <>
                <span className="rounded-full border border-[#E6E2DA] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#6B6862]">
                  Demo family
                </span>
                <button
                  type="button"
                  onClick={() => setDemoSimUrgent((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                    demoSimUrgent
                      ? "border-red-300 bg-red-50 text-[#B91C1C]"
                      : "border-[#E6E2DA] bg-white text-[#6B6862] hover:border-[#C84B24] hover:text-[#141413]"
                  }`}
                >
                  <BellAlertIcon className="h-3 w-3" />
                  <span>
                    {demoSimUrgent ? "SOS simulation: ON (95%)" : "Simulate >90% SOS"}
                  </span>
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <NetworkBadge compact />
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
                  className="rounded-full border border-[#E6E2DA] bg-white px-3 py-1 text-xs font-medium text-[#141413] transition-colors hover:border-[#C84B24]"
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
            {snapshot.courtyard.is_demo && demoSimUrgent && (
              <section className="rounded-2xl border border-[#B91C1C]/40 bg-red-50/75 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
                    <BellAlertIcon className="h-3.5 w-3.5" />
                    Simulated Escalation · Routine (32%) → Urgent SOS (95%)
                  </span>
                  <button
                    type="button"
                    onClick={() => setDemoSimUrgent(false)}
                    className="text-xs font-medium text-[#6B6862] hover:text-[#141413]"
                  >
                    Reset to routine
                  </button>
                </div>
                <p className="mt-2 text-sm font-medium text-[#141413]">
                  Example escalation: &ldquo;Feeling dizzy since morning and missed BP medicine.&rdquo; Priority jumped past 90%—pinning Nani #1 and preparing a WhatsApp fallback alert for coordinators.
                </p>
                <div className="mt-3 rounded-xl border border-[#D8EBDD] bg-white px-3.5 py-2.5 text-xs text-[#262523]">
                  <span className="font-semibold text-[#1E6B43]">
                    WhatsApp Alert Preview:{" "}
                  </span>
                  &ldquo;Aangan Urgent Alert (95%) — Nani reported dizziness and missed BP tablets. Tap to call or open courtyard.&rdquo;
                </div>
              </section>
            )}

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
              onSubmitted={async () => {
                await loadSnapshot();
                showToast("Voice note shared with family");
              }}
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
                      onDeleted={async () => {
                        await loadSnapshot();
                        showToast("Note deleted");
                      }}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === "threads" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-[#E6E2DA] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862]">
                  {ui.openThreadsTitle}
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {THREAD_FILTERS.map((f) => {
                    const count =
                      f.key === "all"
                        ? openThreads.length
                        : openThreads.filter((t) => t.category === f.key).length;
                    const active = categoryFilter === f.key;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setCategoryFilter(f.key)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? "bg-[#141413] text-white"
                            : "bg-[#FAF9F6] text-[#6B6862] hover:bg-[#F2EFE9] hover:text-[#141413]"
                        }`}
                      >
                        {f.label}
                        {count > 0 ? ` (${count})` : ""}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredOpenThreads.length === 0 && doneThreads.length === 0 ? (
                <p className="mt-4 text-sm text-[#6B6862]">
                  Grounded threads appear here automatically when a voice note mentions health, events, worries, requests, or good news.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-[#F0EDE6]">
                  {filteredOpenThreads.length === 0 && (
                    <p className="py-4 text-xs text-[#6B6862]">
                      No open threads in this category.
                    </p>
                  )}

                  {filteredOpenThreads.map((t) => (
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

            {/* Post-call Dictate Recaps History */}
            {snapshot.recaps.length > 0 && (
              <section className="rounded-2xl border border-[#E6E2DA] bg-white p-5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862]">
                  Recent Call Recaps
                </h3>
                <div className="mt-3 divide-y divide-[#F0EDE6]">
                  {snapshot.recaps.map((recap) => (
                    <div key={recap.id} className="py-3 first:pt-1 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6862]">
                        <span>
                          <strong className="text-[#141413]">
                            {recap.author_name}
                          </strong>
                          {recap.target_member_name
                            ? ` called ${recap.target_member_name}`
                            : " logged a recap"}
                        </span>
                        <span>
                          {new Date(recap.created_at).toLocaleDateString([], {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#262523]">
                        {recap.clean_text}
                      </p>
                      {(recap.applied_updates.closed_thread_ids?.length ||
                        recap.applied_updates.created_thread_id) && (
                        <p className="mt-1 text-[11px] text-[#1E6B43]">
                          {recap.applied_updates.closed_thread_ids?.length
                            ? `Closed ${recap.applied_updates.closed_thread_ids.length} thread(s)`
                            : ""}
                          {recap.applied_updates.closed_thread_ids?.length &&
                          recap.applied_updates.created_thread_id
                            ? " · "
                            : ""}
                          {recap.applied_updates.created_thread_id
                            ? "Added follow-up thread"
                            : ""}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {activeTab === "scan" && (
          <DocumentScanner
            token={token}
            languageCode={activeLang}
            documents={snapshot.documents}
            onSharedThread={async () => {
              await loadSnapshot();
              showToast("Document thread shared");
            }}
          />
        )}

        {activeTab === "family" && mode === "coordinator" && (
          <section className="space-y-6 rounded-2xl border border-[#E6E2DA] bg-white p-5 sm:p-6">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862]">
                Private Member Links
              </h2>
              <p className="mt-1 text-xs text-[#6B6862]">
                Share each person&rsquo;s token link via Copy or WhatsApp. Elders get the two-button large screen.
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
                        <div className="flex flex-wrap gap-2">
                          <Link
                            href={path}
                            className="rounded-lg border border-[#E6E2DA] px-3 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6]"
                          >
                            Open
                          </Link>
                          <button
                            type="button"
                            onClick={() => void copyLink(m.id, path, m.name)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2B2B29]"
                          >
                            {copiedId === m.id ? (
                              <CheckIcon className="h-3.5 w-3.5 text-[#7AE5A3]" />
                            ) : (
                              <CopyIcon className="h-3.5 w-3.5" />
                            )}
                            <span>{copiedId === m.id ? "Copied" : "Copy"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => shareWhatsApp(m.name, path)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#CBE2D1] bg-[#F3FAF5] px-3 py-1.5 text-xs font-medium text-[#1E6B43] hover:bg-[#E7F4EC]"
                          >
                            <ShareIcon className="h-3.5 w-3.5" />
                            <span>WhatsApp</span>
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
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm focus:border-[#C84B24] focus:outline-none"
              />
              <input
                type="text"
                value={newRelation}
                onChange={(e) => setNewRelation(e.target.value)}
                placeholder="Relation (e.g. Grandfather)"
                required
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm focus:border-[#C84B24] focus:outline-none"
              />
              <select
                value={newLang}
                onChange={(e) => setNewLang(e.target.value)}
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm focus:border-[#C84B24] focus:outline-none"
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
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm focus:border-[#C84B24] focus:outline-none"
              >
                <option value="member">Family Member</option>
                <option value="elder">Elder 2-button view</option>
              </select>
              <select
                value={newGender}
                onChange={(e) => setNewGender(e.target.value as SpeakerGender)}
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm focus:border-[#C84B24] focus:outline-none"
              >
                <option value="Female">Female voice</option>
                <option value="Male">Male voice</option>
              </select>
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="Phone (optional)"
                className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm focus:border-[#C84B24] focus:outline-none"
              />
              {addMemberError && (
                <p className="text-xs text-red-700 sm:col-span-2">
                  {addMemberError}
                </p>
              )}
              <button
                type="submit"
                disabled={addingMember}
                className="h-10 rounded-xl bg-[#141413] px-4 text-xs font-semibold text-white sm:col-span-2 disabled:opacity-60"
              >
                {addingMember ? "Adding…" : "+ Add member"}
              </button>
            </form>

            <div className="border-t border-[#E6E2DA] pt-4">
              {confirmDeleteCourtyard ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                  <span className="text-xs font-medium text-red-900">
                    Permanently delete this courtyard, all notes, and cached audio?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDeleteCourtyard()}
                      disabled={deletingCourtyard}
                      className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                    >
                      {deletingCourtyard ? "Deleting…" : "Confirm delete"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCourtyard(false)}
                      disabled={deletingCourtyard}
                      className="px-2 py-1 text-xs font-medium text-[#6B6862] hover:text-[#141413]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCourtyard(true)}
                    className="text-xs font-medium text-red-700 hover:underline"
                  >
                    {ui.deleteCourtyard}
                  </button>
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {recapTarget && (
        <RecapDictateModal
          card={recapTarget}
          token={token}
          onClose={() => setRecapTarget(null)}
          onApplied={async () => {
            await loadSnapshot();
            showToast("Recap applied to threads");
          }}
        />
      )}
    </main>
  );
}
