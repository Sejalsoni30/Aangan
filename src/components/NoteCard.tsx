"use client";

import { useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "@/components/Icons";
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
    <article className="border-b border-[#E6E2DA] py-5 last:border-b-0">
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-sm font-semibold text-[#141413]">
            {note.author_name}
          </span>
          <span className="text-xs text-[#6B6862]">
            {note.author_relation} · {getLanguageDisplayName(note.source_language)}
          </span>
        </div>
        <span className="shrink-0 text-xs text-[#9C978E]">{dateLabel}</span>
      </div>

      <p className="mt-2.5 text-[15px] leading-relaxed text-[#262523]">
        {displayText}
      </p>

      {audioError && (
        <p className="mt-2 text-xs text-red-700">{audioError}</p>
      )}

      <div className="mt-3.5 flex flex-wrap items-center gap-3">
        {rendition && (
          <button
            type="button"
            onClick={() => void togglePlay()}
            disabled={audioLoading}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1E6B43] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#175434] disabled:opacity-60"
          >
            {isPlaying ? (
              <PauseIcon className="h-3.5 w-3.5" />
            ) : (
              <PlayIcon className="h-3.5 w-3.5" />
            )}
            <span>
              {audioLoading
                ? ui.loadingLabel
                : isPlaying
                  ? ui.stopButton
                  : ui.listenButton}
            </span>
          </button>
        )}

        {rendition && rendition.translated_text !== note.raw_transcript && (
          <button
            type="button"
            onClick={() => setShowOriginal((v) => !v)}
            className="text-xs font-medium text-[#6B6862] hover:text-[#141413]"
          >
            {showOriginal ? "Translated" : "Original"}
          </button>
        )}

        {canDelete && (
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={deleting}
            className="ml-auto text-xs font-medium text-[#9C978E] hover:text-red-700"
          >
            {deleting ? "Deleting…" : ui.deleteNote}
          </button>
        )}
      </div>
    </article>
  );
}
