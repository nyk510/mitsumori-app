import { describe, expect, test } from "vitest";

import { BUILTIN } from "@/lib/builtin";
import { parseLayout, type Layout } from "@/lib/layout";
import { companyFields, customerFields, customerFromFields, customerSchema, emptyCompany, isBlankCompany, parseWith, sameCompany } from "@/lib/party";
import { buildDocument, contentSchema, copyContent, invoiceFromQuote, newContent, summarize, templateInputs, toNumber, type QuoteContent } from "@/lib/document";
import { day } from "@/lib/kind";
import { fillText } from "@/lib/render";

const standard = BUILTIN.find(t => t.id === "sample-standard")!.layout;
const item = (品名: string, 数量: string, 単価: string, 税率: 10 | 8 | 0 = 10) => ({ 品名, 数量, 単位: "式", 単価, 税率, custom: {} });
const content = (over: Partial<QuoteContent> = {}): QuoteContent => ({
  rounding: "切り捨て",
  fields: { 宛先: "株式会社サンプル", 件名: "改修工事", 見積番号: "Q-001", 見積日: "2026-12-25", 有効期限: "" },
  items: [item("設計", "2", "1,000"), item("お茶", "１", "505", 8), { ...item("", "", ""), 単位: "" }],
  ...over,
});

describe("見本テンプレート", () => {
  test.each(BUILTIN)("$id は保存できる形式で、省いた値が埋まっている", t => {
    expect(parseLayout(t.layout)).toEqual(t.layout);
    for (const e of t.layout.elements) if (e.type === "text") expect(e.size).toBeGreaterThan(0);
  });

  test("入力欄は体裁から決まる", () => {
    const inputs = templateInputs(standard);
    expect(inputs.fieldNames.slice(0, 3)).toEqual(["宛先", "敬称", "担当者"]);
    expect(inputs.fieldNames).not.toContain("合計");
    // 自社情報は見積ごとに入力させず、登録した内容から入れる
    expect(inputs.fieldNames).not.toContain("自社名");
    expect(inputs.companyNames).toEqual(["自社名", "自社郵便番号", "自社住所", "自社電話番号", "登録番号"]);
    expect(inputs.hasTable).toBe(true);
    expect(inputs.columns).toContain("品名");
  });
});

describe("見積の組み立て", () => {
  test("計算結果と紙面に流し込む値", () => {
    const built = buildDocument(content(), templateInputs(standard));
    expect(built.amounts).toEqual(["2,000", "505", ""]);
    expect(built.data.items).toHaveLength(2); // 空の行は出さない
    expect(built.data.items[1]).toMatchObject({ No: "2", 品名: "お茶", 数量: "1", 税率: "8%", 軽減: "※", 金額: "505" });
    expect(built.data.fields).toMatchObject({ 小計: "2,505", 消費税: "240", 合計: "2,745", 見積日: "2026年12月25日", 有効期限: "" });
    expect(Number(built.total)).toBe(2745);
  });

  test("体裁に明細表がなければ、明細は合計に入れない", () => {
    const layout: Layout = { ...standard, elements: standard.elements.filter(e => e.type !== "table") };
    const built = buildDocument(content(), templateInputs(layout));
    expect(built.data.items).toEqual([]);
    expect(built.data.fields["合計"]).toBe("0");
  });

  test("数字でない入力は、行と項目を示して断る", () => {
    expect(() => buildDocument(content({ items: [item("a", "abc", "1")] }), templateInputs(standard))).toThrow("1 行目の数量には数字を入力してください。");
    expect(() => buildDocument(content({ fields: { 見積日: "2026-02-30" } }), templateInputs(standard))).toThrow("「見積日」の日付が正しくありません。");
  });

  test("数の読み取り", () => {
    expect(toNumber("", "x")).toBeNull();
    expect(toNumber("１，２３４円", "x")!.toString()).toBe("1234");
    expect(toNumber("▲105", "x")!.toString()).toBe("-105");
    expect(() => toNumber("1.23456", "数量")).toThrow("小数点以下 4 桁");
    expect(() => toNumber("999999999999999", "単価")).toThrow("大きすぎます");
  });

  test("一覧に出す値", () => {
    expect(summarize("quote", content())).toEqual({ number: "Q-001", customer: "株式会社サンプル", subject: "改修工事", issued_on: "2026-12-25", due_on: null });
    expect(summarize("quote", content({ fields: {} })).issued_on).toBeNull();
    // 請求書は、請求書の項目から読む
    expect(summarize("invoice", content({ fields: { 宛先: "A", 請求番号: "INV-1", 請求日: "2026-12-25", 支払期限: "2027-01-31", 見積番号: "Q-001" } })))
      .toEqual({ number: "INV-1", customer: "A", subject: "", issued_on: "2026-12-25", due_on: "2027-01-31" });
  });

  test("保存した内容は、欠けた値を補って読み込める", () => {
    expect(contentSchema.parse({ items: [{ 品名: "a" }] })).toEqual({
      rounding: "切り捨て", fields: {}, items: [{ 品名: "a", 数量: "", 単位: "", 単価: "", 税率: 10, custom: {} }],
    });
  });
});

