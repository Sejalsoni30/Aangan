import { LandingWorkspace } from "@/components/LandingWorkspace";

export default function HomePage() {
  return (
    <div className="relative flex flex-1 flex-col overflow-x-clip">
      <div
        aria-hidden="true"
        className="aangan-grid-bg pointer-events-none absolute inset-x-0 top-0 h-[680px] [mask-image:radial-gradient(ellipse_85%_75%_at_50%_18%,black_25%,transparent_88%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#141413]/12 to-transparent"
      />
      <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pt-3 pb-8 sm:px-8 sm:pt-4 sm:pb-12">
        <LandingWorkspace />
      </main>
    </div>
  );
}
