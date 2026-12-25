"use client";

import { useSearchParams } from "next/navigation";

import { Fresh } from "@/components/fresh";
import { TemplateEditorLoader } from "@/components/template/template-editor";
import { isKind } from "@/lib/kind";

export function NewTemplate() {
  const params = useSearchParams();
  const from = params.get("from"), kind = params.get("kind");
  return (
    <Fresh id={`${from}:${kind}`}>
      <TemplateEditorLoader from={from} kind={isKind(kind) ? kind : null} />
    </Fresh>
  );
}