describe("請求書", () => {
  const invoice = BUILTIN.find(t => t.id === "sample-invoice")!.layout;
  const withholding = BUILTIN.find(t => t.id === "sample-invoice-withholding")!.layout;
  const fields = { 宛先: "株式会社サンプル", 請求番号: "INV-2026-001", 請求日: "2026-12-25", 支払期限: "2027-01-31" };

  test("見本は請求書の項目を持ち、振込先は自社情報から入る", () => {
    const inputs = templateInputs(invoice);
    expect(inputs.fieldNames).toEqual(expect.arrayContaining(["宛先", "請求番号", "請求日", "支払期限", "備考"]));
    expect(inputs.fieldNames).not.toContain("請求金額");
    expect(inputs.companyNames).toContain("振込先");
    expect(inputs.withholding).toBe(false);
    expect(templateInputs(withholding).withholding).toBe(true);
  });

  test("源泉徴収のない体裁では、請求金額は合計と同じ", () => {
    const built = buildDocument(content({ fields, items: [item("制作費", "1", "100000")] }), templateInputs(invoice));
    expect(built.data.fields).toMatchObject({ 小計: "100,000", 消費税: "10,000", 合計: "110,000", 源泉徴収税: "0", 請求金額: "110,000", 請求日: "2026年12月25日", 支払期限: "2027年1月31日" });
    expect([built.subtotal, built.tax, built.total, built.withholding, built.amountDue].map(Number)).toEqual([100000, 10000, 110000, 0, 110000]);
  });

  test("源泉徴収のある体裁では、税抜の小計にかけた税額を差し引く", () => {
    const built = buildDocument(content({ fields, items: [item("原稿料", "1", "100000")] }), templateInputs(withholding));
    expect(built.data.fields).toMatchObject({ 合計: "110,000", 源泉徴収税: "-10,210", 請求金額: "99,790" });
    expect(Number(built.amountDue)).toBe(99790);
    // 100 万円を超える分は 20.42%
    const large = buildDocument(content({ fields, items: [item("設計料", "1", "1500000")] }), templateInputs(withholding));
    expect(Number(large.withholding)).toBe(102100 + 102100);
    expect(Number(large.amountDue)).toBe(1650000 - 204200);
  });

  test("見積から請求書を作ると、宛先と明細を引き継ぎ、番号と日付は請求書のものになる", () => {
    const quote = content({ fields: { ...content().fields, 敬称: "御中", 備考: "納品後 30 日以内" } });
    const made = invoiceFromQuote(quote, { 自社名: "山田事務所" }, "INV-2026-007");
    expect(made.items).toEqual(quote.items);
    expect(made.company).toEqual({ 自社名: "山田事務所" });
    expect(made.fields).toMatchObject({ 宛先: "株式会社サンプル", 件名: "改修工事", 備考: "納品後 30 日以内", 請求番号: "INV-2026-007" });
    expect(made.fields["見積番号"]).toBeUndefined();
    expect(made.fields["有効期限"]).toBeUndefined();
    expect(made.fields["請求日"]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(made.fields["支払期限"] > made.fields["請求日"]).toBe(true);
  });

  test("写しと新しい書類には、次の番号と今日の日付が入る", () => {
    expect(newContent("quote", undefined, "Q-2026-002").fields).toMatchObject({ 見積番号: "Q-2026-002", 敬称: "御中" });
    const copy = copyContent("invoice", content({ fields: { ...fields, 件名: "保守" } }), {}, "INV-2026-002");
    expect(copy.fields).toMatchObject({ 請求番号: "INV-2026-002", 件名: "保守", 宛先: "株式会社サンプル" });
    expect(copy.fields["請求日"]).toBe(day()); // もとの日付 (2026-12-25) ではなく、写した日
  });
});

describe("自社情報と取引先", () => {
  const company = companyFields({ ...emptyCompany(), name: "株式会社サンプル商事", postal_code: "100-0001", address: "東京都千代田区 1-1", registration_number: "T1234567890123" });

  test("見積には、作ったときの自社情報が入る", () => {
    const built = buildDocument(content({ company }), templateInputs(standard));
    expect(built.data.fields).toMatchObject({ 自社名: "株式会社サンプル商事", 自社郵便番号: "〒100-0001", 自社住所: "東京都千代田区 1-1", 自社電話番号: "", 登録番号: "T1234567890123" });
    // 登録していない項目の行 (TEL) は、紙面に出ない
    const block = standard.elements.find(e => e.type === "text" && e.text.includes("{{自社住所}}"))!;
    expect(fillText((block as { text: string }).text, built.data.fields)).toBe("〒100-0001\n東京都千代田区 1-1\n登録番号 T1234567890123");
  });

  test("自社情報を持たない見積は、自社欄が空になる", () => {
    expect(buildDocument(content(), templateInputs(standard)).data.fields["自社名"]).toBe("");
    expect(isBlankCompany(undefined)).toBe(true);
    expect(sameCompany(undefined, companyFields(emptyCompany()))).toBe(true);
    expect(sameCompany(company, { ...company, 自社住所: "大阪府" })).toBe(false);
    // 体裁に置いていない欄 (振込先など) が変わっても、紙面は変わらない
    expect(sameCompany(company, { ...company, 振込先: "サンプル銀行" }, ["自社名", "自社住所"])).toBe(true);
  });

  test("取引先を選ぶと宛先の欄に入り、宛先の欄から取引先を作れる", () => {
    const customer = parseWith(customerSchema, { name: " 株式会社テスト建設 ", contact: "総務部 山田", postal_code: "〒 530-0001", address: "大阪府大阪市 2-2" });
    expect(customer).toMatchObject({ name: "株式会社テスト建設", honorific: "御中", note: "" });
    const fields = customerFields(customer);
    expect(fields).toEqual({ 宛先: "株式会社テスト建設", 敬称: "御中", 担当者: "総務部 山田", 宛先郵便番号: "〒530-0001", 宛先住所: "大阪府大阪市 2-2" });
    expect(customerFromFields({ ...fields, 敬称: "" })).toMatchObject({ name: "株式会社テスト建設", honorific: "御中", contact: "総務部 山田" });
    const built = buildDocument(content({ fields: { ...content().fields, ...fields, 敬称: "様" } }), templateInputs(standard));
    expect(fillText("{{宛先}} {{敬称}}", built.data.fields)).toBe("株式会社テスト建設 様");
    // 宛先が空のあいだは、敬称だけが残らない
    const blank = buildDocument(content({ fields: { 宛先: " ", 敬称: "御中" } }), templateInputs(standard));
    expect(fillText("{{宛先}} {{敬称}}", blank.data.fields)).toBe("");
  });

  test("名前のない取引先は、理由を示して断る", () => {
    expect(() => parseWith(customerSchema, { name: "  " })).toThrow("名前を入力してください。");
    expect(() => parseWith(customerSchema, { name: "a".repeat(201) })).toThrow("名前は 200 文字まで");
  });
});
