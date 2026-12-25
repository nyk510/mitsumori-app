import type { Metadata } from "next";
import { Suspense } from "react";

import { DocumentEditorLoading } from "@/components/document/document-editor";
import { SavedInvoice } from "./saved-invoice";

export const metadata: Metadata = { title: "請求書" };

export default function InvoicePage() {
  return (
    <Suspense fallback={<DocumentEditorLoading />}>
      <SavedInvoice />
    </Suspense>
  );
}
