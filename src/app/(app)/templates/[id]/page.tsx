import type { Metadata } from "next";
import { Suspense } from "react";

import { TemplateEditorLoading } from "@/components/template/template-editor";
import { SavedTemplate } from "./saved-template";

export const metadata: Metadata = { title: "テンプレートの編集" };

export default function TemplatePage() {
  return (
    <Suspense fallback={<TemplateEditorLoading />}>
      <SavedTemplate />
    </Suspense>
  );
}
