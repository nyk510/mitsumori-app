import type { Metadata } from "next";
import { Suspense } from "react";

import { DocumentEditorLoading } from "@/components/document/document-editor";
import { NewInvoice } from "./new-invoice";

export const metadata: Metadata = { title: "新しい請求書" };

export default function NewInvoicePage() {
  return (
    <Suspense fallback={<DocumentEditorLoading />}>
      <NewInvoice />
    </Suspense>
  );
}
