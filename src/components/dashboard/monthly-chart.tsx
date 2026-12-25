"use client";

import { useState } from "react";
import { cn } from "cn";

import type { Sums } from "@/lib/report";

const yen = new Intl.NumberFormat("ja-JP");
// 入金済みと未入金を見分ける 2 色。色の見え方が違う人にも区別できる組み合わせ (青と橙) にし、凡例と下の表でも同じ内容を示す。
const PAID = "#257de0", OPEN = "#f47230";

/** 目盛りの上限。1・2・5 × 10^n のうち、最大値以上でいちばん小さいもの。 */
function niceMax(value: number): number {
  if (value <= 0) return 10_000;
  const base = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 5, 10].map(m => m * base).find(v => v >= value)!;
}
const short = (value: number) => (value >= 10_000 ? `${yen.format(value / 10_000)}万` : yen.format(value));

/** 月別の請求金額。入金済みの上に未入金を積む。 */
export function MonthlyChart({ months, year }: { months: Sums[]; year: string }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...months.map(m => m.amount)));
  const height = (value: number) => `${Math.max(0, value) / max * 100}%`;

  return (
    <figure className="grid gap-4" aria-label={`${year} 年の月別の請求金額`}>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: PAID }} />入金済み</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: OPEN }} />未入金</span>
        <span className="ml-auto">単位: 円</span>
      </figcaption>
      <div className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-2">
        <div className="relative h-44 text-right text-xs text-muted-foreground tabular-nums" aria-hidden>
          {[1, 0.5, 0].map(t => <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t) * 100}%` }}>{short(max * t)}</span>)}
        </div>
        <div className="relative h-44">
          {[1, 0.5].map(t => <div key={t} className="absolute inset-x-0 border-t border-dashed border-border" style={{ top: `${(1 - t) * 100}%` }} />)}
          <div className="absolute inset-0 grid grid-cols-12 border-b border-foreground/30">
            {months.map((m, i) => {
              const open = m.amount - m.paid;
              return (
                <div
                  key={i} tabIndex={0} role="img"
                  aria-label={`${i + 1} 月: 請求金額 ${yen.format(m.amount)} 円、うち入金済み ${yen.format(m.paid)} 円、未入金 ${yen.format(open)} 円`}
                  className="relative flex h-full flex-col items-center justify-end gap-0.5 outline-none focus-visible:bg-muted"
                  onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                >
                  {open > 0 && <div className="w-3/5 max-w-7 rounded-t" style={{ height: height(open), background: OPEN }} />}
                  {m.paid > 0 && <div className={cn("w-3/5 max-w-7", open <= 0 && "rounded-t")} style={{ height: height(m.paid), background: PAID }} />}
                  {active === i && (
                    <div
                      style={{ bottom: `calc(${height(m.amount)} + 6px)` }}
                      className={cn(
                        "pointer-events-none absolute z-10 grid min-w-40 gap-0.5 rounded-md border bg-popover px-2.5 py-2 text-xs text-popover-foreground shadow-md",
                        i < 2 ? "left-0" : i > 9 ? "right-0" : "left-1/2 -translate-x-1/2",
                      )}
                    >
                      <span className="font-medium">{year} 年 {i + 1} 月 ({m.count} 件)</span>
                      <span className="flex justify-between gap-3 tabular-nums"><span className="text-muted-foreground">入金済み</span>¥{yen.format(m.paid)}</span>
                      <span className="flex justify-between gap-3 tabular-nums"><span className="text-muted-foreground">未入金</span>¥{yen.format(open)}</span>
                      <span className="flex justify-between gap-3 border-t pt-0.5 font-medium tabular-nums"><span>請求金額</span>¥{yen.format(m.amount)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div />
        <div className="grid grid-cols-12 pt-1 text-center text-xs text-muted-foreground" aria-hidden>
          {months.map((_, i) => <span key={i}>{i + 1}<span className="max-sm:hidden">月</span></span>)}
        </div>
      </div>
    </figure>
  );
}
