"use client";

import { useState } from "react";
import { getUiStrings } from "@/lib/i18n/strings";
import type { CallPriorityCard } from "@/lib/types";

interface CallTodayCardProps {
  card: CallPriorityCard;
  token: string;
  viewerLanguage: string;
  isTop: boolean;
  onUpdated: () => void | Promise<void>;
  onOpenRecap: (card: CallPriorityCard) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  health: "bg-red-100 text-red-900",
  worry: "bg-amber-100 text-amber-900",
  request: "bg-blue-100 text-blue-900",
  event: "bg-purple-100 text-purple-900",
  good_news: "bg-emerald-100 text-emerald-900",
};

export function CallTodayCard({
  card,
  token,
  viewerLanguage,
  isTop,
  onUpdated,
  onOpenRecap,
}: CallTodayCardProps) {
  const ui = getUiStrings(viewerLanguage);
  const [busyDone, setBusyDone] = useState(false);

  const urgencyPercent = Math.round(card.urgencyProb * 100);

  const handleMarkAllDone = async () => {
    setBusyDone(true);
    try {
      await Promise.all(
        card.openThreads.map((t) =>
          fetch(`/api/threads/${t.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token,
              status: "done",
              resolution_note: "Marked done after family call.",
            }),
          })
        )
      );
      await onUpdated();
    } finally {
      setBusyDone(false);
    }
  };

  return (
    <section
      className={`rounded-3xl border p-6 shadow-sm ${
        isTop
          ? "border-[#C9532D]/40 bg-gradient-to-br from-[#FFFDF9] to-[#FDF2E9]"
          : "border-[#E7DFD1] bg-white"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${
              isTop
                ? "bg-[#C9532D] text-white"
                : "bg-[#EFE8DA] text-[#57534E]"
            }`}
          >
            {isTop
              ? `${ui.callTodayHeading}: ${card.member.name}`
              : `${card.member.name} (${card.member.relation})`}
          </span>
          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[#1C1917] ring-1 ring-[#E7DFD1]">
            Prism {urgencyPercent}% priority
          </span>
        </div>
      </div>

      <p className="mt-4 text-lg font-semibold leading-snug text-[#1C1917]">
        {card.why}
      </p>

      <div className="mt-4 rounded-2xl bg-white/90 p-4 ring-1 ring-[#E7DFD1]">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
          {ui.thingsToAsk}
        </h3>
        <ul className="mt-2.5 space-y-2 text-sm leading-relaxed text-[#292524]">
          {card.thingsToAsk.slice(0, 3).map((q, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FAF6EE] text-xs font-bold text-[#C9532D]">
                {i + 1}
              </span>
              <span>{q}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Grounded thread source chips */}
      <div className="mt-4 flex flex-wrap gap-2">
        {card.openThreads.map((t) => (
          <span
            key={t.id}
            title={`Source: "${t.source_sentence}"`}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              CATEGORY_COLORS[t.category] ?? "bg-stone-100 text-stone-800"
            }`}
          >
            <span>{t.category.replace("_", " ")}</span>
            {t.stated_date ? <span>· {t.stated_date}</span> : null}
          </span>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        {card.member.phone ? (
          <a
            href={`tel:${card.member.phone}`}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1D6F42] px-5 text-base font-bold text-white shadow hover:bg-[#165733]"
          >
            <span>{ui.callNow}</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => onOpenRecap(card)}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1D6F42] px-5 text-base font-bold text-white shadow hover:bg-[#165733]"
          >
            <span>{ui.callNow}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenRecap(card)}
          className="min-h-12 rounded-xl border border-[#C9532D] bg-white px-4 text-sm font-semibold text-[#C9532D] hover:bg-[#FFF5F0]"
        >
          {ui.recapAfterCall}
        </button>

        <button
          type="button"
          onClick={() => void handleMarkAllDone()}
          disabled={busyDone}
          className="min-h-12 rounded-xl border border-[#D6CEC0] bg-white px-4 text-sm font-semibold text-[#292524] hover:bg-[#FAF6EE] disabled:opacity-50"
        >
          {busyDone ? ui.loadingLabel : ui.doneButton}
        </button>
      </div>
    </section>
  );
}
