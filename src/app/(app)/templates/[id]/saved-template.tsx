"use client";

import { useParams } from "next/navigation";

import { Fresh } from "@/components/fresh";
import { TemplateEditorLoader } from "@/components/template/template-editor";

export function SavedTemplate() {
  const { id } = useParams<{ id: string }>();
  return <Fresh id={id}><TemplateEditorLoader templateId={id} /></Fresh>;
}
