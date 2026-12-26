import { Suspense } from "react";
import { CourtyardClient } from "@/components/CourtyardClient";
import { CourtyardSkeleton } from "@/components/CourtyardSkeleton";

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
    <Suspense fallback={<CourtyardSkeleton />}>
      <MemberPageInner params={props.params} />
    </Suspense>
  );
}
