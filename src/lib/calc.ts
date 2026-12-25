// 見積・請求の金額の計算。金額はすべて 10 進数 (Big) で扱い、浮動小数の誤差を出さない。
import Big from "big.js";

export const ROUNDINGS = ["切り捨て", "四捨五入", "切り上げ"] as const;
export type Rounding = (typeof ROUNDINGS)[number];
export const RATES = [10, 8, 0] as const;
export type Rate = (typeof RATES)[number];

// 0 に近づける / 0 から遠ざける / 半分は 0 から遠ざける
const MODE: Record<Rounding, 0 | 1 | 3> = { 切り捨て: Big.roundDown, 四捨五入: Big.roundHalfUp, 切り上げ: Big.roundUp };

export function yen(value: Big, rounding: Rounding): Big {
  const rounded = value.round(0, MODE[rounding]);
  return rounded.eq(0) ? new Big(0) : rounded; // 「-0」を 0 にそろえる
}

export type Line = { quantity: Big | null; price: Big | null; rate: Rate };

/**
 * 単価は税抜。数量か単価が空の行は金額なし (null) とし、合計に含めない。
 * 消費税の端数処理は、税率ごとに 1 回だけ行う。
 */
export function calculate(lines: Line[], rounding: Rounding) {
  const amounts: (Big | null)[] = [];
  const base: Record<Rate, Big> = { 10: new Big(0), 8: new Big(0), 0: new Big(0) };
  for (const { quantity, price, rate } of lines) {
    if (quantity === null || price === null) {
      amounts.push(null);
      continue;
    }
    const amount = yen(quantity.times(price), rounding);
    amounts.push(amount);
    base[rate] = base[rate].plus(amount);
  }
  const tax = Object.fromEntries(RATES.map(r => [r, yen(base[r].times(r).div(100), rounding)])) as Record<Rate, Big>;
  const subtotal = RATES.reduce((sum, r) => sum.plus(base[r]), new Big(0));
  const taxTotal = RATES.reduce((sum, r) => sum.plus(tax[r]), new Big(0));
  return { amounts, base, tax, subtotal, taxTotal, total: subtotal.plus(taxTotal) };
}

/** 3 桁区切りにし、小数の末尾の 0 を落とす。 */
export function formatNumber(value: Big | null): string {
  if (value === null) return "";
  const [whole, fraction = ""] = value.toFixed().split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rest = fraction.replace(/0+$/, "");
  return rest ? `${grouped}.${rest}` : grouped;
}

const WITHHOLDING_STEP = new Big(1_000_000);
/**
 * 報酬・料金の源泉徴収税額。消費税を分けて書いた請求書では、税抜の金額にかける。
 * 100 万円までは 10.21%、超えた分は 20.42%。1 円未満は切り捨てる。
 */
export function withholdingTax(base: Big): Big {
  if (base.lte(0)) return new Big(0);
  const tax = base.lte(WITHHOLDING_STEP)
    ? base.times("0.1021")
    : base.minus(WITHHOLDING_STEP).times("0.2042").plus(WITHHOLDING_STEP.times("0.1021"));
  return tax.round(0, Big.roundDown);
}
