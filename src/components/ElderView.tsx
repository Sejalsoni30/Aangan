"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DocumentScanner } from "@/components/DocumentScanner";
import { MicIcon, PauseIcon, PlayIcon, StopIcon, VolumeIcon } from "@/components/Icons";
import {
  extensionForMime,
  pickSupportedRecorderMime,
} from "@/components/VoiceRecorder";
import { getUiStrings } from "@/lib/i18n/strings";
import type { CourtyardSnapshot } from "@/lib/types";

interface ElderViewProps {
  token: string;
}

export function ElderView({ token }: ElderViewProps) {
  const [snapshot, setSnapshot] = useState<CourtyardSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recordState, setRecordState] = useState<
    "idle" | "recording" | "sending" | "sent" | "error"
  >("idle");
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [typedText, setTypedText] = useState("");
  const [playingLatest, setPlayingLatest] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch(`/api/courtyards/${encodeURIComponent(token)}`);
      const data = (await res.json()) as CourtyardSnapshot & { error?: string };
      if (!res.ok) {
        setLoadError(data.error ?? "Could not open this family page.");
        return;
      }
      setSnapshot(data);
      setLoadError(null);
    } catch {
      setLoadError("Could not connect. Please check mobile data or Wi-Fi.");
    }
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/courtyards/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as CourtyardSnapshot & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(data.error ?? "Could not open this family page.");
        } else {
          setSnapshot(data);
          setLoadError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError("Could not connect. Please check mobile data or Wi-Fi.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current !== null) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  }, []);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) t.stop();
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      stopTracks();
      audioRef.current?.pause();
    };
  }, [clearTimers, stopTracks]);

  const langCode = snapshot?.viewer.language_code ?? "hi-IN";
  const ui = getUiStrings(langCode);

  const latestFamilyNote =
    snapshot?.notes.find((n) => n.author_member_id !== snapshot.viewer.id) ??
    snapshot?.notes[0] ??
    null;

  const speakInstructions = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(ui.elderSpokenHelp);
    utter.lang = langCode;
    utter.rate = 0.9;
    window.speechSynthesis.speak(utter);
  };

  const handlePlayLatest = async () => {
    setPlayError(null);
    if (!latestFamilyNote?.rendition) {
      speakInstructions();
      return;
    }

    if (audioRef.current && playingLatest) {
      audioRef.current.pause();
      setPlayingLatest(false);
      return;
    }

    if (audioRef.current) audioRef.current.pause();

    const audio = new Audio(
      `/api/audio/${latestFamilyNote.rendition.id}?token=${encodeURIComponent(token)}&slow=1`
    );
    audio.onended = () => setPlayingLatest(false);
    audio.onerror = () => {
      setPlayingLatest(false);
      setPlayError("Could not play audio. Tap again.");
    };
    audioRef.current = audio;

    try {
      setPlayingLatest(true);
      await audio.play();
    } catch {
      setPlayingLatest(false);
      setPlayError("Tap the green button again to play.");
    }
  };

  const uploadRecording = useCallback(
    async (opts: { file?: File; duration?: number; text?: string }) => {
      setRecordState("sending");
      setRecordError(null);
      try {
        const body = new FormData();
        body.append("token", token);
        body.append("language_code", langCode);
        if (opts.file) {
          body.append("file", opts.file, opts.file.name);
          if (opts.duration) body.append("duration_seconds", String(Math.round(opts.duration)));
        } else if (opts.text) {
          body.append("text", opts.text);
        }

        const res = await fetch("/api/notes", { method: "POST", body });
        const payload = (await res.json()) as { error?: string };
        if (!res.ok) {
          setRecordState("error");
          setRecordError(payload.error ?? "Could not send. Tap again.");
          return;
        }
        setTypedText("");
        setRecordState("sent");
        await fetchSnapshot();
      } catch {
        setRecordState("error");
        setRecordError("No connection. Please tap to try again.");
      }
    },
    [fetchSnapshot, langCode, token]
  );

  const stopRecording = useCallback(() => {
    clearTimers();
    if (recRef.current && recRef.current.state !== "inactive") {
      recRef.current.stop();
    } else {
      stopTracks();
    }
  }, [clearTimers, stopTracks]);

  const startRecording = async () => {
    setRecordError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMicDenied(true);
      setRecordState("error");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setMicDenied(false);

      const mime = pickSupportedRecorderMime();
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recRef.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        clearTimers();
        stopTracks();
        const duration = Math.max(1, (Date.now() - startedAtRef.current) / 1000);
        const finalMime = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        if (blob.size === 0) {
          setRecordState("error");
          setRecordError("Did not catch any sound. Speak loudly and try again.");
          return;
        }
        const file = new File([blob], `elder-note.${extensionForMime(finalMime)}`, {
          type: finalMime,
        });
        void uploadRecording({ file, duration });
      };

      startedAtRef.current = Date.now();
      setRecordSeconds(0);
      setRecordState("recording");
      rec.start(250);

      timerRef.current = window.setInterval(() => {
        setRecordSeconds(Math.min(30, (Date.now() - startedAtRef.current) / 1000));
      }, 100);
      autoStopRef.current = window.setTimeout(stopRecording, 29500);
    } catch {
      clearTimers();
      stopTracks();
      setMicDenied(true);
      setRecordState("error");
      setRecordError(ui.micDeniedHint);
    }
  };

  if (loadError) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#FAF9F6] px-5 py-8 text-[#141413]">
        <p className="text-2xl font-bold">{loadError}</p>
        <button
          type="button"
          onClick={() => void fetchSnapshot()}
          className="mt-6 min-h-16 rounded-2xl bg-[#141413] px-6 text-xl font-bold text-white"
        >
          {ui.retryLabel}
        </button>
      </main>
    );
  }

  if (!snapshot) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center bg-[#FAF9F6] px-5 text-[#141413]">
        <p className="text-xl font-semibold">Loading…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-5 bg-[#FAF9F6] px-4 py-6 text-[#141413]">
      {/* Minimalist high-contrast elder header — zero menus */}
      <header className="flex items-center justify-between border-b-2 border-[#141413] pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#6B6862]">
            {ui.appName}
          </p>
          <h1 className="mt-0.5 text-3xl font-bold tracking-tight">
            {snapshot.viewer.name}
          </h1>
        </div>
        <button
          type="button"
          onClick={speakInstructions}
          aria-label="Speak instructions"
          className="flex h-14 items-center gap-2 rounded-2xl border-2 border-[#141413] bg-white px-4 text-base font-bold active:scale-[0.98]"
        >
          <VolumeIcon className="h-5 w-5" />
          <span>Help</span>
        </button>
      </header>

      <p className="text-lg font-medium leading-snug text-[#262523]">
        {ui.elderSubtitle}
      </p>

      {/* HUGE RECORD BUTTON */}
      <button
        type="button"
        onClick={recordState === "recording" ? stopRecording : () => void startRecording()}
        disabled={recordState === "sending"}
        className={`flex min-h-40 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-[#141413] px-6 py-6 text-center text-white transition-colors active:scale-[0.99] disabled:opacity-60 ${
          recordState === "recording" ? "bg-[#B91C1C]" : "bg-[#C84B24]"
        }`}
      >
        {recordState === "recording" ? (
          <StopIcon className="h-10 w-10" />
        ) : (
          <MicIcon className="h-10 w-10" />
        )}
        <span className="text-2xl font-bold leading-tight">
          {recordState === "recording"
            ? ui.stopButton
            : recordState === "sending"
              ? ui.loadingLabel
              : ui.recordButton}
        </span>
        {recordState === "recording" && (
          <span className="font-mono text-lg font-semibold">
            {recordSeconds.toFixed(0)}s / 30s
          </span>
        )}
      </button>

      {recordState === "sent" && (
        <p className="rounded-2xl border-2 border-[#1E6B43] bg-[#F3FAF5] p-4 text-center text-lg font-bold text-[#14281D]">
          {ui.sentToFamilyLabel}
        </p>
      )}

      {recordError && (
        <p className="rounded-2xl border-2 border-red-800 bg-red-50 p-4 text-base font-bold text-red-950">
          {recordError}
        </p>
      )}

      {micDenied && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (typedText.trim()) void uploadRecording({ text: typedText.trim() });
          }}
          className="flex flex-col gap-3 rounded-2xl border-2 border-[#141413] bg-white p-4"
        >
          <input
            type="text"
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            placeholder={ui.micDeniedHint}
            className="min-h-14 rounded-xl border-2 border-[#141413] px-4 text-lg"
          />
          <button
            type="submit"
            className="min-h-14 rounded-xl bg-[#C84B24] text-lg font-bold text-white"
          >
            {ui.sendTextNote}
          </button>
        </form>
      )}

      {/* HUGE PLAY BUTTON */}
      <button
        type="button"
        onClick={() => void handlePlayLatest()}
        className="flex min-h-40 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-[#141413] bg-[#1E6B43] px-6 py-6 text-center text-white transition-colors active:scale-[0.99]"
      >
        {playingLatest ? (
          <PauseIcon className="h-10 w-10" />
        ) : (
          <PlayIcon className="h-10 w-10" />
        )}
        <span className="text-2xl font-bold leading-tight">
          {playingLatest ? ui.stopButton : ui.playLatestButton}
        </span>
        {latestFamilyNote && (
          <span className="text-base font-medium text-emerald-100">
            {latestFamilyNote.author_name} ({latestFamilyNote.author_relation})
          </span>
        )}
      </button>

      {playError && (
        <p className="rounded-xl bg-[#F2EFE9] p-3 text-center text-base font-bold text-[#141413]">
          {playError}
        </p>
      )}

      {latestFamilyNote && (
        <section className="rounded-2xl border-2 border-[#141413] bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#6B6862]">
            {latestFamilyNote.author_name}
          </p>
          <p className="mt-2 text-xl font-semibold leading-snug text-[#141413]">
            {latestFamilyNote.rendition?.translated_text ?? latestFamilyNote.raw_transcript}
          </p>
        </section>
      )}

      <DocumentScanner
        token={token}
        languageCode={langCode}
        documents={snapshot.documents}
        onSharedThread={fetchSnapshot}
        elderMode
      />
    </main>
  );
}
