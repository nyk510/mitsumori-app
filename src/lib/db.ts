// テンプレート・見積・請求書・自社情報・取引先の読み書き。ブラウザーから Supabase に直接つなぐ。
// どの表も RLS で「ログインしている本人の行だけ」に限られる (supabase/migrations を参照)。
import type { PostgrestError } from "@supabase/supabase-js";

import { BUILTIN, isBuiltin } from "./builtin";
import { layoutSchema, parseLayout, parseTemplateName, type Layout } from "./layout";
import { companySchema, customerSchema, emptyCompany, parseWith, type Company, type Customer, type CustomerInput } from "./party";
import { contentSchema, summarize, type QuoteContent } from "./document";
import { isKind, isStatus, KIND, type Kind, type Status } from "./kind";
import { createClient } from "./supabase/client";

export type Template = { id: string; kind: Kind; name: string; builtin: boolean; layout: Layout; updated_at: string | null };
export type TemplateSummary = Omit<Template, "layout">;
/** 見積と請求書を、同じ形で扱う。見積では、源泉徴収税は 0、請求金額は合計と同じ。 */
export type DocSummary = {
  id: string;
  kind: Kind;
  template_id: string;
  number: string;
  customer: string;
  subject: string;
  issued_on: string | null;
  /** 見積は有効期限、請求書は支払期限。 */
  due_on: string | null;
  subtotal: number;
  tax: number;
  total: number;
  withholding: number;
  /** 相手に払ってもらう額 (合計 − 源泉徴収税)。 */
  amount: number;
  status: Status;
  paid_on: string | null;
  /** 請求書のもとになった見積。 */
  quote_id: string | null;
  created_at: string;
  updated_at: string;
};
export type Doc = DocSummary & { content: QuoteContent };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABLE = { quote: "quotes", invoice: "invoices" } as const;
// 表ごとに違う列の名前を、DocSummary の名前にそろえて読む
const DOC_COLUMNS: Record<Kind, string> = {
  quote: "id, template_id, number:quote_number, customer, subject, issued_on, due_on:valid_until, total, status, created_at, updated_at",
  invoice: "id, template_id, number:invoice_number, customer, subject, issued_on, due_on, subtotal, tax, total, withholding, amount:amount_due, status, paid_on, quote_id, created_at, updated_at",
};
type DocRow = Partial<DocSummary> & Pick<DocSummary, "id" | "template_id" | "number" | "customer" | "subject" | "issued_on" | "due_on" | "created_at" | "updated_at">;
const toSummary = (kind: Kind, row: DocRow): DocSummary => {
  const total = Number(row.total ?? 0);
  return {
    id: row.id, kind, template_id: row.template_id, number: row.number, customer: row.customer, subject: row.subject,
    issued_on: row.issued_on, due_on: row.due_on, total,
    subtotal: Number(row.subtotal ?? 0), tax: Number(row.tax ?? 0), withholding: Number(row.withholding ?? 0), amount: Number(row.amount ?? total),
    status: isStatus(kind, row.status) ? row.status : "draft", paid_on: row.paid_on ?? null, quote_id: row.quote_id ?? null,
    created_at: row.created_at, updated_at: row.updated_at,
  };
};

function fail(error: PostgrestError | Error): never {
  const code = "code" in error ? error.code : "";
  if (code === "PGRST301" || code === "PGRST303" || code === "42501") {
    throw new Error("ログインの有効期限が切れました。もう一度ログインしてください。");
  }
  if (/fetch|network/i.test(error.message)) throw new Error("サーバーに接続できません。通信の状態を確認してください。");
  throw new Error(`処理に失敗しました。${code ? ` (${code})` : ""}`);
}

async function run<T>(query: PromiseLike<{ data: T; error: PostgrestError | null }>): Promise<T> {
  let result;
  try {
    result = await query;
  } catch (e) {
    fail(e as Error);
  }
  if (result.error) fail(result.error);
  return result.data;
}

// --- テンプレート ---
const kindOf = (value: unknown): Kind => (isKind(value) ? value : "quote");

