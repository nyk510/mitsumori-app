// 見本のテンプレート。だれでも使えて、変更はできない (写しを作って編集する)。
import type { Kind } from "../kind";
import { parseLayout, type Layout } from "../layout";
import invoiceWithholding from "./sample-invoice-withholding.json";
import invoice from "./sample-invoice.json";
import standard from "./sample-standard.json";
import works from "./sample-works.json";

export type BuiltinTemplate = { id: string; kind: Kind; name: string; layout: Layout; builtin: true };

const sample = (id: string, kind: Kind, t: { name: string; layout: unknown }): BuiltinTemplate =>
  ({ id, kind, name: t.name, layout: parseLayout(t.layout), builtin: true });

export const BUILTIN: BuiltinTemplate[] = [
  sample("sample-standard", "quote", standard),
  sample("sample-works", "quote", works),
  sample("sample-invoice", "invoice", invoice),
  sample("sample-invoice-withholding", "invoice", invoiceWithholding),
];

export const isBuiltin = (id: string) => id.startsWith("sample-");
