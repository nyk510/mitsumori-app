"use client";

// 体裁の編集画面の右側。選んだ部品の内容・見た目・位置を変える。
import { useId, useRef, useState, type ReactNode } from "react";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  clamp, column, COLUMN_KEYS, fitTable, growForText, isLine, moneyFields, moveTo, round, setHeight, setWidth, singleFields, tagName, TYPE_LABEL,
  type Apply,
} from "@/lib/editor";
import type { Kind } from "@/lib/kind";
import type { Layout, LayoutElement, TableElement, TextElement, TotalsElement } from "@/lib/layout";
import { pageSize } from "@/lib/render";

type Props = {
  /** 見積書用か請求書用か。差し込める項目が変わる。 */
  kind: Kind;
  layout: Layout;
  selection: number[];
  change: (apply: Apply, key?: string) => void;
  onDuplicate: () => void;
  onReorder: (front: boolean) => void;
  onAlign: (edge: "left" | "right" | "top") => void;
  onRemove: () => void;
  onProblem: (text: string) => void;
};

export function PropsPanel(props: Props) {
  const { layout, selection, onDuplicate, onReorder, onAlign, onRemove } = props;
  const actions = (
    <div className="flex flex-wrap gap-1.5">
      <Button variant="outline" size="sm" onClick={onDuplicate}>複製</Button>
      <Button variant="outline" size="sm" onClick={() => onReorder(true)}>前面へ</Button>
      <Button variant="outline" size="sm" onClick={() => onReorder(false)}>背面へ</Button>
      <Button variant="destructive" size="sm" onClick={onRemove}>削除</Button>
    </div>
  );
  if (!selection.length) {
    return (
      <div className="grid gap-2">
        <h2 className="font-medium">設定</h2>
        <p className="text-sm text-muted-foreground">
          部品を押すと、ここで内容や大きさを変えられます。ドラッグで動かし、右下の角で大きさを変えます。Shift を押しながら選ぶと、まとめて動かせます。
        </p>
      </div>
    );
  }
  if (selection.length > 1) {
    return (
      <div className="grid gap-4">
        <h2 className="font-medium">{selection.length} 個を選択中</h2>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" onClick={() => onAlign("left")}>左をそろえる</Button>
          <Button variant="outline" size="sm" onClick={() => onAlign("right")}>右をそろえる</Button>
          <Button variant="outline" size="sm" onClick={() => onAlign("top")}>上をそろえる</Button>
        </div>
        {actions}
      </div>
    );
  }
  const index = selection[0], element = layout.elements[index];
  if (!element) return null;
  return (
    <div className="grid gap-4">
      <h2 className="font-medium">{TYPE_LABEL[element.type]}</h2>
      {/* 部品を選び直したら、入力途中の値を捨てる */}
      <ElementProps key={index} {...props} index={index} element={element} />
      {actions}
    </div>
  );
}

