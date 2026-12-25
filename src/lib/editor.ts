// 体裁の編集画面の中身。部品の作成・移動・大きさの変更と、元に戻すための履歴。画面 (React) には依存しない。
import { KIND, type Kind } from "./kind";
import type { Align, Column, Layout, LayoutElement, TableElement, TextElement } from "./layout";
import { COMPANY_FIELDS, CUSTOMER_FIELDS } from "./party";
import { pageSize, tableHeight } from "./render";

const MONEY = ["合計", "小計", "消費税", "10%対象額", "10%消費税", "8%対象額", "8%消費税", "非課税対象額"];
/** 計算で決まる項目。請求書では、源泉徴収税と、それを差し引いた請求金額も置ける。 */
export const moneyFields = (kind: Kind) => (kind === "invoice" ? [...MONEY, "源泉徴収税", "請求金額"] : MONEY);
const isMoney = (name: string) => moneyFields("invoice").includes(name);
/** 差し込める項目。書類ごとに入力するもの、登録した自社情報から入るもの、計算で決まるもの。 */
export const fieldGroups = (kind: Kind) => [
  { label: `${KIND[kind].name}ごとに入力`, fields: [...CUSTOMER_FIELDS, "件名", KIND[kind].number, KIND[kind].date, KIND[kind].due, "備考"] },
  { label: "自社情報 (登録した内容が入る)", fields: COMPANY_FIELDS, company: true },
  { label: "計算結果", fields: moneyFields(kind) },
];
export const singleFields = (kind: Kind) => fieldGroups(kind).flatMap(g => g.fields);
const COLUMN: Record<string, [number, Align]> = {
  No: [9, "center"], 品名: [70, "left"], 数量: [16, "right"], 単位: [13, "center"], 単価: [24, "right"], 税率: [13, "center"], 金額: [25, "right"], 軽減: [8, "center"],
};
export const COLUMN_KEYS = Object.keys(COLUMN);
export const column = (key: string): Column => ({ key, label: key === "軽減" ? "" : key, w: COLUMN[key]?.[0] ?? 30, align: COLUMN[key]?.[1] ?? "left" });
export const TYPE_LABEL: Record<LayoutElement["type"], string> = { text: "文字", table: "明細表", totals: "合計欄", rect: "枠・線", image: "画像" };
export const PX_PER_MM = 96 / 25.4;

export const round = (v: number) => Math.round(v * 100) / 100;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const cloneElement = <T extends LayoutElement>(e: T): T => JSON.parse(JSON.stringify(e));
export const tagName = (input: string) => input.replace(/[{}]/g, "").trim();

// --- 位置と大きさ ---
export function moveTo(layout: Layout, e: LayoutElement, x: number, y: number) {
  const { w, h } = pageSize(layout);
  e.x = round(clamp(x, 0, Math.max(0, w - e.w)));
  e.y = round(clamp(y, 0, Math.max(0, h - e.h)));
}
export const isLine = (e: LayoutElement) => e.type === "rect" && (e.w === 0 || e.h === 0);

export function setWidth(layout: Layout, e: LayoutElement, width: number, from: LayoutElement = e) {
  const vertical = isLine(e) && e.w === 0;
  const w = round(clamp(width, vertical ? 0 : 3, pageSize(layout).w - e.x));
  if (vertical) return;
  if (e.type === "table" && from.type === "table") { // 列の幅の比率を保つ
    const before = from.columns.map(c => c.w), total = before.reduce((s, c) => s + c, 0);
    e.columns.forEach((c, i) => { c.w = Math.max(3, round(before[i] * w / total)); });
    e.w = round(e.columns.reduce((s, c) => s + c.w, 0));
  } else e.w = w;
}
export function setHeight(layout: Layout, e: LayoutElement, h: number) {
  if (isLine(e) && e.h === 0) return;
  if (e.type === "table") { // 高さは行数で決まる
    e.rows = clamp(Math.round((h - e.headH) / e.rowH), 1, 60);
    e.h = round(tableHeight(e));
  } else e.h = round(clamp(h, 3, pageSize(layout).h - e.y));
}
export function fitTable(e: TableElement) {
  e.h = round(tableHeight(e));
}
/** 文字を大きくしたり行を増やしたりしたとき、枠が足りなければ広げる。 */
export function growForText(e: TextElement) {
  const need = e.size * 0.3528 * 1.35 * e.text.split("\n").length + 0.5;
  if (e.h < need) e.h = Math.ceil(need);
}

// --- 部品を作る ---
/** 新しい部品は、選択中の部品 (base) のすぐ下か、いまある部品の下に置く。 */
function nextPlace(layout: Layout, base: LayoutElement | undefined, w: number, h: number) {
  const { w: W, h: H } = pageSize(layout);
  const bottom = Math.max(15, ...layout.elements.map(e => e.y + e.h + 2));
  const x = base ? base.x : 20, y = base ? base.y + base.h + 1 : bottom;
  return { x: clamp(x, 0, Math.max(0, W - w)), y: round(clamp(y, 0, H - h)), w, h };
}
type Make = (layout: Layout, base?: LayoutElement) => LayoutElement;

const text = (content: string, w = 80, h = 7, extra: Partial<TextElement> = {}): Make => (layout, base) => ({
  type: "text", ...nextPlace(layout, base, w, h), text: content, size: 10.5, bold: false, align: "left", valign: "middle", color: "#222222", bg: "", ...extra,
});
const line = (w: number, h: number, stroke: number): Make => (layout, base) => ({
  type: "rect", ...nextPlace(layout, base, w, h), stroke, color: "#222222", bg: "",
});

