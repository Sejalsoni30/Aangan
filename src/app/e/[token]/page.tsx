import { Suspense } from "react";
import { ElderView } from "@/components/ElderView";

async function ElderPageInner({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <ElderView token={token} />;
}

export default function ElderPage(props: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-lg items-center justify-center bg-[#FFFDF9] px-5">
          <p className="text-2xl font-bold text-[#14110F]">Loading…</p>
        </main>
      }
    >
      <ElderPageInner params={props.params} />
    </Suspense>
  );
}
