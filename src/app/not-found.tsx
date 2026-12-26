import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 py-16">
      <div className="flex items-center gap-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#C84B24]" />
        <span className="text-xs font-semibold tracking-wide text-[#6B6862]">
          Aangan
        </span>
      </div>

      <h1 className="mt-5 text-2xl font-semibold tracking-tight text-[#141413]">
        Courtyard link not found
      </h1>
      <p className="mt-2.5 text-sm leading-relaxed text-[#6B6862]">
        This private link may have been mistyped or deleted by the family coordinator. Ask your family for an updated invite link or launch a fresh demo courtyard.
      </p>

      <div className="mt-7 flex flex-wrap gap-3">
        <Link
          href="/"
          className="inline-flex h-11 items-center rounded-xl bg-[#C84B24] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#A93B18]"
        >
          Back to Aangan
        </Link>
      </div>
    </main>
  );
}
