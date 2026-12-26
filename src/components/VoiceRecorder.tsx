"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MicIcon, StopIcon } from "@/components/Icons";
import { getUiStrings } from "@/lib/i18n/strings";
import { AANGAN_LANGUAGES } from "@/lib/languages";

const MAX_RECORD_SECONDS = 30;
const AUTO_STOP_MS = 29500;
const METER_BARS = 14;

export function pickSupportedRecorderMime(): string | undefined {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

export function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mp4")) return "mp4";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  return "webm";
}

interface VoiceRecorderProps {
  token: string;
  defaultLanguage: string;
  onSubmitted: () => void | Promise<void>;
}

export function VoiceRecorder({
  token,
  defaultLanguage,
  onSubmitted,
}: VoiceRecorderProps) {
  const ui = getUiStrings(defaultLanguage);
  const [languageOverride, setLanguageOverride] = useState<string | null>(null);
  const languageCode = languageOverride ?? defaultLanguage;
  const [status, setStatus] = useState<"idle" | "recording" | "uploading" | "error">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(METER_BARS).fill(0.18));
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [lastDuration, setLastDuration] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [typedNote, setTypedNote] = useState("");
  const [showTextInput, setShowTextInput] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const stopTimeoutRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (stopTimeoutRef.current !== null) {
      window.clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setLevels(Array(METER_BARS).fill(0.18));
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      stopTracks();
    };
  }, [clearTimers, stopTracks]);

  const sendPayload = useCallback(
    async (opts: { file?: File; duration?: number; text?: string }) => {
      setStatus("uploading");
      setErrorMessage(null);

      try {
        const body = new FormData();
        body.append("token", token);
        body.append("language_code", languageCode);

        if (opts.file) {
          body.append("file", opts.file, opts.file.name);
          if (opts.duration) {
            body.append("duration_seconds", String(Math.round(opts.duration)));
          }
        } else if (opts.text) {
          body.append("text", opts.text);
        }

        const res = await fetch("/api/notes", { method: "POST", body });
        const payload = (await res.json()) as { error?: string };

        if (!res.ok) {
          setStatus("error");
          setErrorMessage(payload.error ?? "Could not send your note. Please try again.");
          return;
        }

        setLastFile(null);
        setTypedNote("");
        setStatus("idle");
        await onSubmitted();
      } catch {
        setStatus("error");
        setErrorMessage("Network hiccup while sending note. Tap Retry to send again.");
      }
    },
    [languageCode, onSubmitted, token]
  );

  const stopRecording = useCallback(() => {
    clearTimers();
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      stopTracks();
    }
  }, [clearTimers, stopTracks]);

  const startMeter = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const step = () => {
        analyser.getByteFrequencyData(data);
        const nextBars: number[] = [];
        for (let i = 0; i < METER_BARS; i++) {
          const val = data[i + 1] ?? data[i] ?? 0;
          nextBars.push(Math.max(0.16, Math.min(1, val / 170)));
        }
        setLevels(nextBars);
        rafRef.current = window.requestAnimationFrame(step);
      };
      rafRef.current = window.requestAnimationFrame(step);
    } catch {
      // Fallback safely to static indicator if browser disables AudioContext
    }
  }, []);

  const startRecording = useCallback(async () => {
    setErrorMessage(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicDenied(true);
      setShowTextInput(true);
      setStatus("error");
      setErrorMessage("Microphone unavailable in this browser. Type your message below.");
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
      recorderRef.current = rec;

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
          setStatus("error");
          setErrorMessage("Recording was empty. Speak for at least a second and try again.");
          return;
        }

        const ext = extensionForMime(finalMime);
        const file = new File([blob], `family-note.${ext}`, { type: finalMime });
        setLastFile(file);
        setLastDuration(duration);
        void sendPayload({ file, duration });
      };

      startedAtRef.current = Date.now();
      setElapsed(0);
      setStatus("recording");
      startMeter(stream);
      rec.start(250);

      timerRef.current = window.setInterval(() => {
        setElapsed(
          Math.min(MAX_RECORD_SECONDS, (Date.now() - startedAtRef.current) / 1000)
        );
      }, 100);
      stopTimeoutRef.current = window.setTimeout(stopRecording, AUTO_STOP_MS);
    } catch {
      clearTimers();
      stopTracks();
      setMicDenied(true);
      setShowTextInput(true);
      setStatus("error");
      setErrorMessage(ui.micDeniedHint);
    }
  }, [clearTimers, sendPayload, startMeter, stopRecording, stopTracks, ui.micDeniedHint]);

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = typedNote.trim();
    if (!clean) return;
    await sendPayload({ text: clean });
  };

  const isRecording = status === "recording";
  const isBusy = status === "uploading";
  const pct = Math.min(100, (elapsed / MAX_RECORD_SECONDS) * 100);

  return (
    <div className="rounded-2xl border border-[#E6E2DA] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-medium text-[#6B6862]">
          <span
            className={`h-2 w-2 rounded-full ${
              isRecording ? "animate-pulse bg-[#B91C1C]" : "bg-[#C84B24]"
            }`}
          />
          <span className="tabular-nums">
            {isRecording
              ? `${elapsed.toFixed(1)}s / ${MAX_RECORD_SECONDS}s`
              : isBusy
                ? ui.loadingLabel
                : "Voice note · 30s max"}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <select
            aria-label="Spoken language"
            value={languageCode}
            onChange={(e) => setLanguageOverride(e.target.value)}
            disabled={isRecording || isBusy}
            className="h-8 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-2.5 text-xs font-medium text-[#141413] focus:border-[#C84B24] focus:outline-none"
          >
            {AANGAN_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label} ({lang.nativeLabel})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowTextInput((v) => !v)}
            className="text-xs font-medium text-[#6B6862] underline-offset-4 hover:text-[#141413] hover:underline"
          >
            {showTextInput ? "Hide keyboard" : "Type instead"}
          </button>
        </div>
      </div>

      {isRecording && (
        <div className="mt-4 space-y-2">
          <div
            aria-hidden="true"
            className="flex h-7 items-center justify-center gap-1"
          >
            {levels.map((level, idx) => (
              <span
                key={idx}
                className="w-1 rounded-full bg-[#C84B24] transition-[height] duration-75"
                style={{ height: `${Math.round(level * 24)}px` }}
              />
            ))}
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-[#F2EFE9]">
            <div
              className="h-full rounded-full bg-[#B91C1C] transition-[width] duration-100"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={isRecording ? stopRecording : startRecording}
        disabled={isBusy}
        className={`mt-4 flex min-h-13 w-full items-center justify-center gap-2.5 rounded-xl px-5 text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
          isRecording
            ? "bg-[#B91C1C] hover:bg-[#991B1B]"
            : "bg-[#C84B24] hover:bg-[#A93B18]"
        }`}
      >
        {isRecording ? <StopIcon className="h-4 w-4" /> : <MicIcon className="h-4 w-4" />}
        <span>
          {isRecording ? ui.stopButton : isBusy ? ui.loadingLabel : ui.recordButton}
        </span>
      </button>

      {errorMessage && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
        >
          <span>{errorMessage}</span>
          {lastFile && (
            <button
              type="button"
              onClick={() => void sendPayload({ file: lastFile, duration: lastDuration })}
              className="rounded-lg bg-red-700 px-2.5 py-1 font-semibold text-white hover:bg-red-800"
            >
              {ui.retryLabel}
            </button>
          )}
        </div>
      )}

      {(showTextInput || micDenied) && (
        <form onSubmit={handleTextSubmit} className="mt-3 flex gap-2">
          <input
            type="text"
            value={typedNote}
            onChange={(e) => setTypedNote(e.target.value)}
            disabled={isBusy || isRecording}
            placeholder={micDenied ? ui.micDeniedHint : ui.typeInsteadLabel}
            className="h-10 flex-1 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-sm text-[#141413] placeholder:text-[#9C978E] focus:border-[#C84B24] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isBusy || isRecording || !typedNote.trim()}
            className="h-10 rounded-xl border border-[#E6E2DA] bg-white px-4 text-xs font-semibold text-[#141413] hover:bg-[#F2EFE9] disabled:opacity-40"
          >
            {ui.sendTextNote}
          </button>
        </form>
      )}
    </div>
  );
}
