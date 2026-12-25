import type { Metadata } from "next";
import { Suspense } from "react";

import { DocumentEditorLoading } from "@/components/document/document-editor";
import { SavedQuote } from "./saved-quote";

export const metadata: Metadata = { title: "見積" };

export default function QuotePage() {
  return (
    <Suspense fallback={<DocumentEditorLoading />}>
      <SavedQuote />
    </Suspense>
  );
}