function ElementProps({ kind, layout, index, element: e, change, onProblem }: Props & { index: number; element: LayoutElement }) {
  const { w: W, h: H } = pageSize(layout);
  /** 続けて打った変更は、元に戻すとき 1 回分になる。 */
  const edit = <T extends LayoutElement = LayoutElement>(name: string, action: (el: T, layout: Layout) => void) =>
    change(draft => action(draft.elements[index] as T, draft), `${index}.${name}`);
  /** 1 回ごとに元に戻せる変更。 */
  const update = <T extends LayoutElement = LayoutElement>(action: (el: T, layout: Layout) => void) =>
    change(draft => action(draft.elements[index] as T, draft));
  const set = (name: string) => (value: unknown) => edit(name, el => { (el as unknown as Record<string, unknown>)[name] = value; });

  const geometry = (
    <>
      <NumberField label="左から (mm)" value={e.x} min={0} max={W} step={0.5} onCommit={v => edit("x", (el, l) => moveTo(l, el, v, el.y))} />
      <NumberField label="上から (mm)" value={e.y} min={0} max={H} step={0.5} onCommit={v => edit("y", (el, l) => moveTo(l, el, el.x, v))} />
      {!(isLine(e) && e.w === 0) && (
        <NumberField label="幅 (mm)" value={e.w} min={3} max={W} step={0.5} onCommit={v => edit("w", (el, l) => setWidth(l, el, v))} />
      )}
      {e.type !== "table" && !(isLine(e) && e.h === 0) && (
        <NumberField label="高さ (mm)" value={e.h} min={3} max={H} step={0.5} onCommit={v => edit("h", (el, l) => setHeight(l, el, v))} />
      )}
    </>
  );

  return (
    <div className="grid grid-cols-2 gap-x-2.5 gap-y-3">
      {e.type === "text" && <TextProps kind={kind} e={e} edit={edit} set={set} />}
      {e.type === "table" && <TableProps e={e} W={W} edit={edit} update={update} set={set} onProblem={onProblem} />}
      {e.type === "totals" && (
        <>
          <ListField
            title="行" rows={e.lines} options={moneyFields(kind)} onProblem={onProblem}
            onLabel={(i, label) => edit<TotalsElement>(`label${i}`, el => { el.lines[i].label = label; })}
            onChange={action => update<TotalsElement>(el => action(el.lines))}
            make={key => ({ key, label: key })}
          />
          <NumberField label="文字の大きさ" value={e.size} min={4} max={96} step={0.5} onCommit={set("size")} />
          <ColorField label="罫線の色" value={e.lineColor} onChange={set("lineColor")} />
          <ColorField label="見出しの背景" value={e.labelBg} optional onChange={set("labelBg")} />
          <div className="grid content-end gap-2">
            <CheckField label="最後の行を太字" checked={e.boldLast} onChange={set("boldLast")} />
            <CheckField label="¥ を付ける" checked={e.yen} onChange={set("yen")} />
          </div>
        </>
      )}
      {e.type === "rect" && (
        <>
          <NumberField label="線の太さ" value={e.stroke} min={isLine(e) ? 0.1 : 0} max={5} step={0.1} onCommit={set("stroke")} />
          <ColorField label="線の色" value={e.color} onChange={set("color")} />
          {!isLine(e) && <ColorField label="背景の色" value={e.bg} optional onChange={set("bg")} />}
        </>
      )}
      {geometry}
    </div>
  );
}

type Edit = <T extends LayoutElement = LayoutElement>(name: string, action: (el: T, layout: Layout) => void) => void;
type Update = <T extends LayoutElement = LayoutElement>(action: (el: T, layout: Layout) => void) => void;
type Setter = (name: string) => (value: unknown) => void;

