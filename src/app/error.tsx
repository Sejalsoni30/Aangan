"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorBoundary({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Aangan route error:", error);
  }, [error]);

  const message =
    error instanceof Error && error.message
      ? error.message
      : "An unexpected hiccup interrupted this family view.";

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 py-16">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6862]">
        Aangan · Recovery
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#141413]">
        Something paused unexpectedly
      </h1>
      <p className="mt-2.5 text-sm leading-relaxed text-[#6B6862]">
        {message}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="h-11 rounded-xl bg-[#C84B24] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#A93B18]"
        >
          Try again
        </button>
        <Link
          href="/"
          className="inline-flex h-11 items-center rounded-xl border border-[#E6E2DA] bg-white px-5 text-xs font-medium text-[#141413] hover:bg-[#F2EFE9]"
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
