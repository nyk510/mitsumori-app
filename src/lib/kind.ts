// 書類の種類 (見積書・請求書) ごとの決まりごと。呼び名、項目の名前、状態、番号の振り方、体裁の変換。
import type { Layout } from "./layout";

export type Kind = "quote" | "invoice";
export const KINDS: Kind[] = ["quote", "invoice"];
export const isKind = (value: unknown): value is Kind => value === "quote" || value === "invoice";

export const KIND: Record<Kind, {
  /** 画面での呼び名 (「見積を作る」「請求書を作る」)。 */
  name: string;
  /** 紙の名前。PDF のファイル名にも使う。 */
  paper: string;
  path: string;
  /** 番号・日付・期限を入れる項目の名前。 */
  number: string;
  date: string;
  due: string;
  prefix: string;
}> = {
  quote: { name: "見積", paper: "見積書", path: "/quotes", number: "見積番号", date: "見積日", due: "有効期限", prefix: "Q" },
  invoice: { name: "請求書", paper: "請求書", path: "/invoices", number: "請求番号", date: "請求日", due: "支払期限", prefix: "INV" },
};

// --- 日付 ---
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** 今日から plus 日後 (YYYY-MM-DD)。 */
export function day(plus = 0, from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + plus);
  return iso(d);
}
/** 翌月の末日。請求書の支払期限の初期値にする。 */
export const endOfNextMonth = (from = new Date()): string => iso(new Date(from.getFullYear(), from.getMonth() + 2, 0));

// --- 状態 ---
export const STATUSES = {
  quote: ["draft", "sent", "accepted", "declined"],
  invoice: ["draft", "sent", "paid"],
} as const;
export type QuoteStatus = (typeof STATUSES.quote)[number];
export type InvoiceStatus = (typeof STATUSES.invoice)[number];
export type Status = QuoteStatus | InvoiceStatus;
export const isStatus = (kind: Kind, value: unknown): value is Status => (STATUSES[kind] as readonly unknown[]).includes(value);

export const STATUS_LABEL: Record<Kind, Record<string, string>> = {
  quote: { draft: "下書き", sent: "送付済み", accepted: "受注", declined: "失注" },
  invoice: { draft: "下書き", sent: "送付済み", paid: "入金済み" },
};

/** 一覧での見え方。期限を過ぎた「送付済み」は、別の状態として目立たせる。 */
export type Shown = "draft" | "sent" | "expired" | "accepted" | "declined" | "unpaid" | "overdue" | "paid";
export const SHOWN_LABEL: Record<Shown, string> = {
  draft: "下書き", sent: "送付済み", expired: "期限切れ", accepted: "受注", declined: "失注", unpaid: "未入金", overdue: "期限超過", paid: "入金済み",
};
export const SHOWN: Record<Kind, Shown[]> = {
  quote: ["draft", "sent", "expired", "accepted", "declined"],
  invoice: ["draft", "unpaid", "overdue", "paid"],
};
export function shownStatus(kind: Kind, doc: { status: Status; due_on: string | null }, today = day()): Shown {
  const late = !!doc.due_on && doc.due_on < today;
  if (doc.status !== "sent") return doc.status;
  if (kind === "invoice") return late ? "overdue" : "unpaid";
  return late ? "expired" : "sent";
}

// --- 番号 ---
/**
 * 次の番号。いちばん新しい書類の番号の、末尾の数字を 1 つ進める (桁数は保つ)。
 * 番号に年が入っていて年が変わったときは、新しい年の 1 番から振り直す。
 * existing は新しい順。
 */
export function nextNumber(kind: Kind, existing: { number: string; issued_on: string | null }[], today = day()): string {
  const year = today.slice(0, 4);
  const last = existing.find(d => /\d$/.test(d.number.trim()));
  if (!last) return `${KIND[kind].prefix}-${year}-001`;
  const split = (number: string) => /^(.*?)(\d+)$/.exec(number.trim());
  const [, head, digits] = split(last.number)!;
  const lastYear = last.issued_on?.slice(0, 4);
  if (lastYear && lastYear !== year && head.includes(lastYear)) return head.replace(lastYear, year) + "1".padStart(digits.length, "0");
  // 同じ頭の番号のうち、いちばん大きいものの次 (古い番号を使い直さない)
  let max = BigInt(digits);
  for (const d of existing) {
    const m = split(d.number);
    if (m && m[1] === head && BigInt(m[2]) > max) max = BigInt(m[2]);
  }
  return head + String(max + BigInt(1)).padStart(digits.length, "0");
}

// --- 体裁 ---
const TO_INVOICE: [RegExp, string][] = [
  [/お見(\s*)積(\s*)り申し上げます/g, "ご請$1求$2申し上げます"],
  [/お見(\s*)積(り(?!ま))?/g, "ご請$1求"],
  [/見(\s*)積/g, "請$1求"],
  [/有効期限/g, "支払期限"],
];
/** 見積書の体裁から、請求書の体裁の下書きを作る。見出しと項目の名前を置き換える (配置や画像はそのまま)。 */
export function toInvoiceLayout(layout: Layout): Layout {
  const swap = (s: string) => TO_INVOICE.reduce((text, [from, to]) => text.replace(from, to), s);
  return {
    ...layout,
    elements: layout.elements.map(e => {
      if (e.type === "text") return { ...e, text: swap(e.text) };
      if (e.type === "table") return { ...e, columns: e.columns.map(c => ({ ...c, label: swap(c.label) })) };
      if (e.type === "totals") return { ...e, lines: e.lines.map(l => ({ ...l, label: swap(l.label) })) };
      return e;
    }),
  };
}
