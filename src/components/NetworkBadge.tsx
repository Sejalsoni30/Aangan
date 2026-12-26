"use client";

import { useSyncExternalStore } from "react";

function subscribeOnlineStatus(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

interface NetworkBadgeProps {
  compact?: boolean;
}

export function NetworkBadge({ compact = false }: NetworkBadgeProps) {
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );

  if (!isOnline) {
    return (
      <span
        role="status"
        title="Offline mode active. Cached PWA screens and downloaded family audio remain available."
        className="inline-flex items-center gap-1.5 rounded-full border border-[#F0D6C9] bg-[#FDF8F5] px-2.5 py-0.5 text-[11px] font-medium text-[#C84B24]"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#C84B24]" />
        <span>Offline · Cached PWA</span>
      </span>
    );
  }

  return (
    <span
      role="status"
      title="Low-bandwidth PWA: small compressed voice clips (~18 KB) and cached audio work smoothly on slow 2G/3G networks across India."
      className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E2DA] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#6B6862]"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[#1E6B43]" />
      <span>{compact ? "2G/3G PWA" : "Low-bandwidth PWA · ~18 KB clips"}</span>
    </span>
  );
}
