import { describe, expect, test } from "vitest";

import { BUILTIN } from "@/lib/builtin";
import { withholdingTax } from "@/lib/calc";
import { toCsv } from "@/lib/csv";
import type { DocSummary } from "@/lib/db";
import { templateInputs } from "@/lib/document";
import { endOfNextMonth, nextNumber, shownStatus, toInvoiceLayout } from "@/lib/kind";
import { reportYears, yearReport } from "@/lib/report";
import Big from "big.js";

describe("番号の自動採番", () => {
  test("最初の 1 件は、種類と年から始める", () => {
    expect(nextNumber("quote", [], "2026-12-25")).toBe("Q-2026-001");
    expect(nextNumber("invoice", [], "2027-01-05")).toBe("INV-2027-001");
  });

  test("いちばん新しい番号の続きを、桁数を保って振る", () => {
    expect(nextNumber("quote", [{ number: "Q-2026-009", issued_on: "2026-12-01" }], "2026-12-25")).toBe("Q-2026-010");
    expect(nextNumber("invoice", [{ number: "請求99", issued_on: "2026-12-01" }], "2026-12-25")).toBe("請求100");
    // 数字で終わらない番号や、番号のない書類は飛ばす
    expect(nextNumber("quote", [{ number: "", issued_on: null }, { number: "特別", issued_on: null }, { number: "A-07", issued_on: "2026-11-01" }], "2026-12-25")).toBe("A-08");
  });

  test("同じ頭の番号のうち、いちばん大きいものの次にする", () => {
    const existing = [{ number: "Q-2026-003", issued_on: "2026-12-10" }, { number: "Q-2026-012", issued_on: "2026-12-01" }, { number: "X-900", issued_on: "2026-12-01" }];
    expect(nextNumber("quote", existing, "2026-12-25")).toBe("Q-2026-013");
  });

  test("番号に年が入っていれば、年が変わったら 1 番に戻す", () => {
    expect(nextNumber("invoice", [{ number: "INV-2026-041", issued_on: "2026-12-20" }], "2027-01-05")).toBe("INV-2027-001");
    // 年の入っていない番号は、そのまま続ける
    expect(nextNumber("invoice", [{ number: "INV-041", issued_on: "2026-12-20" }], "2027-01-05")).toBe("INV-042");
  });
});

describe("日付と状態", () => {
  test("支払期限の初期値は翌月末", () => {
    expect(endOfNextMonth(new Date(2026, 11, 25))).toBe("2027-01-31");
    expect(endOfNextMonth(new Date(2027, 0, 31))).toBe("2027-02-28");
  });

  test("期限を過ぎた送付済みは、期限超過・期限切れとして見せる", () => {
    const today = "2026-12-25";
    expect(shownStatus("invoice", { status: "sent", due_on: "2026-12-24" }, today)).toBe("overdue");
    expect(shownStatus("invoice", { status: "sent", due_on: "2026-12-25" }, today)).toBe("unpaid");
    expect(shownStatus("invoice", { status: "sent", due_on: null }, today)).toBe("unpaid");
    expect(shownStatus("invoice", { status: "paid", due_on: "2026-01-01" }, today)).toBe("paid");
    expect(shownStatus("invoice", { status: "draft", due_on: "2026-01-01" }, today)).toBe("draft");
    expect(shownStatus("quote", { status: "sent", due_on: "2026-12-01" }, today)).toBe("expired");
    expect(shownStatus("quote", { status: "accepted", due_on: "2026-12-01" }, today)).toBe("accepted");
  });
});

describe("源泉徴収税", () => {
  test.each([
    [100_000, 10_210], [1_000_000, 102_100], [1_000_001, 102_100], [1_500_000, 204_200], [33_333, 3_403], [0, 0], [-5_000, 0],
  ])("%i 円に対して %i 円", (base, tax) => {
    expect(Number(withholdingTax(new Big(base)))).toBe(tax);
  });
});

describe("体裁の変換", () => {
  test("見積書の見本から、請求書の体裁を作れる", () => {
    const converted = toInvoiceLayout(BUILTIN.find(t => t.id === "sample-standard")!.layout);
    const texts = converted.elements.flatMap(e => (e.type === "text" ? [e.text] : []));
    expect(texts).toEqual(expect.arrayContaining([
      "御 請 求 書", "請求番号：{{請求番号}}", "請求日：{{請求日}}", "支払期限：{{支払期限}}", "下記のとおりご請求申し上げます。", "ご請求金額 (税込)",
    ]));
    expect(texts.join("\n")).not.toMatch(/見\s*積|有効期限/);
    const inputs = templateInputs(converted);
    expect(inputs.fieldNames).toEqual(expect.arrayContaining(["請求番号", "請求日", "支払期限"]));
    expect(inputs.fieldNames).not.toContain("見積番号");
  });

  test("横向きの見本も変換できる", () => {
    const texts = toInvoiceLayout(BUILTIN.find(t => t.id === "sample-works")!.layout).elements.flatMap(e => (e.type === "text" ? [e.text] : []));
    expect(texts).toEqual(expect.arrayContaining(["工事御請求書", "御請求金額 (税込)", "No. {{請求番号}}　　{{請求日}}"]));
  });
});

describe("集計", () => {
  const doc = (over: Partial<DocSummary>): DocSummary => ({
    id: "x", kind: "invoice", template_id: "sample-invoice", number: "", customer: "A 社", subject: "", issued_on: "2026-03-10", due_on: null,
    subtotal: 100_000, tax: 10_000, total: 110_000, withholding: 0, amount: 110_000, status: "sent", paid_on: null, quote_id: null,
    created_at: "", updated_at: "", ...over,
  });
  const invoices = [
    doc({}),
    doc({ status: "paid", paid_on: "2026-04-30", withholding: 10_210, amount: 99_790 }),
    doc({ customer: "B 社", issued_on: "2026-12-01", subtotal: 50_000, tax: 5_000, total: 55_000, amount: 55_000, status: "paid" }),
    doc({ status: "draft" }),                 // 下書きは数えない
    doc({ issued_on: "2025-12-31" }),         // 別の年
    doc({ issued_on: null }),                 // 日付なし
  ];

  test("月ごと・取引先ごとに、下書きを除いて合計する", () => {
    const report = yearReport(invoices, "2026");
    expect(report.months[2]).toEqual({ count: 2, subtotal: 200_000, tax: 20_000, total: 220_000, withholding: 10_210, amount: 209_790, paid: 99_790 });
    expect(report.months[11]).toMatchObject({ count: 1, amount: 55_000, paid: 55_000 });
    expect(report.months[0].count).toBe(0);
    expect(report.total).toMatchObject({ count: 3, subtotal: 250_000, withholding: 10_210, amount: 264_790, paid: 154_790 });
    expect(report.customers.map(c => [c.name, c.amount])).toEqual([["A 社", 209_790], ["B 社", 55_000]]);
  });

  test("集計できる年は、請求書のある年と今年", () => {
    expect(reportYears(invoices, "2027-01-05")).toEqual(["2027", "2026", "2025"]);
  });
});

describe("CSV", () => {
  test("区切りや改行を含む値を囲み、式に見える値は実行されないようにする", () => {
    expect(toCsv(["番号", "宛先", "金額"], [["Q-1", "A, B 社", 1000], ["Q-2", "=SUM(A1)", -500], ["Q-3", "\"引用\"\n改行", null]]))
      .toBe("番号,宛先,金額\r\nQ-1,\"A, B 社\",1000\r\nQ-2,'=SUM(A1),-500\r\nQ-3,\"\"\"引用\"\"\n改行\",\r\n");
  });
});
