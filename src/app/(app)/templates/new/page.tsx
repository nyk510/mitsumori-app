import type { Metadata } from "next";
import { Suspense } from "react";

import { TemplateEditorLoading } from "@/components/template/template-editor";
import { NewTemplate } from "./new-template";

export const metadata: Metadata = { title: "テンプレートを作る" };

export default function NewTemplatePage() {
  return (
    <Suspense fallback={<TemplateEditorLoading />}>
      <NewTemplate />
    </Suspense>
  );
}
