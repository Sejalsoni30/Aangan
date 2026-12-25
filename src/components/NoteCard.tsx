"use client";

import { useRef, useState } from "react";
import { getUiStrings } from "@/lib/i18n/strings";
import { getLanguageDisplayName } from "@/lib/languages";
import type { NoteWithAuthor } from "@/lib/types";

interface NoteCardProps {
  note: NoteWithAuthor;
  token: string;
  viewerLanguage: string;
  canDelete: boolean;
  onDeleted: () => void | Promise<void>;
}

export function NoteCard({
  note,
  token,
  viewerLanguage,
  canDelete,
  onDeleted,
}: NoteCardProps) {
  const ui = getUiStrings(viewerLanguage);
  const [showOriginal, setShowOriginal] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const rendition = note.rendition;
  const displayText =
    showOriginal || !rendition?.translated_text
      ? note.raw_transcript
      : rendition.translated_text;

  const togglePlay = async () => {
    if (!rendition) return;
    setAudioError(null);

    if (audioRef.current && isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    if (!audioRef.current) {
      const audio = new Audio(
        `/api/audio/${rendition.id}?token=${encodeURIComponent(token)}`
      );
      audio.onended = () => setIsPlaying(false);
      audio.onerror = () => {
        setAudioLoading(false);
        setIsPlaying(false);
        setAudioError("Could not play audio. Tap Listen to retry.");
      };
      audioRef.current = audio;
    }

    try {
      setAudioLoading(true);
      await audioRef.current.play();
      setAudioLoading(false);
      setIsPlaying(true);
    } catch {
      setAudioLoading(false);
      setIsPlaying(false);
      setAudioError("Could not play audio on this device. Tap Listen to retry.");
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/notes/${note.id}?token=${encodeURIComponent(token)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await onDeleted();
      }
    } finally {
      setDeleting(false);
    }
  };

  const dateLabel = new Date(note.created_at).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <article className="rounded-2xl border border-[#E7DFD1] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="text-base font-bold text-[#1C1917]">
            {note.author_name}
          </span>
          <span className="ml-2 rounded-full bg-[#FAF6EE] px-2.5 py-0.5 text-xs font-medium text-[#78716C]">
            {note.author_relation} · {getLanguageDisplayName(note.source_language)}
          </span>
        </div>
        <span className="text-xs text-[#78716C]">{dateLabel}</span>
      </div>

      <p className="mt-3 text-base leading-relaxed text-[#292524]">{displayText}</p>

      {audioError && (
        <p className="mt-2 text-xs font-medium text-red-700">{audioError}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        {rendition && (
          <button
            type="button"
            onClick={() => void togglePlay()}
            disabled={audioLoading}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1D6F42] px-4 py-2 text-sm font-semibold text-white hover:bg-[#165733] disabled:opacity-60"
          >
            <span>{audioLoading ? ui.loadingLabel : isPlaying ? ui.stopButton : ui.listenButton}</span>
          </button>
        )}

        {rendition && rendition.translated_text !== note.raw_transcript && (
          <button
            type="button"
            onClick={() => setShowOriginal((v) => !v)}
            className="min-h-11 rounded-xl border border-[#D6CEC0] px-3.5 text-xs font-medium text-[#57534E] hover:bg-[#FAF6EE]"
          >
            {showOriginal ? "Show in my language" : "Show original"}
          </button>
        )}

        {canDelete && (
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={deleting}
            className="ml-auto min-h-11 rounded-xl px-3 text-xs font-medium text-[#78716C] hover:bg-red-50 hover:text-red-700"
          >
            {deleting ? "Deleting…" : ui.deleteNote}
          </button>
        )}
      </div>
    </article>
  );
}