function TextProps({ kind, e, edit, set }: { kind: Kind; e: TextElement; edit: Edit; set: Setter }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null);
  const id = useId();
  const write = (value: string) => edit<TextElement>("text", el => { el.text = value; growForText(el); });
  const insert = (name: string) => {
    const node = area.current!, tag = `{{${name}}}`;
    caret.current = node.selectionStart + tag.length;
    write(e.text.slice(0, node.selectionStart) + tag + e.text.slice(node.selectionEnd));
  };
  return (
    <>
      <div className="col-span-2 grid gap-1.5">
        <Label htmlFor={id}>内容</Label>
        <Textarea id={id} ref={area} rows={4} maxLength={2000} value={e.text} onChange={event => write(event.target.value)} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="justify-self-start"><PlusIcon data-icon="inline-start" />項目を差し込む</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-auto"
            onCloseAutoFocus={event => { // 差し込んだ直後から、続きを打てるようにする
              if (caret.current === null) return;
              event.preventDefault();
              area.current?.focus();
              area.current?.setSelectionRange(caret.current, caret.current);
              caret.current = null;
            }}
          >
            {singleFields(kind).map(name => <DropdownMenuItem key={name} onSelect={() => insert(name)}>{name}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <NumberField label="文字の大きさ" value={e.size} min={4} max={96} step={0.5} onCommit={v => edit<TextElement>("size", el => { el.size = v; growForText(el); })} />
      <div className="grid content-end pb-1.5"><CheckField label="太字" checked={e.bold} onChange={set("bold")} /></div>
      <ChoiceField label="横位置" value={e.align} options={{ left: "左", center: "中央", right: "右" }} onChange={set("align")} />
      <ChoiceField label="縦位置" value={e.valign} options={{ top: "上", middle: "中央", bottom: "下" }} onChange={set("valign")} />
      <ColorField label="文字の色" value={e.color} onChange={set("color")} />
      <ColorField label="背景の色" value={e.bg} optional onChange={set("bg")} />
    </>
  );
}

function TableProps({ e, W, edit, update, set, onProblem }: { e: TableElement; W: number; edit: Edit; update: Update; set: Setter; onProblem: (text: string) => void }) {
  const fixWidth = (el: TableElement, layout: Layout) => setWidth(layout, el, Math.min(el.w, W - el.x));
  const size = (name: "rows" | "rowH" | "headH") => (v: number) =>
    edit<TableElement>(name, el => { el[name] = name === "rows" ? Math.round(v) : v; fitTable(el); });
  return (
    <>
      <ListField
        title="列" rows={e.columns} options={COLUMN_KEYS} custom onProblem={onProblem}
        onLabel={(i, label) => edit<TableElement>(`label${i}`, el => { el.columns[i].label = label; })}
        onChange={action => update<TableElement>((el, layout) => { action(el.columns); fixWidth(el, layout); })}
        make={column}
        extra={(c, i) => (
          <>
            <Input
              key={c.w} type="number" min={3} max={200} step={1} defaultValue={Math.round(c.w * 10) / 10} title="幅 (mm)" aria-label={`${c.key} の幅`} className="h-7"
              onBlur={event => {
                const v = clamp(Number(event.target.value) || c.w, 3, 200);
                if (v !== c.w) update<TableElement>((el, layout) => {
                  el.columns[i].w = v;
                  el.w = round(el.columns.reduce((s, x) => s + x.w, 0));
                  fixWidth(el, layout);
                });
              }}
              onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
            />
            <Select value={c.align} onValueChange={v => edit<TableElement>(`align${i}`, el => { el.columns[i].align = v as typeof c.align; })}>
              <SelectTrigger size="sm" className="w-full" aria-label={`${c.key} の寄せ方`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="left">左寄せ</SelectItem>
                <SelectItem value="center">中央</SelectItem>
                <SelectItem value="right">右寄せ</SelectItem>
              </SelectContent>
            </Select>
          </>
        )}
      />
      <NumberField label="行数" value={e.rows} min={1} max={60} step={1} onCommit={size("rows")} />
      <NumberField label="行の高さ" value={e.rowH} min={3} max={50} step={0.5} onCommit={size("rowH")} />
      <NumberField label="見出しの高さ" value={e.headH} min={3} max={50} step={0.5} onCommit={size("headH")} />
      <NumberField label="文字の大きさ" value={e.size} min={4} max={96} step={0.5} onCommit={set("size")} />
      <ChoiceField label="罫線" value={e.lines} options={{ grid: "格子", rows: "横線だけ" }} onChange={set("lines")} />
      <ColorField label="罫線の色" value={e.lineColor} onChange={set("lineColor")} />
      <ColorField label="見出しの背景" value={e.headBg} optional onChange={set("headBg")} />
      <ColorField label="見出しの文字" value={e.headColor} onChange={set("headColor")} />
      <ColorField label="1 行おきの色" value={e.stripe} optional onChange={set("stripe")} />
      <p className="col-span-2 text-xs text-muted-foreground">
        明細が行数より多いときは行が増え、表より下の部品はその分だけ下がります。入りきらなければ次のページに続きます。
      </p>
    </>
  );
}

// --- 入力の部品 ---
function Field({ label, htmlFor, wide, children }: { label: string; htmlFor?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "col-span-2 grid gap-1.5" : "grid content-start gap-1.5"}>
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

/** 打っている途中は打ったままを表示し、範囲に収まる値だけを反映する。欄を離れたら範囲に直す。 */
function NumberField({ label, value, min, max, step, onCommit }: { label: string; value: number; min: number; max: number; step: number; onCommit: (value: number) => void }) {
  const id = useId();
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <Field label={label} htmlFor={id}>
      <Input
        id={id} type="number" min={min} max={max} step={step} value={typing ?? String(round(value))}
        onChange={event => {
          setTyping(event.target.value);
          if (event.target.value !== "" && event.target.checkValidity()) onCommit(Number(event.target.value));
        }}
        onBlur={event => {
          if (typing !== null && event.target.value !== "" && !event.target.validity.badInput) onCommit(clamp(Number(event.target.value), min, max));
          setTyping(null);
        }}
      />
    </Field>
  );
}

function ChoiceField({ label, value, options, onChange }: { label: string; value: string; options: Record<string, string>; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(options).map(([v, text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
  );
}

function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={v => onChange(v === true)} />
      <Label htmlFor={id} className="font-normal">{label}</Label>
    </div>
  );
}

/** optional のときは、チェックを外すと「色なし」になる。 */
function ColorField({ label, value, optional, onChange }: { label: string; value: string; optional?: boolean; onChange: (value: string) => void }) {
  const id = useId();
  const [last, setLast] = useState(value || "#ffffff");
  return (
    <Field label={label} htmlFor={id}>
      <div className="flex items-center gap-2">
        {optional && <Checkbox checked={!!value} aria-label={`${label}を付ける`} onCheckedChange={v => onChange(v === true ? last : "")} />}
        <input
          id={id} type="color" value={value || last}
          className="h-8 min-w-0 flex-1 cursor-pointer rounded-lg border border-input bg-transparent p-1"
          onChange={event => { setLast(event.target.value); onChange(event.target.value); }}
        />
      </div>
    </Field>
  );
}

type Row = { key: string; label: string };

/** 列や行の一覧。見出し、並べ替え、取り外し、追加。 */
function ListField<T extends Row>({ title, rows, options, custom, extra, make, onLabel, onChange, onProblem }: {
  title: string;
  rows: T[];
  options: string[];
  /** 一覧にない名前の列も作れる。 */
  custom?: boolean;
  extra?: (row: T, index: number) => ReactNode;
  make: (key: string) => T;
  onLabel: (index: number, label: string) => void;
  onChange: (action: (rows: T[]) => void) => void;
  onProblem: (text: string) => void;
}) {
  const [naming, setNaming] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const wantName = useRef(false);
  const rest = options.filter(o => !rows.some(r => r.key === o));
  const append = (key: string) => {
    if (rows.some(r => r.key === key)) return onProblem(`「${key}」の${title}はすでにあります。`);
    onChange(list => { list.push(make(key)); });
  };
  const swap = (i: number, j: number) => onChange(list => { [list[i], list[j]] = [list[j], list[i]]; });
  return (
    <div className="col-span-2 grid gap-1.5">
      <Label className="text-xs text-muted-foreground">{title}</Label>
      <div className="grid gap-1.5">
        {rows.map((r, i) => (
          <div key={`${r.key}:${i}`} className="grid grid-cols-2 gap-1.5 rounded-lg border p-1.5">
            <span className="self-center truncate pl-1 text-sm">{r.key}</span>
            <Input className="h-7" value={r.label} maxLength={50} title="見出し" aria-label={`${r.key} の見出し`} onChange={event => onLabel(i, event.target.value)} />
            {extra?.(r, i)}
            <div className="col-span-2 flex gap-1">
              <Button variant="outline" size="icon-xs" aria-label={`${r.key} を前へ`} disabled={!i} onClick={() => swap(i, i - 1)}><ArrowUpIcon /></Button>
              <Button variant="outline" size="icon-xs" aria-label={`${r.key} を後ろへ`} disabled={i === rows.length - 1} onClick={() => swap(i, i + 1)}><ArrowDownIcon /></Button>
              <Button variant="ghost" size="xs" className="ml-auto text-destructive" disabled={rows.length === 1} onClick={() => onChange(list => { list.splice(i, 1); })}>
                <XIcon data-icon="inline-start" />外す
              </Button>
            </div>
          </div>
        ))}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="justify-self-start" disabled={!rest.length && !custom}><PlusIcon data-icon="inline-start" />{title}を追加</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="w-auto"
          onCloseAutoFocus={event => { // メニューを閉じたら、そのまま名前を打てるようにする
            if (!wantName.current) return;
            wantName.current = false;
            event.preventDefault();
            nameInput.current?.focus();
          }}
        >
          {rest.map(o => <DropdownMenuItem key={o} onSelect={() => append(o)}>{o}</DropdownMenuItem>)}
          {custom && (
            <>
              {rest.length > 0 && <DropdownMenuSeparator />}
              <DropdownMenuItem onSelect={() => { wantName.current = true; setNaming(true); }}>独自の列…</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {naming && (
        <Input
          ref={nameInput} placeholder="独自の列の名前を入力して Enter" maxLength={30} aria-label="独自の列の名前"
          onKeyDown={event => {
            const key = tagName(event.currentTarget.value);
            if (event.key === "Escape") setNaming(false);
            if (event.key === "Enter" && !event.nativeEvent.isComposing && key) {
              append(key);
              setNaming(false);
            }
          }}
        />
      )}
    </div>
  );
}
