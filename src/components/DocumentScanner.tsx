"use client";

import { useEffect, useRef, useState } from "react";
import { getUiStrings } from "@/lib/i18n/strings";
import type { DocumentRow } from "@/lib/types";

interface DocumentScannerProps {
  token: string;
  languageCode: string;
  documents: DocumentRow[];
  onSharedThread: () => void | Promise<void>;
  elderMode?: boolean;
}

/**
 * Downscale large phone camera photos in browser so slow 3G/4G connections upload quickly.
 */
async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= 750 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], "paper.jpg", { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.82
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export function DocumentScanner({
  token,
  languageCode,
  documents,
  onSharedThread,
  elderMode = false,
}: DocumentScannerProps) {
  const ui = getUiStrings(languageCode);
  const [activeDoc, setActiveDoc] = useState<DocumentRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const displayedDoc = activeDoc ?? documents[0] ?? null;
  const polling = Boolean(
    displayedDoc &&
      !["completed", "partially_completed", "failed", "rejected"].includes(
        displayedDoc.status
      )
  );

  useEffect(() => {
    if (!displayedDoc || !polling) {
      return;
    }

    const docId = displayedDoc.id;
    const interval = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/documents/${docId}?token=${encodeURIComponent(token)}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as { document?: DocumentRow };
        if (data.document) {
          setActiveDoc(data.document);
        }
      } catch {
        // retry on next interval
      }
    }, 3500);

    return () => window.clearInterval(interval);
  }, [displayedDoc, polling, token]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    e.target.value = "";
    if (!rawFile) return;

    setSubmitting(true);
    setError(null);
    try {
      const file = await compressImageIfNeeded(rawFile);
      const body = new FormData();
      body.append("token", token);
      body.append("language_code", languageCode);
      body.append("file", file, file.name);

      const res = await fetch("/api/documents", { method: "POST", body });
      const data = (await res.json()) as { document?: DocumentRow; error?: string };
      if (!res.ok || !data.document) {
        setError(data.error ?? "Could not scan this photo. Please try a clearer image.");
        return;
      }
      setActiveDoc(data.document);
    } catch {
      setError("Network error uploading photo. Please retry.");
    } finally {
      setSubmitting(false);
    }
  };

  const playReadback = () => {
    if (!displayedDoc?.readback_audio_path) return;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(
      `/api/documents/${displayedDoc.id}/audio?token=${encodeURIComponent(token)}`
    );
    audioRef.current = audio;
    void audio.play();
  };

  const handleShareToFamily = async () => {
    if (!displayedDoc) return;
    setSharing(true);
    setError(null);
    try {
      const res = await fetch(`/api/documents/${displayedDoc.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json()) as { thread?: { id: string }; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not send to family.");
        return;
      }
      setActiveDoc({
        ...displayedDoc,
        shared_thread_id: data.thread?.id ?? "shared",
      });
      await onSharedThread();
    } finally {
      setSharing(false);
    }
  };

  return (
    <section
      className={`rounded-3xl border border-[#E7DFD1] bg-white shadow-sm ${
        elderMode ? "p-6" : "p-5"
      }`}
    >
      <label
        className={`flex cursor-pointer items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#C9532D] bg-[#FFF8F3] font-bold text-[#A63F1E] transition-colors hover:bg-[#FCECE2] ${
          elderMode ? "min-h-20 px-6 text-xl" : "min-h-14 px-5 text-base"
        }`}
      >
        <span>
          {submitting || polling ? ui.loadingLabel : ui.readPaperButton}
        </span>
        <input
          type="file"
          accept="image/*,application/pdf"
          capture="environment"
          onChange={(e) => void handleFileChange(e)}
          disabled={submitting || polling}
          className="sr-only"
        />
      </label>

      {error && (
        <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>
      )}

      {displayedDoc && (
        <div className="mt-4 rounded-2xl bg-[#FAF6EE] p-4">
          {polling ? (
            <p className="text-base font-medium text-[#57534E]">
              Reading your paper with Sarvam Document AI…
            </p>
          ) : displayedDoc.status === "failed" || displayedDoc.status === "rejected" ? (
            <p className="text-sm text-red-800">
              Could not read that photo clearly. Please take a brighter photo.
            </p>
          ) : (
            <>
              <p
                className={`leading-relaxed text-[#1C1917] ${
                  elderMode ? "text-xl font-medium" : "text-base"
                }`}
              >
                {displayedDoc.readback_text}
              </p>

              <p className="mt-2 rounded-lg bg-amber-100 px-3 py-2 text-sm font-bold text-amber-950">
                {ui.confirmDisclaimer}
              </p>

              <div className="mt-4 flex flex-wrap gap-3">
                {displayedDoc.readback_audio_path && (
                  <button
                    type="button"
                    onClick={playReadback}
                    className="min-h-12 rounded-xl bg-[#1D6F42] px-5 text-base font-bold text-white hover:bg-[#165733]"
                  >
                    {ui.listenButton}
                  </button>
                )}

                {displayedDoc.shared_thread_id ? (
                  <span className="inline-flex min-h-12 items-center rounded-xl bg-emerald-100 px-4 text-sm font-bold text-emerald-900">
                    {ui.sentToFamilyLabel}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleShareToFamily()}
                    disabled={sharing}
                    className="min-h-12 rounded-xl bg-[#C9532D] px-5 text-base font-bold text-white hover:bg-[#A63F1E] disabled:opacity-60"
                  >
                    {sharing ? ui.loadingLabel : ui.sendToFamilyButton}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
