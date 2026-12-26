import { LandingWorkspace } from "@/components/LandingWorkspace";

export default function HomePage() {
  return (
    <div className="relative flex flex-1 flex-col overflow-x-clip">
      <div
        aria-hidden="true"
        className="aangan-grid-bg pointer-events-none absolute inset-x-0 top-0 h-[560px] [mask-image:linear-gradient(to_bottom,black_35%,transparent)]"
      />
      <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-8 sm:py-10">
        <LandingWorkspace />
      </main>
    </div>
  );
}
