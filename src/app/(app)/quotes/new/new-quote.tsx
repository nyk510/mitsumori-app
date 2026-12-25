"use client";

import { useSearchParams } from "next/navigation";

import { DocumentEditor } from "@/components/document/document-editor";
import { Fresh } from "@/components/fresh";

export function NewQuote() {
  const params = useSearchParams();
  const copy = params.get("copy"), template = params.get("template"), customer = params.get("customer");
  // この画面に来るたび、また写す元・テンプレート・宛先が変わるたびに、入力を作り直す
  return (
    <Fresh id={`${copy}:${template}:${customer}`}>
      <DocumentEditor kind="quote" copyFrom={copy} templateParam={template} customerParam={customer} />
    </Fresh>
  );
}
