import type { Metadata } from "next";

import { TemplateList } from "@/components/template/template-list";

export const metadata: Metadata = { title: "テンプレート" };

export default function TemplatesPage() {
  return <TemplateList />;
}
