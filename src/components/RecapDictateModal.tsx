"use client";

import { useCallback, useRef, useState } from "react";
import { extensionForMime, pickSupportedRecorderMime } from "@/components/VoiceRecorder";
import type { CallPriorityCard } from "@/lib/types";

interface RecapDictateModalProps {
  card: CallPriorityCard;
  token: string;
  onClose: () => void;
  onApplied: () => void | Promise<void>;
}

interface DictateApiResponse {
  transcript?: string;
  cleanText?: string;
  corrections?: Array<{ heard: string; wrote: string; source: string }>;
  closeThreadIds?: string[];
  createdFollowUp?: { summary: string } | null;
  degraded?: string | null;
  error?: string;
}

export function RecapDictateModal({
  card,
  token,
  onClose,
  onApplied,
}: RecapDictateModalProps) {
  const [status, setStatus] = useState<"idle" | "recording" | "processing" | "done" | "error">(
    "idle"
  );
  const [result, setResult] = useState<DictateApiResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const submitRecap = useCallback(
    async (file: File) => {
      setStatus("processing");
      setError(null);
      try {
        const body = new FormData();
        body.append("token", token);
        body.append("targetMemberId", card.member.id);
        body.append("file", file, file.name);

        const res = await fetch("/api/dictate", { method: "POST", body });
        const payload = (await res.json()) as DictateApiResponse;
        if (!res.ok) {
          setStatus("error");
          setError(payload.error ?? "Dictate recap failed. Try again.");
          return;
        }
        setResult(payload);
        setStatus("done");
        await onApplied();
      } catch {
        setStatus("error");
        setError("Network error while sending recap.");
      }
    },
    [card.member.id, onApplied, token]
  );

  const stop = () => {
    if (recRef.current && recRef.current.state !== "inactive") {
      recRef.current.stop();
    }
  };

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickSupportedRecorderMime();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recRef.current = rec;

      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        for (const t of stream.getTracks()) t.stop();
        const finalMime = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        if (blob.size === 0) {
          setStatus("error");
          setError("Recap clip was empty.");
          return;
        }
        const file = new File([blob], `recap.${extensionForMime(finalMime)}`, {
          type: finalMime,
        });
        void submitRecap(file);
      };

      setStatus("recording");
      rec.start(250);
    } catch {
      setStatus("error");
      setError("Microphone access is required for voice recap.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#1C1917]">
              Post-call recap · {card.member.name}
            </h2>
            <p className="mt-1 text-sm text-[#57534E]">
              Speak a 10–20s summary (e.g. &ldquo;Talked to Nani, she got her BP tablets. Let&rsquo;s follow up Sunday.&rdquo;) — Sarvam Dictate cleans it and updates open threads.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-3 py-1.5 text-sm font-medium text-[#57534E] hover:bg-[#FAF6EE]"
          >
            Close
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <button
            type="button"
            onClick={status === "recording" ? stop : start}
            disabled={status === "processing"}
            className={`min-h-14 w-full rounded-2xl text-base font-bold text-white ${
              status === "recording"
                ? "bg-[#B91C1C]"
                : "bg-[#C9532D] hover:bg-[#A63F1E]"
            } disabled:opacity-60`}
          >
            {status === "recording"
              ? "Stop recap recording"
              : status === "processing"
                ? "Cleaning with Sarvam Dictate…"
                : "Record voice recap (Dictate)"}
          </button>

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>
          )}

          {result && (
            <div className="rounded-2xl border border-[#CBE2D1] bg-[#F3FAF5] p-4 text-sm text-[#14281D]">
              <p className="font-semibold">Clean Dictate summary:</p>
              <p className="mt-1 text-base">{result.cleanText}</p>
              {result.closeThreadIds && result.closeThreadIds.length > 0 && (
                <p className="mt-2 text-xs font-semibold text-[#1D6F42]">
                  Closed {result.closeThreadIds.length} open thread(s).
                </p>
              )}
              {result.createdFollowUp && (
                <p className="mt-1 text-xs text-[#1D6F42]">
                  New follow-up created: {result.createdFollowUp.summary}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
