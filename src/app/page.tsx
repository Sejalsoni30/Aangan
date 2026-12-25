import { SaarasTestBench } from "@/components/SaarasTestBench";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-8 sm:px-6 sm:py-12">
      <header className="mb-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#E7DFD1] bg-white px-3.5 py-1 text-xs font-semibold tracking-wide text-[#A63F1E] uppercase">
          <span className="h-2 w-2 rounded-full bg-[#C9532D]" />
          Aangan · Step 1 Voice Check
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-[#1C1917] sm:text-4xl">
          Test a family voice note with Saaras v4
        </h1>
        <p className="mt-2 text-base leading-relaxed text-[#57534E]">
          Speak naturally—even mixing Hindi, English, or regional words. Audio
          goes straight to our server route and calls{" "}
          <code className="rounded bg-[#EFE8DA] px-1.5 py-0.5 font-mono text-sm text-[#1C1917]">
            saaras:v4
          </code>{" "}
          without ever exposing your API key to the browser.
        </p>
      </header>

      <SaarasTestBench />
    </main>
  );
}
