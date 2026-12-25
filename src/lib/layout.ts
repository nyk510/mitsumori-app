// 画面で作った体裁 (テンプレート) のデータ形式。長さは mm、文字の大きさは pt。
import { z } from "zod";

const range = (lo: number, hi: number) => z.number().min(lo).max(hi);
const mm = range(-50, 450);
const size = range(0, 450);
const pt = range(4, 96);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const optionalColor = z.union([color, z.literal("")]);
const align = z.enum(["left", "center", "right"]);
const label = z.string().max(50);
const key = z.string().min(1).max(50).regex(/^[^{}]+$/);
const placed = { x: mm, y: mm, w: size, h: size };

const textElement = z.strictObject({
  type: z.literal("text"),
  ...placed,
  text: z.string().max(2000),
  size: pt.default(10.5),
  bold: z.boolean().default(false),
  align: align.default("left"),
  valign: z.enum(["top", "middle", "bottom"]).default("middle"),
  color: color.default("#222222"),
  bg: optionalColor.default(""),
});

const column = z.strictObject({ key, label, w: range(3, 420), align: align.default("left") });

const tableElement = z.strictObject({
  type: z.literal("table"),
  ...placed,
  columns: z.array(column).min(1).max(15),
  rows: z.number().int().min(1).max(60),
  rowH: range(3, 50),
  headH: range(3, 50),
  size: pt.default(9.5),
  headBg: optionalColor.default(""),
  headColor: color.default("#222222"),
  lines: z.enum(["grid", "rows"]).default("grid"),
  lineColor: color.default("#7a8691"),
  stripe: optionalColor.default(""),
});

const totalsElement = z.strictObject({
  type: z.literal("totals"),
  ...placed,
  lines: z.array(z.strictObject({ key, label })).min(1).max(10),
  size: pt.default(10),
  labelBg: optionalColor.default(""),
  lineColor: color.default("#7a8691"),
  boldLast: z.boolean().default(true),
  yen: z.boolean().default(true),
});

/** 枠。高さか幅を 0 にすると線になる。 */
const rectElement = z.strictObject({
  type: z.literal("rect"),
  ...placed,
  stroke: range(0, 5).default(0.2),
  color: color.default("#222222"),
  bg: optionalColor.default(""),
});

const imageElement = z.strictObject({
  type: z.literal("image"),
  ...placed,
  src: z.string().max(1_500_000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/),
});

const element = z.discriminatedUnion("type", [textElement, tableElement, totalsElement, rectElement, imageElement]);

export const layoutSchema = z.strictObject({
  paper: z.enum(["portrait", "landscape"]).default("portrait"),
  font: z.enum(["gothic", "mincho"]).default("gothic"),
  elements: z.array(element).max(300).default([]),
});

export const templateNameSchema = z.string().min(1).max(100);

export type Layout = z.infer<typeof layoutSchema>;
export type LayoutElement = Layout["elements"][number];
export type TextElement = z.infer<typeof textElement>;
export type TableElement = z.infer<typeof tableElement>;
export type TotalsElement = z.infer<typeof totalsElement>;
export type RectElement = z.infer<typeof rectElement>;
export type ImageElement = z.infer<typeof imageElement>;
export type Column = z.infer<typeof column>;
export type Align = z.infer<typeof align>;

/** 保存できる体裁かどうかを確かめ、省かれた値を既定値で埋める。だめなら日本語の説明を付けて投げる。 */
export function parseLayout(value: unknown): Layout {
  const result = layoutSchema.safeParse(value);
  if (result.success) return result.data;
  const where = result.error.issues[0].path;
  const i = where.indexOf("elements");
  if (i < 0) throw new Error(`体裁の「${String(where.at(-1) ?? "内容")}」の値が正しくありません。`);
  const nth = typeof where[i + 1] === "number" ? `${(where[i + 1] as number) + 1} 番目の部品の` : "部品の";
  throw new Error(`${nth}「${String(where.at(-1))}」の値が正しくありません。`);
}

export function parseTemplateName(value: string): string {
  const result = templateNameSchema.safeParse(value.trim());
  if (!result.success) throw new Error("テンプレートの名前を 1〜100 文字で入力してください。");
  return result.data;
}

export const emptyLayout = (): Layout => ({ paper: "portrait", font: "gothic", elements: [] });
