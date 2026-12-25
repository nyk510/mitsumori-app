import type { Metadata } from "next";
import { Suspense } from "react";

import { DocumentEditorLoading } from "@/components/document/document-editor";
import { NewQuote } from "./new-quote";

export const metadata: Metadata = { title: "新しい見積" };

export default function NewQuotePage() {
  return (
    <Suspense fallback={<DocumentEditorLoading />}>
      <NewQuote />
    </Suspense>
  );
}
