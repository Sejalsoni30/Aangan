"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AANGAN_LANGUAGES, getLanguageDisplayName, type SttMode } from "@/lib/languages";

const MAX_RECORD_SECONDS = 30;
const AUTO_STOP_MS = 29500;

interface SttSuccessResponse {
  transcript: string;
  language_code: string | null;
  language_probability: number | null;
  mode: SttMode;
  model: "saaras:v4";
  request_id: string | null;
  duration_ms: number;
}

interface SttErrorResponse {
  error?: string;
  code?: string;
  retryable?: boolean;
  request_id?: string | null;
}

function pickSupportedRecorderMime(): string | undefined {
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

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mp4")) return "mp4";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  return "webm";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SaarasTestBench() {
  const [status, setStatus] = useState<
    "idle" | "recording" | "transcribing" | "done" | "error"
  >("idle");
  const [languageCode, setLanguageCode] = useState<string>("unknown");
  const [mode, setMode] = useState<SttMode>("codemix");
  const [keytermsText, setKeytermsText] = useState<string>("Nani, Dada");
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<SttSuccessResponse | null>(null);
  const [errorState, setErrorState] = useState<{
    message: string;
    retryable: boolean;
  } | null>(null);
  const [micBlocked, setMicBlocked] = useState<boolean>(false);
  const [typedFallback, setTypedFallback] = useState<string>("");
  const [typedSubmitted, setTypedSubmitted] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const autoStopTimeoutRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  const clearTimers = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (autoStopTimeoutRef.current !== null) {
      window.clearTimeout(autoStopTimeoutRef.current);
      autoStopTimeoutRef.current = null;
    }
  }, []);

  const stopStreamTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      stopStreamTracks();
    };
  }, [clearTimers, stopStreamTracks]);

  useEffect(() => {
    return () => {
      if (audioPreviewUrl) {
        URL.revokeObjectURL(audioPreviewUrl);
      }
    };
  }, [audioPreviewUrl]);

  const submitAudio = useCallback(
    async (fileToSend: File) => {
      setStatus("transcribing");
      setErrorState(null);
      setResult(null);

      try {
        const body = new FormData();
        body.append("file", fileToSend, fileToSend.name);
        body.append("language_code", languageCode);
        body.append("mode", mode);
        if (keytermsText.trim()) {
          body.append("keyterms", keytermsText.trim());
        }

        const res = await fetch("/api/stt", {
          method: "POST",
          body,
        });

        const payload = (await res.json()) as SttSuccessResponse & SttErrorResponse;

        if (!res.ok) {
          setStatus("error");
          setErrorState({
            message:
              payload.error ??
              "Could not transcribe audio right now. Please try again.",
            retryable: payload.retryable ?? res.status >= 500,
          });
          return;
        }

        setResult(payload);
        setStatus("done");
      } catch {
        setStatus("error");
        setErrorState({
          message:
            "Network error while sending audio. Check your connection and tap Retry.",
          retryable: true,
        });
      }
    },
    [keytermsText, languageCode, mode]
  );

  const stopRecording = useCallback(() => {
    clearTimers();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      stopStreamTracks();
    }
  }, [clearTimers, stopStreamTracks]);

  const startRecording = useCallback(async () => {
    setErrorState(null);
    setTypedSubmitted(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicBlocked(true);
      setStatus("error");
      setErrorState({
        message:
          "Voice recording is unavailable in this browser. Upload an audio clip or type your note below.",
        retryable: false,
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      setMicBlocked(false);

      const chosenMime = pickSupportedRecorderMime();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        clearTimers();
        stopStreamTracks();

        const finalMime = recorder.mimeType || chosenMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        if (blob.size === 0) {
          setStatus("error");
          setErrorState({
            message:
              "Recording was empty. Hold or speak for at least one full second and try again.",
            retryable: false,
          });
          return;
        }

        const ext = extensionForMime(finalMime);
        const recordedFile = new File([blob], `aangan-note.${ext}`, {
          type: finalMime,
        });
        const nextUrl = URL.createObjectURL(recordedFile);

        setAudioFile(recordedFile);
        setAudioPreviewUrl(nextUrl);
        void submitAudio(recordedFile);
      };

      recorder.onerror = () => {
        clearTimers();
        stopStreamTracks();
        setStatus("error");
        setErrorState({
          message:
            "Microphone stopped unexpectedly. Please try recording again or upload a clip.",
          retryable: true,
        });
      };

      startedAtRef.current = Date.now();
      setElapsedSeconds(0);
      setStatus("recording");
      recorder.start(250);

      timerIntervalRef.current = window.setInterval(() => {
        const secs = Math.min(
          MAX_RECORD_SECONDS,
          (Date.now() - startedAtRef.current) / 1000
        );
        setElapsedSeconds(secs);
      }, 100);

      autoStopTimeoutRef.current = window.setTimeout(() => {
        stopRecording();
      }, AUTO_STOP_MS);
    } catch (err) {
      clearTimers();
      stopStreamTracks();
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setMicBlocked(true);
        setErrorState({
          message:
            "Microphone permission was denied. You can allow mic access in your browser, upload an audio file, or type your message below.",
          retryable: false,
        });
      } else {
        setErrorState({
          message:
            "Could not access a microphone on this device. Upload an audio clip or type your message below.",
          retryable: false,
        });
      }
      setStatus("error");
    }
  }, [clearTimers, stopRecording, stopStreamTracks, submitAudio]);

  const handleFilePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setTypedSubmitted(null);
    setAudioFile(file);
    setAudioPreviewUrl(URL.createObjectURL(file));
    void submitAudio(file);
    event.target.value = "";
  };

  const handleTypedSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = typedFallback.trim();
    if (!cleaned) return;
    setErrorState(null);
    setTypedSubmitted(cleaned);
  };

  const isRecording = status === "recording";
  const isBusy = status === "transcribing";

  return (
    <div className="space-y-6">
      {/* Primary Recorder Card */}
      <section className="rounded-3xl border border-[#E7DFD1] bg-white p-6 shadow-sm sm:p-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-[#44403C]">
            Spoken language
            <select
              value={languageCode}
              onChange={(e) => setLanguageCode(e.target.value)}
              disabled={isRecording || isBusy}
              className="min-h-12 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3.5 text-base text-[#1C1917] focus:border-[#C9532D] focus:outline-none disabled:opacity-60"
            >
              <option value="unknown">Auto-detect language</option>
              {AANGAN_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label} — {lang.nativeLabel}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-medium text-[#44403C]">
            Transcript mode
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as SttMode)}
              disabled={isRecording || isBusy}
              className="min-h-12 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3.5 text-base text-[#1C1917] focus:border-[#C9532D] focus:outline-none disabled:opacity-60"
            >
              <option value="codemix">Code-mixed (Indic + English)</option>
              <option value="transcribe">Native script only</option>
              <option value="translate">Translate speech to English</option>
            </select>
          </label>
        </div>

        <label className="mt-4 flex flex-col gap-1.5 text-sm font-medium text-[#44403C]">
          Family names / keyterms (optional, improves Saaras v4 accuracy)
          <input
            type="text"
            value={keytermsText}
            onChange={(e) => setKeytermsText(e.target.value)}
            disabled={isRecording || isBusy}
            placeholder="e.g. Nani, Dadi, Dr. Sharma"
            className="min-h-11 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-3.5 text-base text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#C9532D] focus:outline-none disabled:opacity-60"
          />
        </label>

        {/* Huge tactile record button */}
        <div className="mt-8 flex flex-col items-center justify-center gap-4 text-center">
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isBusy}
            aria-pressed={isRecording}
            className={`relative flex h-32 w-32 flex-col items-center justify-center rounded-full text-white shadow-lg transition-transform active:scale-95 focus:outline-none focus:ring-4 focus:ring-[#C9532D]/30 disabled:cursor-not-allowed disabled:opacity-60 ${
              isRecording
                ? "bg-[#B91C1C] hover:bg-[#991B1B]"
                : "bg-[#C9532D] hover:bg-[#A63F1E]"
            }`}
          >
            {isRecording ? (
              <>
                <span className="h-7 w-7 rounded-md bg-white" />
                <span className="mt-2 text-sm font-semibold tracking-wide">
                  Stop
                </span>
              </>
            ) : (
              <>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-9 w-9 fill-current"
                >
                  <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z" />
                </svg>
                <span className="mt-1.5 text-sm font-semibold tracking-wide">
                  {isBusy ? "Working…" : "Record"}
                </span>
              </>
            )}
          </button>

          <div className="min-h-6 text-sm font-medium text-[#57534E]">
            {isRecording ? (
              <span className="inline-flex items-center gap-2 text-[#B91C1C]">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#B91C1C]" />
                Recording… {elapsedSeconds.toFixed(1)}s / {MAX_RECORD_SECONDS}s
                (tap Stop when done)
              </span>
            ) : isBusy ? (
              <span>Transcribing with Saaras v4…</span>
            ) : (
              <span>Tap to record up to 30 seconds in any Indian language</span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[#D6CEC0] bg-[#FAF6EE] px-4 py-2 text-sm font-medium text-[#292524] transition-colors hover:border-[#C9532D]">
              <span>Or upload audio clip</span>
              <input
                type="file"
                accept="audio/*,.webm,.mp4,.m4a,.wav,.mp3,.ogg"
                onChange={handleFilePick}
                disabled={isRecording || isBusy}
                className="sr-only"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Audio Preview */}
      {audioPreviewUrl && audioFile && (
        <section className="rounded-2xl border border-[#E7DFD1] bg-white p-5 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#78716C]">
            <span>
              Clip: {audioFile.name} ({audioFile.type || "audio"} ·{" "}
              {formatBytes(audioFile.size)})
            </span>
            {!isBusy && !isRecording && (
              <button
                type="button"
                onClick={() => void submitAudio(audioFile)}
                className="rounded-full bg-[#FAF6EE] px-3 py-1 text-[#A63F1E] ring-1 ring-[#D6CEC0] hover:bg-[#F3ECE0]"
              >
                Re-run Saaras v4
              </button>
            )}
          </div>
          <audio controls src={audioPreviewUrl} className="w-full" />
        </section>
      )}

      {/* Error State */}
      {errorState && (
        <section
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold">Could not transcribe</h2>
              <p className="mt-1 text-sm leading-relaxed text-red-800">
                {errorState.message}
              </p>
            </div>
            {errorState.retryable && audioFile && (
              <button
                type="button"
                onClick={() => void submitAudio(audioFile)}
                className="min-h-11 shrink-0 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
              >
                Retry
              </button>
            )}
          </div>
        </section>
      )}

      {/* Transcript Result */}
      {result && (
        <section
          aria-live="polite"
          className="rounded-3xl border border-[#CBE2D1] bg-[#F3FAF5] p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-[#1D6F42] px-3 py-1 text-xs font-semibold text-white">
              Saaras v4 transcript
            </span>
            <span className="text-xs font-medium text-[#3F624D]">
              {getLanguageDisplayName(result.language_code)}
              {result.language_probability !== null
                ? ` · ${Math.round(result.language_probability * 100)}% confidence`
                : ""}
              {" · "}
              {result.duration_ms} ms
            </span>
          </div>

          <p className="mt-4 text-xl font-medium leading-relaxed text-[#14281D]">
            {result.transcript || "(No speech detected in clip)"}
          </p>

          <div className="mt-4 flex flex-wrap gap-4 text-xs text-[#4D6B58]">
            <span>Model: {result.model}</span>
            <span>Mode: {result.mode}</span>
            {result.request_id && <span>Request ID: {result.request_id}</span>}
          </div>
        </section>
      )}

      {/* Mic-Denied / Typed Fallback */}
      <section className="rounded-2xl border border-[#E7DFD1] bg-white/80 p-5">
        <h2 className="text-sm font-semibold text-[#44403C]">
          {micBlocked
            ? "Microphone blocked — type your family note instead"
            : "Prefer typing or testing without a microphone?"}
        </h2>
        <form onSubmit={handleTypedSubmit} className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={typedFallback}
            onChange={(e) => setTypedFallback(e.target.value)}
            placeholder="e.g. Nani ko kal doctor ke paas jaana hai at 10am"
            className="min-h-12 flex-1 rounded-xl border border-[#D6CEC0] bg-[#FAF6EE] px-4 text-base text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#C9532D] focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-12 rounded-xl border border-[#C9532D] px-5 text-sm font-semibold text-[#C9532D] transition-colors hover:bg-[#C9532D] hover:text-white"
          >
            Preview typed note
          </button>
        </form>
        {typedSubmitted && (
          <p className="mt-3 rounded-xl bg-[#FAF6EE] px-4 py-3 text-sm text-[#292524]">
            Typed fallback note ready: <span className="font-medium">{typedSubmitted}</span>
          </p>
        )}
      </section>
    </div>
  );
}
