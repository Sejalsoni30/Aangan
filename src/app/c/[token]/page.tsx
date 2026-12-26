import { Suspense } from "react";
import { CourtyardClient } from "@/components/CourtyardClient";
import { CourtyardSkeleton } from "@/components/CourtyardSkeleton";

async function CoordinatorPageInner({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <CourtyardClient token={token} mode="coordinator" />;
}

export default function CoordinatorPage(props: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<CourtyardSkeleton />}>
      <CoordinatorPageInner params={props.params} />
    </Suspense>
  );
}
