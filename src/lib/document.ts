// 書類 (見積書・請求書) の入力内容と、体裁に流し込む文字列への変換。画面のプレビューと PDF の両方で使う。
import Big from "big.js";
import { z } from "zod";

import { calculate, formatNumber, RATES, ROUNDINGS, withholdingTax, type Rate, type Rounding } from "./calc";
import { day, endOfNextMonth, KIND, type Kind } from "./kind";
import type { Layout } from "./layout";
import { COMPANY_FIELDS, CUSTOMER_FIELDS } from "./party";
import { tagsIn, type RenderData } from "./render";

/** 源泉徴収税を差し引く体裁かどうかは、この項目が置かれているかで決まる。 */
export const WITHHOLDING = "源泉徴収税";
export const CALCULATED = ["小計", "消費税", "合計", "10%対象額", "10%消費税", "8%対象額", "8%消費税", "非課税対象額", WITHHOLDING, "請求金額"];
export const DATES = ["見積日", "有効期限", "請求日", "支払期限"];
const ORDER = [...CUSTOMER_FIELDS, "件名", "見積番号", "請求番号", "見積日", "請求日", "有効期限", "支払期限"];
const ITEM_KNOWN = ["No", "品名", "数量", "単位", "単価", "税率", "金額", "軽減"];
export const MAX_ITEMS = 200;
const MAX_TEXT = 2000;
const LIMIT = new Big(10).pow(11);

const text = z.string().max(MAX_TEXT);
const itemSchema = z.object({
  品名: text.default(""),
  数量: text.default(""),
  単位: text.default(""),
  単価: text.default(""),
  税率: z.union([z.literal(10), z.literal(8), z.literal(0)]).default(10),
  custom: z.record(z.string(), text).default({}),
});
export const contentSchema = z.object({
  rounding: z.enum(ROUNDINGS).default("切り捨て"),
  fields: z.record(z.string(), text).default({}),
  // 書類を作ったときの自社情報 (差し込み欄の名前 → 値)。あとで登録内容を直しても、出した書類は変わらない。
  company: z.record(z.string(), text).optional(),
  items: z.array(itemSchema).max(MAX_ITEMS).default([]),
});

/** 入力したままの内容。数量と単価は、打ち込んだ文字のまま持つ。 */
export type QuoteItem = z.infer<typeof itemSchema>;
export type QuoteContent = z.infer<typeof contentSchema>;

export const newItem = (): QuoteItem => ({ 品名: "", 数量: "", 単位: "", 単価: "", 税率: 10, custom: {} });

/** 新しい書類に付ける、番号と日付。見積の有効期限は 30 日後、請求書の支払期限は翌月末。 */
export const stamp = (kind: Kind, number = ""): Record<string, string> => ({
  [KIND[kind].number]: number,
  [KIND[kind].date]: day(),
  [KIND[kind].due]: kind === "invoice" ? endOfNextMonth() : day(30),
});
export const newContent = (kind: Kind, company?: Record<string, string>, number = ""): QuoteContent => ({
  rounding: "切り捨て",
  fields: { 敬称: "御中", ...stamp(kind, number) },
  company,
  items: [newItem(), newItem(), newItem()],
});
/** 写しを作る。番号と日付を付け直し、自社情報はいまの内容にする。 */
export const copyContent = (kind: Kind, source: QuoteContent, company: Record<string, string>, number = ""): QuoteContent => ({
  ...source, company, fields: { ...source.fields, ...stamp(kind, number) },
});
/** 見積から請求書を作る。宛先・件名・明細などはそのまま写し、見積だけの項目 (見積番号など) は落とす。 */
export function invoiceFromQuote(quote: QuoteContent, company: Record<string, string>, number = ""): QuoteContent {
  const drop = [KIND.quote.number, KIND.quote.date, KIND.quote.due];
  const fields = Object.fromEntries(Object.entries(quote.fields).filter(([name]) => !drop.includes(name)));
  return { ...quote, company, fields: { ...fields, ...stamp("invoice", number) } };
}

/** この体裁で入力できる項目。companyNames は、登録した自社情報から入る欄。withholding は、源泉徴収税を差し引く体裁かどうか。 */
export type TemplateInputs = {
  fieldNames: string[]; companyNames: string[]; columns: string[]; customColumns: string[]; hasTable: boolean; withholding: boolean;
};

export function templateInputs(layout: Layout): TemplateInputs {
  const found = new Set(layout.elements.flatMap(e => (e.type === "text" ? tagsIn(e.text) : [])));
  const withholding = found.has(WITHHOLDING) || layout.elements.some(e => e.type === "totals" && e.lines.some(l => l.key === WITHHOLDING));
  const rank = (n: string) => (n === "備考" ? 99 : ORDER.includes(n) ? ORDER.indexOf(n) : 50);
  const fieldNames = [...found].filter(n => !CALCULATED.includes(n) && !COMPANY_FIELDS.includes(n)).sort((a, b) => rank(a) - rank(b));
  const companyNames = COMPANY_FIELDS.filter(n => found.has(n));
  const table = layout.elements.find(e => e.type === "table");
  const columns = table ? table.columns.map(c => c.key) : [];
  const customColumns = [...new Set(columns.filter(k => !ITEM_KNOWN.includes(k)))];
  return { fieldNames, companyNames, columns, customColumns, hasTable: !!table, withholding };
}

