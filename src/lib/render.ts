// 体裁 (layout) と値 (data) から紙面を描く。編集画面・プレビュー・PDF (印刷) がすべてこれを使う。
// 文字を枠に収めるために実際の大きさを測るので、React を通さず DOM を直接組み立てる。
import type { Layout, LayoutElement, TableElement, TextElement, TotalsElement, RectElement, ImageElement } from "./layout";

const TAG = /\{\{\s*([^{}]+?)\s*\}\}/g;
const MIN_PT = 4;
const NEXT_PAGE_TOP = 15, PAGE_BOTTOM = 12; // 2 ページ目以降の上余白、下余白 (mm)

export type RenderData = { fields: Record<string, string>; items: Record<string, string>[] };
type Page = { rows: { from: number; count: number } | null; tableY?: number; shift: number; show: number[]; tail?: number[] };

export function pageSize(layout: Pick<Layout, "paper">) {
  return layout.paper === "landscape" ? { w: 297, h: 210 } : { w: 210, h: 297 };
}
export function tagsIn(text: string): string[] {
  return [...text.matchAll(TAG)].map(m => m[1]);
}
export function tableHeight(t: Pick<TableElement, "headH" | "rows" | "rowH">) {
  return t.headH + t.rows * t.rowH;
}

type Placed = Pick<LayoutElement, "type" | "x" | "y" | "w" | "h">;
type PaginateLayout = { paper: Layout["paper"]; elements: (Placed & Partial<Pick<TableElement, "rows" | "rowH" | "headH">>)[] };

/** 明細の行数に合わせて、表とその下の部品を各ページに割り付ける。 */
export function paginate(layout: PaginateLayout, itemCount: number): Page[] {
  const H = pageSize(layout).h;
  const table = layout.elements.find(e => e.type === "table") as (Placed & Pick<TableElement, "rows" | "rowH" | "headH">) | undefined;
  const all = layout.elements.map((_, i) => i);
  if (!table) return [{ rows: null, shift: 0, show: all }];
  const designedBottom = table.y + tableHeight(table);
  const isTail = (e: Placed) => e !== table && e.y >= designedBottom - 0.01;
  const tail = all.filter(i => isTail(layout.elements[i]));
  const head = all.filter(i => !tail.includes(i));
  const tailHeight = Math.max(0, ...tail.map(i => layout.elements[i].y + layout.elements[i].h - designedBottom));
  // もとの体裁が下余白まで使っていれば、それを尊重する
  const limit = Math.max(H - PAGE_BOTTOM, Math.min(H, designedBottom + tailHeight));
  const fit = (top: number, below: number) => Math.max(0, Math.floor((limit - top - table.headH - below) / table.rowH + 1e-6));

  const pages: { from: number; count: number; top: number }[] = [];
  let from = 0, left = Math.max(table.rows, itemCount), top = table.y;
  while (left > fit(top, tailHeight) && !(itemCount <= table.rows)) {
    // 合計欄だけのページを作らないよう、最後のページに 1 行は残す
    const count = Math.min(fit(top, 0), left - 1);
    if (count < 1 && pages.length) break;
    pages.push({ from, count, top });
    from += count;
    left -= count;
    top = NEXT_PAGE_TOP;
  }
  pages.push({ from, count: left, top });
  return pages.map((p, i) => ({
    rows: { from: p.from, count: p.count },
    tableY: p.top,
    shift: p.top + table.headH + p.count * table.rowH - designedBottom,
    show: all.filter(k => layout.elements[k] === table || (i === 0 && head.includes(k)) || (i === pages.length - 1 && tail.includes(k))),
    tail,
  }));
}

/** 差し込み欄に値を入れる。差し込む値がすべて空の行は、行ごと詰める (「TEL」だけが残ったり、すき間が空いたりしないように)。 */
export function fillText(text: string, fields: Record<string, string>): string {
  return text.split("\n").flatMap(line => {
    const tags = tagsIn(line);
    if (tags.length && tags.every(t => !(fields[t] ?? "").trim())) return [];
    return [line.replace(TAG, (_, t: string) => fields[t] ?? "")];
  }).join("\n");
}

type BoxStyle = { size: number; bold?: boolean; color?: string; align?: "left" | "center" | "right"; valign?: "top" | "middle" | "bottom"; nowrap?: boolean };

