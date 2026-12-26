"use client";

import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "@/components/Icons";
import { WaveformBars } from "@/components/WaveformBars";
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

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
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
  const [playbackRate, setPlaybackRate] = useState<1 | 0.85>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(note.duration_seconds ?? 0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const rendition = note.rendition;
  const displayText =
    showOriginal || !rendition?.translated_text
      ? note.raw_transcript
      : rendition.translated_text;

  const ensureAudio = () => {
    if (!rendition) return null;
    if (!audioRef.current) {
      const audio = new Audio(
        `/api/audio/${rendition.id}?token=${encodeURIComponent(token)}`
      );
      audio.playbackRate = playbackRate;
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
      };
      audio.ontimeupdate = () => {
        setCurrentTime(audio.currentTime);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
      };
      audio.onended = () => {
        setIsPlaying(false);
        setCurrentTime(0);
      };
      audio.onerror = () => {
        setAudioLoading(false);
        setIsPlaying(false);
        setAudioError("Could not play audio. Tap Listen to retry.");
      };
      audioRef.current = audio;
    }
    return audioRef.current;
  };

  const togglePlay = async () => {
    if (!rendition) return;
    setAudioError(null);

    if (audioRef.current && isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    const audio = ensureAudio();
    if (!audio) return;
    audio.playbackRate = playbackRate;

    try {
      setAudioLoading(true);
      await audio.play();
      setAudioLoading(false);
      setIsPlaying(true);
    } catch {
      setAudioLoading(false);
      setIsPlaying(false);
      setAudioError("Could not play audio on this device. Tap Listen to retry.");
    }
  };

  const toggleSpeed = () => {
    const nextRate = playbackRate === 1 ? 0.85 : 1;
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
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
      } else {
        setConfirmDelete(false);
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

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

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

      {rendition && (isPlaying || currentTime > 0) && (
        <div className="mt-3 flex items-center gap-2.5">
          {isPlaying && <WaveformBars tone="sage" bars={5} />}
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#EFECE5]">
            <div
              className="h-full rounded-full bg-[#1E6B43] transition-[width] duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#6B6862]">
            {formatClock(currentTime)}
            {duration > 0 ? ` / ${formatClock(duration)}` : ""}
          </span>
        </div>
      )}

      {audioError && (
        <p className="mt-2 text-xs text-red-700">{audioError}</p>
      )}

      <div className="mt-3.5 flex flex-wrap items-center gap-3">
        {rendition && (
          <>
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

            <button
              type="button"
              onClick={toggleSpeed}
              aria-label="Toggle playback speed"
              className={`h-8 rounded-full border px-2.5 font-mono text-[11px] font-medium transition-colors ${
                playbackRate === 0.85
                  ? "border-[#1E6B43] bg-[#F3FAF5] text-[#1E6B43]"
                  : "border-[#E6E2DA] bg-[#FAF9F6] text-[#6B6862] hover:text-[#141413]"
              }`}
            >
              {playbackRate === 1 ? "1×" : "0.85×"}
            </button>
          </>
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
          <div className="ml-auto flex items-center gap-2">
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={deleting}
                  className="rounded-lg bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {deleting ? "Removing…" : "Confirm"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  className="text-xs font-medium text-[#6B6862] hover:text-[#141413]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="text-xs font-medium text-[#9C978E] hover:text-red-700"
              >
                {ui.deleteNote}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
