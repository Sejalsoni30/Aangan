"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MicIcon, StopIcon } from "@/components/Icons";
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
      for (const track of mediaStreamRef.current.getTracks()) track.stop();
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
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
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
        if (keytermsText.trim()) body.append("keyterms", keytermsText.trim());

        const res = await fetch("/api/stt", { method: "POST", body });
        const payload = (await res.json()) as SttSuccessResponse & SttErrorResponse;

        if (!res.ok) {
          setStatus("error");
          setErrorState({
            message: payload.error ?? "Could not transcribe audio right now.",
            retryable: payload.retryable ?? res.status >= 500,
          });
          return;
        }

        setResult(payload);
        setStatus("done");
      } catch {
        setStatus("error");
        setErrorState({
          message: "Network error while sending audio. Retry below.",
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
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setStatus("error");
      setErrorState({
        message: "Voice recording is unavailable here. Upload an audio clip instead.",
        retryable: false,
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const chosenMime = pickSupportedRecorderMime();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        clearTimers();
        stopStreamTracks();
        const finalMime = recorder.mimeType || chosenMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        if (blob.size === 0) {
          setStatus("error");
          setErrorState({ message: "Recording was empty.", retryable: false });
          return;
        }

        const ext = extensionForMime(finalMime);
        const recordedFile = new File([blob], `aangan-note.${ext}`, {
          type: finalMime,
        });
        setAudioFile(recordedFile);
        setAudioPreviewUrl(URL.createObjectURL(recordedFile));
        void submitAudio(recordedFile);
      };

      startedAtRef.current = Date.now();
      setElapsedSeconds(0);
      setStatus("recording");
      recorder.start(250);

      timerIntervalRef.current = window.setInterval(() => {
        setElapsedSeconds(
          Math.min(MAX_RECORD_SECONDS, (Date.now() - startedAtRef.current) / 1000)
        );
      }, 100);
      autoStopTimeoutRef.current = window.setTimeout(stopRecording, AUTO_STOP_MS);
    } catch {
      clearTimers();
      stopStreamTracks();
      setStatus("error");
      setErrorState({
        message: "Microphone permission denied. Upload an audio clip instead.",
        retryable: false,
      });
    }
  }, [clearTimers, stopRecording, stopStreamTracks, submitAudio]);

  const handleFilePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setAudioFile(file);
    setAudioPreviewUrl(URL.createObjectURL(file));
    void submitAudio(file);
    event.target.value = "";
  };

  const isRecording = status === "recording";
  const isBusy = status === "transcribing";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <select
          aria-label="Language"
          value={languageCode}
          onChange={(e) => setLanguageCode(e.target.value)}
          disabled={isRecording || isBusy}
          className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-xs font-medium text-[#141413]"
        >
          <option value="unknown">Auto-detect</option>
          {AANGAN_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.label} ({lang.nativeLabel})
            </option>
          ))}
        </select>

        <select
          aria-label="Mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as SttMode)}
          disabled={isRecording || isBusy}
          className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-xs font-medium text-[#141413]"
        >
          <option value="codemix">Code-mixed</option>
          <option value="transcribe">Native script</option>
          <option value="translate">To English</option>
        </select>

        <input
          type="text"
          value={keytermsText}
          onChange={(e) => setKeytermsText(e.target.value)}
          disabled={isRecording || isBusy}
          placeholder="Keyterms (Nani, Dada)"
          className="h-10 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] px-3 text-xs text-[#141413]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={isRecording ? stopRecording : startRecording}
          disabled={isBusy}
          className={`inline-flex h-11 items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white transition-colors disabled:opacity-50 ${
            isRecording
              ? "bg-[#B91C1C]"
              : "bg-[#C84B24] hover:bg-[#A93B18]"
          }`}
        >
          {isRecording ? <StopIcon className="h-3.5 w-3.5" /> : <MicIcon className="h-3.5 w-3.5" />}
          <span>
            {isRecording
              ? `Stop (${elapsedSeconds.toFixed(1)}s)`
              : isBusy
                ? "Transcribing…"
                : "Record 30s test"}
          </span>
        </button>

        <label className="inline-flex h-11 cursor-pointer items-center rounded-xl border border-[#E6E2DA] px-4 text-xs font-medium text-[#141413] hover:bg-[#F2EFE9]">
          <span>Upload clip</span>
          <input
            type="file"
            accept="audio/*,.webm,.mp4,.m4a,.wav,.mp3,.ogg"
            onChange={handleFilePick}
            disabled={isRecording || isBusy}
            className="sr-only"
          />
        </label>
      </div>

      {audioPreviewUrl && (
        <audio controls src={audioPreviewUrl} className="h-10 w-full" />
      )}

      {errorState && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
          <span>{errorState.message}</span>
          {errorState.retryable && audioFile && (
            <button
              type="button"
              onClick={() => void submitAudio(audioFile)}
              className="font-semibold underline"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {result && (
        <div className="rounded-xl border border-[#CBE2D1] bg-[#F3FAF5] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1E6B43]">
            Saaras v4 · {getLanguageDisplayName(result.language_code)} · {result.duration_ms} ms
          </p>
          <p className="mt-1.5 text-sm font-medium text-[#14281D]">
            {result.transcript || "(No speech detected)"}
          </p>
        </div>
      )}
    </div>
  );
}
