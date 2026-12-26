"use client";

import { useCallback, useRef, useState } from "react";
import { MicIcon, StopIcon } from "@/components/Icons";
import { WaveformBars } from "@/components/WaveformBars";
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/40 p-4 backdrop-blur-[2px] sm:items-center"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E6E2DA] bg-white p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B6862]">
              Post-call recap
            </p>
            <h2 className="mt-1 text-lg font-semibold text-[#141413]">
              {card.member.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-[#6B6862] hover:text-[#141413]"
          >
            Close
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[#6B6862]">
          Speak a 10–20s recap after your call. Aangan cleans it into text and automatically updates open threads.
        </p>

        {status === "recording" && (
          <div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-[#F0EDE6] bg-[#FAF9F6] py-2 text-xs font-medium text-[#B91C1C]">
            <WaveformBars tone="terracotta" bars={8} />
            <span>Listening to recap…</span>
          </div>
        )}

        <div className="mt-5 space-y-3">
          <button
            type="button"
            onClick={status === "recording" ? stop : start}
            disabled={status === "processing"}
            className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white transition-colors ${
              status === "recording"
                ? "bg-[#B91C1C]"
                : "bg-[#C84B24] hover:bg-[#A93B18]"
            } disabled:opacity-60`}
          >
            {status === "recording" ? (
              <StopIcon className="h-4 w-4" />
            ) : (
              <MicIcon className="h-4 w-4" />
            )}
            <span>
              {status === "recording"
                ? "Stop recording"
                : status === "processing"
                  ? "Cleaning recap…"
                  : "Record call recap"}
            </span>
          </button>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
              {error}
            </p>
          )}

          {result && (
            <div className="rounded-xl border border-[#CBE2D1] bg-[#F3FAF5] p-4 text-xs text-[#14281D]">
              <p className="font-semibold uppercase tracking-wider text-[#1E6B43]">
                Saved recap
              </p>
              <p className="mt-1.5 text-sm leading-relaxed">{result.cleanText}</p>
              {result.closeThreadIds && result.closeThreadIds.length > 0 && (
                <p className="mt-2 font-medium text-[#1E6B43]">
                  Closed {result.closeThreadIds.length} thread(s).
                </p>
              )}
              {result.createdFollowUp && (
                <p className="mt-1 text-[#1E6B43]">
                  New follow-up: {result.createdFollowUp.summary}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
