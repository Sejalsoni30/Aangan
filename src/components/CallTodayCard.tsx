"use client";

import { useState } from "react";
import {
  BellAlertIcon,
  CheckIcon,
  MicIcon,
  PhoneIcon,
  ShareIcon,
} from "@/components/Icons";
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
  const isUrgent = urgencyPercent >= 90;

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

  const handleShareUrgentWhatsApp = () => {
    const courtyardUrl = window.location.href;
    const msg =
      `Aangan Urgent Alert (${urgencyPercent}% priority)\n` +
      `Call ${card.member.name} (${card.member.relation}): ${card.why}\n` +
      `Open family courtyard: ${courtyardUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(msg)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  return (
    <section
      className={`rounded-2xl border p-5 sm:p-6 ${
        isUrgent
          ? "border-[#B91C1C]/35 bg-white"
          : isTop
            ? "border-[#C84B24]/35 bg-white"
            : "border-[#E6E2DA] bg-white"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {(isTop || isUrgent) && (
            <span
              className={`h-2 w-2 rounded-full ${
                isUrgent ? "animate-pulse bg-[#B91C1C]" : "bg-[#C84B24]"
              }`}
            />
          )}
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
            {isTop
              ? `${ui.callTodayHeading} · ${card.member.name}`
              : `${card.member.name} · ${card.member.relation}`}
          </span>
        </div>

        {isUrgent ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
            <BellAlertIcon className="h-3 w-3" />
            <span>Urgent Alert · {urgencyPercent}%</span>
          </span>
        ) : (
          <span className="text-xs font-medium text-[#6B6862]">
            {urgencyPercent}% priority
          </span>
        )}
      </div>

      {isUrgent && (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5">
          <div className="text-xs text-red-950">
            <span className="font-semibold">Urgent escalation (&ge;90%): </span>
            Prioritized at top. Notifies family if missed.
          </div>
          <button
            type="button"
            onClick={handleShareUrgentWhatsApp}
            className="inline-flex items-center gap-1 rounded-lg bg-[#B91C1C] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#991B1B]"
          >
            <ShareIcon className="h-3 w-3" />
            <span>WhatsApp family alert</span>
          </button>
        </div>
      )}

      <p className="mt-3 text-lg font-medium leading-snug tracking-tight text-[#141413]">
        {card.why}
      </p>

      <div className="mt-5 border-t border-[#F0EDE6] pt-4">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
          {ui.thingsToAsk}
        </h3>
        <ol className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#262523]">
          {card.thingsToAsk.slice(0, 3).map((q, i) => (
            <li key={i} className="flex items-baseline gap-3">
              <span className="font-mono text-xs text-[#9C978E]">0{i + 1}</span>
              <span>{q}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-[#F0EDE6] pt-4">
        {card.member.phone ? (
          <a
            href={`tel:${card.member.phone}`}
            className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-colors ${
              isUrgent
                ? "bg-[#B91C1C] hover:bg-[#991B1B]"
                : "bg-[#1E6B43] hover:bg-[#175434]"
            }`}
          >
            <PhoneIcon className="h-4 w-4" />
            <span>{ui.callNow}</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => onOpenRecap(card)}
            className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-colors ${
              isUrgent
                ? "bg-[#B91C1C] hover:bg-[#991B1B]"
                : "bg-[#1E6B43] hover:bg-[#175434]"
            }`}
          >
            <PhoneIcon className="h-4 w-4" />
            <span>{ui.callNow}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenRecap(card)}
          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-4 text-xs font-semibold text-[#141413] hover:bg-[#F2EFE9]"
        >
          <MicIcon className="h-3.5 w-3.5 text-[#C84B24]" />
          <span>Recap</span>
        </button>

        <button
          type="button"
          onClick={() => void handleMarkAllDone()}
          disabled={busyDone}
          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#E6E2DA] bg-white px-4 text-xs font-semibold text-[#141413] hover:bg-[#F2EFE9] disabled:opacity-50"
        >
          <CheckIcon className="h-3.5 w-3.5 text-[#1E6B43]" />
          <span>{busyDone ? ui.loadingLabel : ui.doneButton}</span>
        </button>
      </div>

      {isUrgent && (
        <p className="mt-3 text-[11px] text-[#6B6862]">
          Aangan prioritizes urgent updates for family follow-up; in a medical emergency, contact local emergency services directly.
        </p>
      )}
    </section>
  );
}