/** 自分のテンプレート (名前順) のあとに見本を並べる。 */
export async function listTemplates(): Promise<Template[]> {
  const rows = await run(createClient().from("templates").select("id, kind, name, layout, updated_at").order("name"));
  const mine = (rows ?? []).flatMap(r => {
    const layout = layoutSchema.safeParse(r.layout);
    return layout.success
      ? [{ id: r.id as string, kind: kindOf(r.kind), name: r.name as string, builtin: false, layout: layout.data, updated_at: r.updated_at as string }]
      : [];
  });
  return [...mine, ...BUILTIN.map(t => ({ ...t, updated_at: null }))];
}

/** kind を渡すと、その種類の書類に使えるテンプレートだけを返す。 */
export async function listTemplateNames(kind?: Kind): Promise<TemplateSummary[]> {
  const rows = await run(createClient().from("templates").select("id, kind, name, updated_at").order("name"));
  return [
    ...(rows ?? []).map(r => ({ id: r.id as string, kind: kindOf(r.kind), name: r.name as string, builtin: false, updated_at: r.updated_at as string })),
    ...BUILTIN.map(t => ({ id: t.id, kind: t.kind, name: t.name, builtin: true, updated_at: null })),
  ].filter(t => !kind || t.kind === kind);
}

export async function getTemplate(id: string): Promise<Template | null> {
  if (isBuiltin(id)) {
    const found = BUILTIN.find(t => t.id === id);
    return found ? { ...found, updated_at: null } : null;
  }
  if (!UUID.test(id)) return null;
  const row = await run(createClient().from("templates").select("id, kind, name, layout, updated_at").eq("id", id).maybeSingle());
  if (!row) return null;
  return { id: row.id, kind: kindOf(row.kind), name: row.name, builtin: false, layout: parseLayout(row.layout), updated_at: row.updated_at };
}

/** id があれば上書き、なければ新しく作る。保存した id を返す。 */
export async function saveTemplate(template: { id?: string | null; kind: Kind; name: string; layout: Layout }): Promise<string> {
  const values = { kind: template.kind, name: parseTemplateName(template.name), layout: parseLayout(template.layout) };
  if (JSON.stringify(values.layout).length > 4_000_000) throw new Error("画像が多すぎて保存できません。画像を減らすか、小さくしてください。");
  const table = createClient().from("templates");
  if (template.id) {
    const row = await run(table.update(values).eq("id", template.id).select("id").maybeSingle());
    if (!row) throw new Error("テンプレートが見つかりません。削除された可能性があります。");
    return row.id;
  }
  const row = await run(table.insert(values).select("id").single());
  return row!.id;
}

export async function deleteTemplate(id: string): Promise<void> {
  await run(createClient().from("templates").delete().eq("id", id));
}

// --- 見積・請求書 ---
/** 日付の新しい順 (日付のないものが先頭)。content (明細など) は含めない。 */
export async function listDocuments(kind: Kind): Promise<DocSummary[]> {
  const rows = await run(
    createClient().from(TABLE[kind]).select(DOC_COLUMNS[kind])
      .order("issued_on", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false }).limit(1000),
  );
  return ((rows ?? []) as unknown as DocRow[]).map(r => toSummary(kind, r));
}

/** 新しく作った順の、番号と日付。次の番号を決めるのに使う。 */
export async function listNumbers(kind: Kind): Promise<{ number: string; issued_on: string | null }[]> {
  const rows = await run(
    createClient().from(TABLE[kind]).select(`number:${kind === "quote" ? "quote_number" : "invoice_number"}, issued_on`)
      .order("created_at", { ascending: false }).limit(300),
  );
  return (rows ?? []) as unknown as { number: string; issued_on: string | null }[];
}

export async function getDocument(kind: Kind, id: string): Promise<Doc | null> {
  if (!UUID.test(id)) return null;
  const row = await run(createClient().from(TABLE[kind]).select(`${DOC_COLUMNS[kind]}, content`).eq("id", id).maybeSingle());
  if (!row) return null;
  const content = contentSchema.safeParse((row as unknown as { content: unknown }).content);
  if (!content.success) throw new Error(`この${KIND[kind].name}の内容を読み込めませんでした。`);
  return { ...toSummary(kind, row as unknown as DocRow), content: content.data };
}

export type DocInput = {
  id?: string | null;
  kind: Kind;
  template_id: string;
  content: QuoteContent;
  status: Status;
  paid_on?: string | null;
  quote_id?: string | null;
  subtotal: number; tax: number; total: number; withholding: number; amount: number;
};

