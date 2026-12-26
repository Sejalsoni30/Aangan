import { Suspense } from "react";
import { ElderSkeleton } from "@/components/CourtyardSkeleton";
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
    <Suspense fallback={<ElderSkeleton />}>
      <ElderPageInner params={props.params} />
    </Suspense>
  );
}
