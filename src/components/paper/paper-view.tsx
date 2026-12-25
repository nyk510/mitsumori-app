"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { cn } from "cn";

import type { Layout } from "@/lib/layout";
import { show, type RenderData } from "@/lib/render";

type Props = {
  layout: Layout;
  /** 省くと、体裁の編集用に項目の名前を表示する。 */
  data?: RenderData | null;
  maxScale?: number;
  /** 一覧用の小さな表示。1 ページ目だけを出し、操作は受け付けない。 */
  thumb?: boolean;
  className?: string;
  /** 枠に入りきらなかった文字。 */
  onOverflow?: (texts: string[]) => void;
};

/** 紙面を、置き場の幅に合わせて表示する。 */
export function PaperView({ layout, data, maxScale = 1.25, thumb, className, onOverflow }: Props) {
  const desk = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const report = useEffectEvent((texts: string[]) => onOverflow?.(texts));

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(desk.current!);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!width) return;
    const { overflow } = show(desk.current!, layout, data, thumb ? 1 : maxScale, thumb ? 0.05 : 0.3);
    report(overflow);
  }, [layout, data, maxScale, thumb, width]);

  return <div ref={desk} className={cn("desk", thumb && "thumb", className)} aria-hidden={thumb} />;
}