/**
 * container に紙面を追加する。data を省くと編集用にタグの名前を表示する。
 * 枠に入りきらない文字は縮め、それでも入らなければ返り値の overflow に加える。
 */
export function render(container: HTMLElement, layout: Layout, data?: RenderData | null) {
  const design = !data, { w, h } = pageSize(layout), overflow: string[] = [];
  const boxes: { outer: HTMLElement; inner: HTMLElement; size: number; text: string }[] = [];
  const items = data?.items ?? [];
  const fields = data?.fields ?? {};
  const pages = paginate(layout, items.length);

  const div = (className: string, style: Partial<CSSStyleDeclaration> = {}) => {
    const e = document.createElement("div");
    e.className = className;
    Object.assign(e.style, style);
    return e;
  };
  const mm = (v: number) => `${v}mm`;
  const chip = (name: string) => {
    const s = document.createElement("span");
    s.className = "tag";
    s.textContent = name;
    return s;
  };
  function box(className: string, text: string, { size, bold, color, align = "left", valign = "middle", nowrap }: BoxStyle) {
    const outer = div(`box ${className}${nowrap ? " nowrap" : ""}`, {
      fontSize: `${size}pt`, fontWeight: bold ? "bold" : "normal", color: color || "",
      alignItems: { top: "flex-start", middle: "center", bottom: "flex-end" }[valign],
      justifyContent: { left: "flex-start", center: "center", right: "flex-end" }[align],
    });
    const inner = div("", { textAlign: align });
    if (design) {
      let at = 0;
      for (const m of text.matchAll(TAG)) {
        inner.append(text.slice(at, m.index), chip(m[1]));
        at = m.index + m[0].length;
      }
      inner.append(text.slice(at));
    } else inner.textContent = text;
    outer.append(inner);
    boxes.push({ outer, inner, size, text });
    return outer;
  }

  const draw = {
    text(e: TextElement) {
      const b = box("el", design ? e.text : fillText(e.text, fields), e);
      b.style.background = e.bg;
      return b;
    },
    rect(e: RectElement) {
      const line = e.w === 0 || e.h === 0, r = div("el");
      if (line) {
        r.style.background = e.color;
        r.style.minWidth = r.style.minHeight = mm(e.stroke);
      } else {
        r.style.background = e.bg;
        if (e.stroke) r.style.border = `${e.stroke}mm solid ${e.color}`;
      }
      return r;
    },
    image(e: ImageElement) {
      const r = div("el"), img = document.createElement("img");
      img.src = e.src;
      img.alt = "";
      img.draggable = false;
      r.append(img);
      return r;
    },
    totals(e: TotalsElement) {
      const r = div("el"), rowH = e.h / e.lines.length, border = `0.2mm solid ${e.lineColor}`;
      e.lines.forEach((l, i) => {
        const bold = e.boldLast && i === e.lines.length - 1;
        const row = div("line-row", { top: mm(i * rowH), height: mm(rowH), borderBottom: border, borderTop: i ? "" : border });
        const label = box("cell", l.label, { size: e.size, bold, align: "center" });
        Object.assign(label.style, { left: "0", width: "45%", background: e.labelBg });
        let text = design ? `{{${l.key}}}` : fields[l.key] ?? "";
        if (!design && text && e.yen) text = text.replace(/^(-?)/, "$1¥");
        const value = box("cell", text, { size: e.size, bold, align: "right", nowrap: true });
        Object.assign(value.style, { left: "45%", right: "0" });
        row.append(label, value);
        r.append(row);
      });
      return r;
    },
    table(e: TableElement, page: Page) {
      const total = e.columns.reduce((s, c) => s + c.w, 0), r = div("el"), border = `0.2mm solid ${e.lineColor}`;
      const rows = page.rows!;
      const addRow = (top: number, height: number, style: Partial<CSSStyleDeclaration>, cell: (c: TableElement["columns"][number]) => HTMLElement) => {
        const row = div("line-row", { top: mm(top), height: mm(height), ...style });
        let x = 0;
        e.columns.forEach((c, i) => {
          const b = cell(c);
          Object.assign(b.style, { left: `${x / total * 100}%`, width: `${c.w / total * 100}%` });
          if (i && e.lines === "grid") b.style.borderLeft = border;
          x += c.w;
          row.append(b);
        });
        r.append(row);
      };
      addRow(0, e.headH, { background: e.headBg }, c => box("cell", c.label, { size: e.size, bold: true, color: e.headColor, align: "center" }));
      for (let i = 0; i < rows.count; i++) {
        const n = rows.from + i, item = items[n];
        addRow(e.headH + i * e.rowH, e.rowH, { borderTop: border, background: n % 2 ? e.stripe : "" }, c =>
          box("cell", design ? (i ? "" : `{{${c.key}}}`) : item?.[c.key] ?? "", { size: e.size, align: c.align, nowrap: ["数量", "単価", "金額", "税率", "No"].includes(c.key) }));
      }
      const frame = div("frame", { borderTop: border, borderBottom: border });
      if (e.lines === "grid") frame.style.borderLeft = frame.style.borderRight = border;
      r.append(frame);
      return r;
    },
  };
  const drawElement = (e: LayoutElement, page: Page): HTMLElement => {
    switch (e.type) {
      case "text": return draw.text(e);
      case "rect": return draw.rect(e);
      case "image": return draw.image(e);
      case "totals": return draw.totals(e);
      case "table": return draw.table(e, page);
    }
  };

  pages.forEach((page, p) => {
    const sheet = div(`page ${layout.font}`, { width: mm(w), height: mm(h) });
    for (const i of page.show) {
      const e = layout.elements[i], node = drawElement(e, page);
      Object.assign(node.style, {
        left: mm(e.x),
        top: mm(e.type === "table" ? page.tableY! : page.tail?.includes(i) ? e.y + page.shift : e.y),
        width: mm(e.w),
        height: mm(e.type === "table" ? e.headH + page.rows!.count * e.rowH : e.h),
      });
      if (design) node.dataset.index = String(i);
      sheet.append(node);
    }
    if (pages.length > 1) sheet.append(Object.assign(div("number"), { textContent: `${p + 1} / ${pages.length}` }));
    container.append(sheet);
  });

  const tooBig = ({ outer, inner }: { outer: HTMLElement; inner: HTMLElement }) => {
    const style = getComputedStyle(outer);
    const width = outer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return inner.offsetHeight > outer.clientHeight + 1 || Math.max(inner.scrollWidth, inner.offsetWidth) > width + 1;
  };
  for (const b of boxes) {
    if (!b.text) continue;
    let size = b.size;
    while (tooBig(b) && size > MIN_PT) {
      size = Math.max(MIN_PT, size - 0.5);
      b.outer.style.fontSize = `${size}pt`;
    }
    if (tooBig(b)) overflow.push(b.text);
  }
  return { pages: pages.length, overflow };
}

