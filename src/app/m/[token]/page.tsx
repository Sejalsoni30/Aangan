import { Suspense } from "react";
import { CourtyardClient } from "@/components/CourtyardClient";

async function MemberPageInner({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <CourtyardClient token={token} mode="member" />;
}

export default function MemberPage(props: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex max-w-3xl flex-1 items-center justify-center px-4">
          <p className="text-base font-medium text-[#57534E]">Loading family courtyard…</p>
        </main>
      }
    >
      <MemberPageInner params={props.params} />
    </Suspense>
  );
}
