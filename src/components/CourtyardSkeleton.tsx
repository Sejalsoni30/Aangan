export function CourtyardSkeleton() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading family courtyard"
      className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10"
    >
      <header className="border-b border-[#E6E2DA] pb-5">
        <div className="flex items-center justify-between">
          <div className="h-4 w-20 animate-pulse rounded bg-[#EBE7DF]" />
          <div className="h-9 w-36 animate-pulse rounded-lg bg-[#EBE7DF]" />
        </div>
        <div className="mt-5 h-7 w-48 animate-pulse rounded bg-[#EBE7DF]" />
        <div className="mt-2 h-3.5 w-32 animate-pulse rounded bg-[#F2EFE9]" />
        <div className="mt-6 flex gap-6">
          <div className="h-4 w-12 animate-pulse rounded bg-[#EBE7DF]" />
          <div className="h-4 w-16 animate-pulse rounded bg-[#F2EFE9]" />
          <div className="h-4 w-12 animate-pulse rounded bg-[#F2EFE9]" />
        </div>
      </header>

      <div className="mt-6 space-y-6">
        <div className="rounded-2xl border border-[#E6E2DA] bg-white p-6">
          <div className="h-3 w-24 animate-pulse rounded bg-[#F2EFE9]" />
          <div className="mt-3 h-7 w-40 animate-pulse rounded bg-[#EBE7DF]" />
          <div className="mt-2 h-4 w-4/5 animate-pulse rounded bg-[#F2EFE9]" />
          <div className="mt-5 space-y-2.5">
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#F2EFE9]" />
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-[#F2EFE9]" />
          </div>
          <div className="mt-5 flex gap-2.5">
            <div className="h-11 w-28 animate-pulse rounded-xl bg-[#EBE7DF]" />
            <div className="h-11 w-28 animate-pulse rounded-xl bg-[#F2EFE9]" />
          </div>
        </div>

        <div className="rounded-2xl border border-[#E6E2DA] bg-white p-5">
          <div className="h-12 w-full animate-pulse rounded-xl bg-[#F2EFE9]" />
        </div>

        <div className="rounded-2xl border border-[#E6E2DA] bg-white p-5 space-y-4">
          <div className="h-4 w-32 animate-pulse rounded bg-[#EBE7DF]" />
          <div className="h-4 w-full animate-pulse rounded bg-[#F2EFE9]" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-[#F2EFE9]" />
        </div>
      </div>
    </main>
  );
}

export function ElderSkeleton() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading elder screen"
      className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-5 bg-[#FAF9F6] px-4 py-6"
    >
      <header className="flex items-center justify-between border-b-2 border-[#141413] pb-4">
        <div className="space-y-2">
          <div className="h-3 w-16 animate-pulse rounded bg-[#EBE7DF]" />
          <div className="h-8 w-36 animate-pulse rounded bg-[#EBE7DF]" />
        </div>
        <div className="h-14 w-24 animate-pulse rounded-2xl bg-[#EBE7DF]" />
      </header>
      <div className="h-6 w-3/4 animate-pulse rounded bg-[#F2EFE9]" />
      <div className="min-h-40 w-full animate-pulse rounded-2xl border-2 border-[#E6E2DA] bg-[#EBE7DF]" />
      <div className="min-h-40 w-full animate-pulse rounded-2xl border-2 border-[#E6E2DA] bg-[#EBE7DF]" />
    </main>
  );
}
