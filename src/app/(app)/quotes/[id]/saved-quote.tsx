"use client";

import { useParams } from "next/navigation";

import { DocumentEditor } from "@/components/document/document-editor";
import { Fresh } from "@/components/fresh";

export function SavedQuote() {
  const { id } = useParams<{ id: string }>();
  return <Fresh id={id}><DocumentEditor kind="quote" docId={id} /></Fresh>;
}
