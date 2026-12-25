import type { Metadata } from "next";
import { Suspense } from "react";

import { DocumentList } from "@/components/document/document-list";

export const metadata: Metadata = { title: "請求書" };

export default function InvoicesPage() {
  // 絞り込みの状態を URL から読むので、読み込みの境界を置く
  return (
    <Suspense>
      <DocumentList kind="invoice" />
    </Suspense>
  );
}
