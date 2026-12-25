"use client";

import { useSearchParams } from "next/navigation";

import { DocumentEditor } from "@/components/document/document-editor";
import { Fresh } from "@/components/fresh";

export function NewInvoice() {
  const params = useSearchParams();
  const copy = params.get("copy"), quote = params.get("quote"), template = params.get("template"), customer = params.get("customer");
  // この画面に来るたび、また写す元・もとの見積・テンプレート・宛先が変わるたびに、入力を作り直す
  return (
    <Fresh id={`${copy}:${quote}:${template}:${customer}`}>
      <DocumentEditor kind="invoice" copyFrom={copy} fromQuote={quote} templateParam={template} customerParam={customer} />
    </Fresh>
  );
}
