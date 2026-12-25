import type { Metadata } from "next";
import { Suspense } from "react";

import { DocumentList } from "@/components/document/document-list";

export const metadata: Metadata = { title: "見積" };

export default function QuotesPage() {
  // 絞り込みの状態を URL から読むので、読み込みの境界を置く
  return (
    <Suspense>
      <DocumentList kind="quote" />
    </Suspense>
  );
}