export const PARTS: Record<string, Make> = {
  文字: text("文字を入力"),
  明細表: (layout, base) => ({
    type: "table", ...nextPlace(layout, base, 170, 88), columns: ["No", "品名", "数量", "単位", "単価", "税率", "金額"].map(column),
    rows: 10, rowH: 8, headH: 8, size: 9.5, headBg: "#e8edf0", headColor: "#222222", lines: "grid", lineColor: "#7a8691", stripe: "",
  }),
  合計欄: (layout, base) => ({
    type: "totals", ...nextPlace(layout, base, 70, 24), lines: ["小計", "消費税", "合計"].map(key => ({ key, label: key })),
    size: 10.5, labelBg: "", lineColor: "#7a8691", boldLast: true, yen: true,
  }),
  横線: line(80, 0, 0.3),
  縦線: line(0, 40, 0.3),
  枠: line(80, 30, 0.2),
};

/** 入力項目 (「宛先」など) を差し込んだ文字の部品。 */
export function fieldPart(name: string): Make {
  const tag = `{{${name}}}`;
  const content = ({
    宛先: `${tag} {{敬称}}`, 敬称: tag, 担当者: `${tag} 様`, 宛先郵便番号: tag, 宛先住所: tag, 備考: tag,
    自社名: tag, 自社郵便番号: tag, 自社住所: tag, 自社電話番号: `TEL ${tag}`, 自社FAX: `FAX ${tag}`, 自社メール: tag, 登録番号: `登録番号 ${tag}`, 振込先: tag,
  } as Record<string, string>)[name] ?? `${name}：${isMoney(name) ? `¥${tag}` : tag}`;
  if (name === "備考") return text(content, 120, 25, { valign: "top" });
  if (name === "振込先") return text(content, 120, 18, { valign: "top" });
  return name === "自社名" ? text(content, 80, 7, { bold: true }) : text(content);
}
/** 自社情報をひとまとめにした文字の部品。登録していない行は、紙面に出ない。 */
export const companyPart: Make = text(
  "{{自社郵便番号}}\n{{自社住所}}\nTEL {{自社電話番号}}\nFAX {{自社FAX}}\n{{自社メール}}\n登録番号 {{登録番号}}", 80, 28, { size: 9, valign: "top" },
);
export const imagePart = (src: string, ratio: number): Make => (layout, base) => ({
  type: "image", ...nextPlace(layout, base, 30, round(30 * ratio)), src,
});

/** 用紙の向きを変えたとき、紙からはみ出す部品を内側に収める。 */
export function setPaper(layout: Layout, paper: Layout["paper"]) {
  layout.paper = paper;
  const { w } = pageSize(layout);
  for (const e of layout.elements) {
    if (e.x + e.w > w) {
      moveTo(layout, e, e.x, e.y);
      if (e.w > w) setWidth(layout, e, w - e.x);
    }
    moveTo(layout, e, e.x, e.y);
  }
}

// --- 状態と履歴 ---
export type EditorState = {
  layout: Layout;
  /** 選択中の部品の番号。 */
  selection: number[];
  past: string[];
  future: string[];
  /** 直前の変更の種類。少し間が空くと settle で消え、次の変更は別の履歴になる。 */
  lastEdit: { key: string | null } | null;
};
export type Apply = (layout: Layout, selection: number[]) => number[] | void;
export type EditorAction =
  /** 変更は必ずこれを通す。同じ key の続けた変更 (文字入力など) は 1 回分の履歴にまとめる。apply は選択を変えるときだけ番号を返す。 */
  | { type: "change"; key?: string | null; apply: Apply }
  | { type: "settle" }
  | { type: "select"; selection: number[] }
  /** ドラッグ中の見た目だけの更新。終わったら commit で、ドラッグ前の状態を履歴に積む。 */
  | { type: "drag"; layout: Layout }
  | { type: "commit"; before: string }
  | { type: "undo" }
  | { type: "redo" };

export const initialState = (layout: Layout): EditorState => ({ layout, selection: [], past: [], future: [], lastEdit: null });
const HISTORY = 100;

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "change": {
      const before = JSON.stringify(state.layout);
      const merge = !!action.key && state.lastEdit?.key === action.key;
      const layout = JSON.parse(before) as Layout;
      const selection = action.apply(layout, state.selection) ?? state.selection;
      return {
        layout, selection, future: [],
        past: merge ? state.past : [...state.past, before].slice(-HISTORY),
        lastEdit: { key: action.key ?? null },
      };
    }
    case "settle":
      return state.lastEdit ? { ...state, lastEdit: null } : state;
    case "select":
      return { ...state, selection: action.selection };
    case "drag":
      return { ...state, layout: action.layout };
    case "commit":
      return { ...state, past: [...state.past, action.before].slice(-HISTORY), future: [], lastEdit: null };
    case "undo":
    case "redo": {
      const [from, to] = action.type === "undo" ? [state.past, state.future] : [state.future, state.past];
      if (!from.length) return state;
      const layout = JSON.parse(from[from.length - 1]) as Layout;
      const rest = from.slice(0, -1), pushed = [...to, JSON.stringify(state.layout)];
      return {
        layout, selection: [], lastEdit: null,
        past: action.type === "undo" ? rest : pushed,
        future: action.type === "undo" ? pushed : rest,
      };
    }
  }
}
