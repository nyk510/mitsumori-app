// 請求書の集計。ホーム画面の数字と、年間の表 (確定申告の下調べなど) に使う。
// 請求日を基準にし、下書きは数えない (まだ出していないため)。
import type { DocSummary } from "./db";

export type Sums = {
  count: number;
  /** 小計 (税抜)、消費税、合計 (税込)、源泉徴収税、請求金額 (合計 − 源泉徴収税)。 */
  subtotal: number; tax: number; total: number; withholding: number; amount: number;
  /** 請求金額のうち、入金済みの分。 */
  paid: number;
};
const zero = (): Sums => ({ count: 0, subtotal: 0, tax: 0, total: 0, withholding: 0, amount: 0, paid: 0 });
function add(sums: Sums, doc: DocSummary) {
  sums.count += 1;
  sums.subtotal += doc.subtotal;
  sums.tax += doc.tax;
  sums.total += doc.total;
  sums.withholding += doc.withholding;
  sums.amount += doc.amount;
  if (doc.status === "paid") sums.paid += doc.amount;
}

const issued = (invoices: DocSummary[]) => invoices.filter(d => d.status !== "draft" && d.issued_on);

/** 請求書のある年 (新しい順)。今年は、請求書がなくても含める。 */
export function reportYears(invoices: DocSummary[], today: string): string[] {
  return [...new Set([today.slice(0, 4), ...issued(invoices).map(d => d.issued_on!.slice(0, 4))])].sort().reverse();
}

export type YearReport = { months: Sums[]; total: Sums; customers: ({ name: string } & Sums)[] };

/** その年の、月ごと・取引先ごとの集計。customers は請求金額の多い順。 */
export function yearReport(invoices: DocSummary[], year: string): YearReport {
  const months = Array.from({ length: 12 }, zero), total = zero(), byCustomer = new Map<string, Sums>();
  for (const doc of issued(invoices)) {
    if (!doc.issued_on!.startsWith(`${year}-`)) continue;
    add(months[Number(doc.issued_on!.slice(5, 7)) - 1], doc);
    add(total, doc);
    const name = doc.customer || "(宛先なし)";
    if (!byCustomer.has(name)) byCustomer.set(name, zero());
    add(byCustomer.get(name)!, doc);
  }
  const customers = [...byCustomer].map(([name, sums]) => ({ name, ...sums })).sort((a, b) => b.amount - a.amount);
  return { months, total, customers };
}
