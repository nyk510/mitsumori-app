import Big from "big.js";
import { describe, expect, test } from "vitest";

import { calculate, formatNumber, type Line, type Rate, type Rounding } from "@/lib/calc";

const line = (quantity: string | null, price: string | null, rate: Rate = 10): Line => ({
  quantity: quantity === null ? null : new Big(quantity),
  price: price === null ? null : new Big(price),
  rate,
});
const n = (v: Big | null) => (v === null ? null : Number(v));

describe("金額の計算", () => {
  test("消費税の端数処理は税率ごとに 1 回", () => {
    // 行ごとに端数処理すると 9+9+9=27 円。税率ごとなら 297*10% = 29.7
    const r = calculate([line("1", "99"), line("1", "99"), line("1", "99")], "切り捨て");
    expect([n(r.subtotal), n(r.tax[10]), n(r.total)]).toEqual([297, 29, 326]);
  });

  test.each<[Rounding, number, number]>([["切り捨て", 499, 49], ["四捨五入", 500, 50], ["切り上げ", 500, 50]])(
    "端数処理 %s", (mode, amount, tax) => {
      const r = calculate([line("1.5", "333")], mode); // 499.5
      expect([n(r.amounts[0]), n(r.tax[10])]).toEqual([amount, tax]);
    });

  test("税率の混在、値引き、文字だけの行", () => {
    const r = calculate([line("2", "1000"), line("1", "505", 8), line("1", "300", 0), line("1", "-105"), line(null, null)], "切り捨て");
    expect(r.amounts.map(n)).toEqual([2000, 505, 300, -105, null]);
    expect([n(r.base[10]), n(r.base[8]), n(r.base[0])]).toEqual([1895, 505, 300]);
    expect([n(r.tax[10]), n(r.tax[8]), n(r.tax[0])]).toEqual([189, 40, 0]);
    expect(n(r.total)).toBe(2700 + 229);
  });

  test("浮動小数の誤差が出ない", () => {
    expect(n(calculate([line("0.29", "100")], "切り捨て").amounts[0])).toBe(29);
  });

  test("マイナスの端数は 0 に近づける / 遠ざける。-0 にはならない", () => {
    expect(n(calculate([line("1", "-0.5")], "切り捨て").amounts[0])).toBe(0);
    expect(formatNumber(calculate([line("1", "-0.5")], "切り捨て").amounts[0])).toBe("0");
    expect(n(calculate([line("1", "-0.5")], "四捨五入").amounts[0])).toBe(-1);
    expect(n(calculate([line("1", "-0.1")], "切り上げ").amounts[0])).toBe(-1);
  });

  test("数の書式", () => {
    expect(formatNumber(new Big("1234567"))).toBe("1,234,567");
    expect(formatNumber(new Big("-1234.5000"))).toBe("-1,234.5");
    expect(formatNumber(new Big("1000.0"))).toBe("1,000");
    expect(formatNumber(new Big("0.25"))).toBe("0.25");
    expect(formatNumber(null)).toBe("");
  });
});
