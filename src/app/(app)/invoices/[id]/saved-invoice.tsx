"use client";

import { useParams } from "next/navigation";

import { DocumentEditor } from "@/components/document/document-editor";
import { Fresh } from "@/components/fresh";

export function SavedInvoice() {
  const { id } = useParams<{ id: string }>();
  return <Fresh id={id}><DocumentEditor kind="invoice" docId={id} /></Fresh>;
}
