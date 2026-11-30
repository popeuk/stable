import { Suspense } from "react";
import { ParcoursAudit } from "@/components/da/audit-parcours";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ParcoursAudit />
    </Suspense>
  );
}