/** 全角や「,」「円」の混じった入力を数にする。空なら null。 */
export function toNumber(input: string, label: string): Big | null {
  const s = input.normalize("NFKC").replace(/[,\s¥円]/g, "").replace(/^[−‐ー▲△]/, "-");
  if (!s) return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) throw new Error(`${label}には数字を入力してください。`);
  const value = new Big(s);
  if ((s.split(".")[1] ?? "").length > 4) throw new Error(`${label}は小数点以下 4 桁までで入力してください。`);
  if (value.abs().gt(LIMIT)) throw new Error(`${label}が大きすぎます。`);
  return value;
}

function japaneseDate(name: string, value: string): string {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const d = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (!m || !d || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) {
    throw new Error(`「${name}」の日付が正しくありません。`);
  }
  return `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日`;
}

export type BuiltQuote = {
  amounts: string[];
  data: RenderData;
  /** 小計 (税抜)、消費税、合計 (税込)、源泉徴収税、請求金額 (合計 − 源泉徴収税)。 */
  subtotal: Big; tax: Big; total: Big; withholding: Big; amountDue: Big;
};

/**
 * 計算し、体裁に流し込む文字列にそろえる。
 * この体裁に欄がない入力は、出力されないまま合計だけ変わることがないように除く。
 */
export function buildDocument(content: QuoteContent, inputs: TemplateInputs): BuiltQuote {
  const pick = (source: Record<string, string>, names: string[]) => Object.fromEntries(names.map(n => [n, source[n] ?? ""]));
  const items = !inputs.hasTable ? [] : content.items.map((x, i) => ({
    品名: inputs.columns.includes("品名") ? x.品名 : "",
    単位: inputs.columns.includes("単位") ? x.単位 : "",
    税率: x.税率,
    数量: toNumber(x.数量, `${i + 1} 行目の数量`),
    単価: toNumber(x.単価, `${i + 1} 行目の単価`),
    custom: pick(x.custom, inputs.customColumns),
  }));
  const result = calculate(items.map(i => ({ quantity: i.数量, price: i.単価, rate: i.税率 })), content.rounding);
  const amounts = result.amounts.map(formatNumber);
  const withholding = inputs.withholding ? withholdingTax(result.subtotal) : new Big(0);
  const amountDue = result.total.minus(withholding);

  const fields: Record<string, string> = {};
  for (const name of inputs.fieldNames) {
    const value = content.fields[name] ?? "";
    fields[name] = DATES.includes(name) ? japaneseDate(name, value) : value;
  }
  // 宛先が空なら、敬称だけが紙面に残らないようにする
  if (inputs.fieldNames.includes("宛先") && !fields["宛先"].trim() && "敬称" in fields) fields["敬称"] = "";
  for (const name of inputs.companyNames) fields[name] = content.company?.[name] ?? "";
  Object.assign(fields, {
    小計: formatNumber(result.subtotal),
    消費税: formatNumber(result.taxTotal),
    合計: formatNumber(result.total),
    非課税対象額: formatNumber(result.base[0]),
    // 差し引く額なので、マイナスを付けて出す
    [WITHHOLDING]: formatNumber(withholding.eq(0) ? withholding : withholding.times(-1)),
    請求金額: formatNumber(amountDue),
    ...Object.fromEntries(RATES.filter(r => r).flatMap(r => [
      [`${r}%対象額`, formatNumber(result.base[r])],
      [`${r}%消費税`, formatNumber(result.tax[r])],
    ])),
  });

  const rows: Record<string, string>[] = [];
  items.forEach((item, i) => {
    const blank = item.数量 === null && item.単価 === null
      && ![item.品名, item.単位, ...Object.values(item.custom)].some(t => t.trim());
    if (blank) return;
    rows.push({
      ...item.custom,
      No: String(rows.length + 1),
      品名: item.品名,
      数量: formatNumber(item.数量),
      単位: item.単位,
      単価: formatNumber(item.単価),
      金額: amounts[i],
      税率: item.税率 ? `${item.税率}%` : "非課税",
      軽減: item.税率 === 8 ? "※" : "",
    });
  });
  return { amounts, data: { fields, items: rows }, subtotal: result.subtotal, tax: result.taxTotal, total: result.total, withholding, amountDue };
}

/** 一覧と検索に使う値。 */
export function summarize(kind: Kind, content: QuoteContent) {
  const date = (name: string) => {
    const value = content.fields[name] ?? "";
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  };
  return {
    number: (content.fields[KIND[kind].number] ?? "").trim(),
    customer: (content.fields["宛先"] ?? "").trim(),
    subject: (content.fields["件名"] ?? "").trim(),
    issued_on: date(KIND[kind].date),
    due_on: date(KIND[kind].due),
  };
}

export type { Rate, Rounding };