/** id があれば上書き、なければ新しく作る。保存した id を返す。 */
export async function saveDocument(doc: DocInput): Promise<string> {
  const { number, customer, subject, issued_on, due_on } = summarize(doc.kind, doc.content);
  const common = { template_id: doc.template_id, content: doc.content, customer, subject, issued_on, total: doc.total, status: doc.status };
  const values: Record<string, unknown> = doc.kind === "quote"
    ? { ...common, quote_number: number, valid_until: due_on }
    : {
      ...common, invoice_number: number, due_on, subtotal: doc.subtotal, tax: doc.tax, withholding: doc.withholding, amount_due: doc.amount,
      paid_on: doc.status === "paid" ? doc.paid_on ?? null : null, quote_id: doc.quote_id ?? null,
    };
  const table = createClient().from(TABLE[doc.kind]);
  if (doc.id) {
    const row = await run(table.update(values).eq("id", doc.id).select("id").maybeSingle());
    if (!row) throw new Error(`この${KIND[doc.kind].name}が見つかりません。削除された可能性があります。`);
    return row.id;
  }
  const row = await run(table.insert(values).select("id").single());
  return row!.id;
}

/** 状態だけを変える。請求書を「入金済み」にするときは、入金日も記録する。 */
export async function setDocumentStatus(kind: Kind, id: string, status: Status, paidOn?: string | null): Promise<void> {
  if (!isStatus(kind, status)) throw new Error("この状態にはできません。");
  const values: Record<string, unknown> = kind === "invoice" ? { status, paid_on: status === "paid" ? paidOn ?? null : null } : { status };
  const row = await run(createClient().from(TABLE[kind]).update(values).eq("id", id).select("id").maybeSingle());
  if (!row) throw new Error(`この${KIND[kind].name}が見つかりません。削除された可能性があります。`);
}

export async function deleteDocument(kind: Kind, id: string): Promise<void> {
  await run(createClient().from(TABLE[kind]).delete().eq("id", id));
}

/** この見積から作った請求書 (新しい順)。 */
export async function listInvoicesOfQuote(quoteId: string): Promise<DocSummary[]> {
  if (!UUID.test(quoteId)) return [];
  const rows = await run(createClient().from("invoices").select(DOC_COLUMNS.invoice).eq("quote_id", quoteId).order("created_at", { ascending: false }));
  return ((rows ?? []) as unknown as DocRow[]).map(r => toSummary("invoice", r));
}

// --- 自社情報 ---
const COMPANY_COLUMNS = "name, postal_code, address, tel, fax, email, registration_number, bank_account";

/** まだ登録していなければ、空の内容を返す。 */
export async function getCompany(): Promise<Company> {
  const row = await run(createClient().from("companies").select(COMPANY_COLUMNS).maybeSingle());
  return row ? companySchema.parse(row) : emptyCompany();
}

export async function saveCompany(company: Company): Promise<Company> {
  const values = parseWith(companySchema, company);
  // user_id は表の既定値 (ログイン中の本人) が入る。すでにあれば上書きする
  await run(createClient().from("companies").upsert(values, { onConflict: "user_id" }));
  return values;
}

// --- 取引先 ---
const CUSTOMER_COLUMNS = "id, name, honorific, contact, postal_code, address, note";

/** 名前順。 */
export async function listCustomers(): Promise<Customer[]> {
  const rows = await run(createClient().from("customers").select(CUSTOMER_COLUMNS).order("name").limit(2000));
  return (rows ?? []) as Customer[];
}

/** id があれば上書き、なければ新しく作る。保存した内容を返す。 */
export async function saveCustomer(customer: CustomerInput & { id?: string | null }): Promise<Customer> {
  const values = parseWith(customerSchema, customer);
  const table = createClient().from("customers");
  if (customer.id) {
    const row = await run(table.update(values).eq("id", customer.id).select("id").maybeSingle());
    if (!row) throw new Error("この取引先が見つかりません。削除された可能性があります。");
    return { ...values, id: row.id };
  }
  const row = await run(table.insert(values).select("id").single());
  return { ...values, id: row!.id };
}

export async function deleteCustomer(id: string): Promise<void> {
  await run(createClient().from("customers").delete().eq("id", id));
}