/** 紙面を置き場 (desk) の幅に合わせて縮小表示する。 */
export function show(desk: HTMLElement, layout: Layout, data?: RenderData | null, maxScale = 1.25, minScale = 0.3) {
  const { scrollTop, scrollLeft } = desk;
  const zoom = document.createElement("div"), fit = document.createElement("div");
  zoom.className = "zoom";
  fit.className = "fit";
  fit.append(zoom);
  desk.replaceChildren(fit);
  zoom.style.width = "max-content";
  const result = render(zoom, layout, data);
  const scale = Math.min(maxScale, Math.max(minScale, (desk.clientWidth - 40) / zoom.offsetWidth));
  zoom.style.transform = `scale(${scale})`;
  fit.style.width = `${zoom.offsetWidth * scale}px`;
  fit.style.height = `${zoom.offsetHeight * scale}px`;
  Object.assign(desk, { scrollTop, scrollLeft });
  return { ...result, scale };
}

/** いま開いているブラウザーの印刷機能で、紙面だけを印刷する (「PDF に保存」を選べば PDF になる)。 */
export async function printPaper(layout: Layout, data: RenderData, title: string) {
  document.getElementById("print-root")?.remove();
  document.getElementById("print-page")?.remove();
  const root = document.createElement("div");
  root.id = "print-root";
  const style = document.createElement("style");
  style.id = "print-page";
  style.textContent = `@page { size: ${layout.paper === "landscape" ? "297mm 210mm" : "210mm 297mm"}; margin: 0; }`;
  document.head.append(style);
  document.body.append(root);
  render(root, layout, data);
  await Promise.all([...root.querySelectorAll("img")].map(img => img.decode().catch(() => undefined)));

  const before = document.title;
  document.title = title; // 保存するときのファイル名になる
  const cleanup = () => {
    document.title = before;
    root.remove();
    style.remove();
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
}
