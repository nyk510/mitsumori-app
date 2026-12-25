"use client";

// 画面上で体裁 (テンプレート) を作るエディター。
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useDeferredValue, useEffect, useEffectEvent, useLayoutEffect, useMemo, useReducer, useRef, useState,
  type ChangeEvent, type PointerEvent as ReactPointerEvent,
} from "react";
import { ArrowLeftIcon, FilePlus2Icon, Redo2Icon, SaveIcon, Undo2Icon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getTemplate, saveTemplate } from "@/lib/db";
import {
  companyPart, editorReducer, type EditorState, fieldGroups, fieldPart, imagePart, initialState, moveTo, PARTS, PX_PER_MM, round, setHeight, setPaper, setWidth, tagName,
  cloneElement, type Apply,
} from "@/lib/editor";
import { KIND, toInvoiceLayout, type Kind } from "@/lib/kind";
import { emptyLayout, type Layout, type LayoutElement } from "@/lib/layout";
import { show } from "@/lib/render";
import { confirmLeave, useUnsavedGuard } from "@/lib/unsaved";

import { PropsPanel } from "./props-panel";

type Initial = { id: string | null; kind: Kind; name: string; layout: Layout; /** 初めての保存をまたいで引き継ぐ、選択と「元に戻す」の履歴。 */ state?: EditorState };
type Note = { text: string; bad?: boolean } | null;
const message = (e: unknown) => (e instanceof Error ? e.message : "処理に失敗しました。");
const guard = (event: { preventDefault(): void }) => { if (!confirmLeave()) event.preventDefault(); };

// 新しく作ったテンプレートを初めて保存すると、URL が変わって画面を開き直す。そのとき読み込みを待たせないための控え。
const justSaved = new Map<string, Initial>();

type LoaderProps = {
  /** 保存済みのテンプレートを開くとき。 */
  templateId?: string;
  /** このテンプレートの写しから作り始めるとき。 */
  from?: string | null;
  /** 新しく作るテンプレートの種類。見積書の写しに "invoice" を指定すると、請求書用に書き換えた写しになる。 */
  kind?: Kind | null;
};

export function TemplateEditorLoader({ templateId, from, kind }: LoaderProps) {
  const router = useRouter();
  const [initial, setInitial] = useState<Initial | null>(() => (templateId && justSaved.get(templateId)) || null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (templateId) justSaved.delete(templateId);
    if (initial) return; // 読み込みは 1 回だけ。「戻る」で復元された画面では、編集中の内容をそのまま使う
    let cancelled = false;
    (async () => {
      try {
        const sourceId = templateId ?? from;
        const source = sourceId ? await getTemplate(sourceId) : null;
        if (cancelled) return;
        if (sourceId && !source) return setProblem("テンプレートが見つかりません。削除されたか、別のアカウントで作られたものです。");
        if (templateId && source!.builtin) return router.replace(`/templates/new?from=${templateId}`); // 見本は写しを編集する
        const plain = source?.name.replace(/^見本: /, "") ?? "";
        setInitial(
          templateId ? { id: source!.id, kind: source!.kind, name: source!.name, layout: source!.layout }
            : source && source.kind === "quote" && kind === "invoice"
              ? { id: null, kind, name: `${plain.replace(/見積書?/g, "請求書")} (請求書用)`, layout: toInvoiceLayout(source.layout) }
              : source ? { id: null, kind: source.kind, name: `${plain} の写し`, layout: source.layout }
                : { id: null, kind: kind ?? "quote", name: `新しい${KIND[kind ?? "quote"].paper}テンプレート`, layout: emptyLayout() },
        );
      } catch (e) {
        if (!cancelled) setProblem(message(e));
      }
    })();
    return () => { cancelled = true; };
  }, [templateId, from, kind, router, initial]);

  if (problem) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-lg font-medium">読み込めませんでした</h1>
        <p className="text-sm text-muted-foreground">{problem}</p>
        <Button asChild variant="outline"><Link href="/templates">テンプレートの一覧へ</Link></Button>
      </div>
    );
  }
  if (!initial) return <TemplateEditorLoading />;
  return <TemplateEditor initial={initial} />;
}

export function TemplateEditorLoading() {
  return (
    <div className="grid flex-1 gap-4 p-4 lg:grid-cols-[13.5rem_1fr_18.5rem]">
      <Skeleton className="hidden lg:block" /><Skeleton className="min-h-96" /><Skeleton className="hidden lg:block" />
    </div>
  );
}

type Drag = { mode: string; x: number; y: number; base: Layout; indices: number[]; from: LayoutElement[]; moved: boolean };

function TemplateEditor({ initial }: { initial: Initial }) {
  const router = useRouter();
  const [state, dispatch] = useReducer(editorReducer, initial, start => start.state ?? initialState(start.layout));
  const { layout, selection } = state;
  const [name, setName] = useState(initial.name);
  const [id] = useState(initial.id);
  const kind = initial.kind;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(initial.layout.elements.length ? null : { text: "左の「部品を追加」から始めてください。" });
  const [custom, setCustom] = useState("");

  // 保存した内容との比較は重い (画像を含む) ので、操作が落ち着いてから行う
  const settled = useDeferredValue(layout);
  const currentKey = useMemo(() => JSON.stringify([name, settled]), [name, settled]);
  const [savedKey, setSavedKey] = useState(() => JSON.stringify([initial.name, initial.layout]));
  const dirty = currentKey !== savedKey;
  useUnsavedGuard(dirty);

  // --- 変更 ---
  const change = (apply: Apply, key?: string) => {
    dispatch({ type: "change", key, apply });
    setNote(null);
  };
  // 同じ種類の変更 (文字入力など) が 1 秒とぎれたら、そこで履歴を区切る
  useEffect(() => {
    if (!state.lastEdit) return;
    const timer = setTimeout(() => dispatch({ type: "settle" }), 1000);
    return () => clearTimeout(timer);
  }, [state.lastEdit]);
  const add = (make: (layout: Layout, base?: LayoutElement) => LayoutElement) => change((draft, picked) => {
    draft.elements.push(make(draft, draft.elements[picked[0]]));
    return [draft.elements.length - 1];
  });
  const addPart = (part: string) => {
    if (part === "明細表" && layout.elements.some(e => e.type === "table")) return setNote({ text: "明細表は 1 つだけ置けます。", bad: true });
    add(PARTS[part]);
  };
  const addCustom = () => {
    const field = tagName(custom);
    if (!field) return setNote({ text: "独自の項目の名前を入力してください。", bad: true });
    add(fieldPart(field));
    setCustom("");
  };
  const remove = () => {
    if (selection.length) change((draft, picked) => {
      draft.elements = draft.elements.filter((_, i) => !picked.includes(i));
      return [];
    });
  };
  const duplicate = () => {
    if (!selection.some(i => layout.elements[i].type !== "table")) return; // 明細表は 1 つだけ
    change((draft, picked) => {
      const copies = picked.map(i => draft.elements[i]).filter(e => e.type !== "table").map(cloneElement);
      copies.forEach(e => moveTo(draft, e, e.x + 5, e.y + 5));
      const start = draft.elements.length;
      draft.elements.push(...copies);
      return copies.map((_, i) => start + i);
    });
  };
  const reorder = (front: boolean) => change((draft, picked) => {
    const chosen = picked.map(i => draft.elements[i]), rest = draft.elements.filter(e => !chosen.includes(e));
    draft.elements = front ? [...rest, ...chosen] : [...chosen, ...rest];
    return chosen.map(e => draft.elements.indexOf(e));
  });
  const align = (edge: "left" | "right" | "top") => change((draft, picked) => {
    const all = picked.map(i => draft.elements[i]);
    const to = { left: Math.min(...all.map(e => e.x)), right: Math.max(...all.map(e => e.x + e.w)), top: Math.min(...all.map(e => e.y)) }[edge];
    all.forEach(e => moveTo(draft, e, edge === "left" ? to : edge === "right" ? to - e.w : e.x, edge === "top" ? to : e.y));
  });

  const file = useRef<HTMLInputElement>(null);
  const addImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    try {
      if (!["image/png", "image/jpeg"].includes(chosen.type)) throw new Error("画像は PNG か JPEG を選んでください。");
      if (chosen.size > 1024 * 1024) throw new Error("画像は 1 MB までです。");
      const failed = new Error("画像を読み込めませんでした。");
      const src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(failed);
        reader.readAsDataURL(chosen);
      });
      const img = new Image();
      img.src = src;
      await img.decode().catch(() => { throw failed; });
      add(imagePart(src, img.naturalHeight / img.naturalWidth));
    } catch (e) {
      setNote({ text: message(e), bad: true });
    }
  };

  // --- 紙面 ---
  const canvas = useRef<HTMLDivElement>(null);
  const propsPane = useRef<HTMLElement>(null);
  const scale = useRef(1);
  const drag = useRef<Drag | null>(null);
  const [width, setWidthPx] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidthPx(Math.round(entry.contentRect.width)));
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!width) return;
    const desk = canvas.current!;
    scale.current = show(desk, layout, null, 1.5).scale;
    const page = desk.querySelector(".page")!;
    for (const i of selection) {
      const e = layout.elements[i];
      if (!e) continue;
      const box = document.createElement("div");
      box.className = "sel";
      Object.assign(box.style, { left: `${e.x}mm`, top: `${e.y}mm`, width: `${e.w}mm`, height: `${e.h}mm` });
      if (selection.length === 1) for (const h of ["e", "s", "se"]) box.append(Object.assign(document.createElement("i"), { className: h }));
      page.append(box);
    }
  }, [layout, selection, width]);

  // --- 選択、移動、大きさの変更 ---
  const startDrag = (event: ReactPointerEvent<HTMLDivElement>, mode: string, indices: number[]) => {
    drag.current = { mode, x: event.clientX, y: event.clientY, base: layout, indices, from: indices.map(i => layout.elements[i]), moved: false };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* 捕捉できなくても操作は続けられる */ }
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button) return;
    const desk = event.currentTarget, target = event.target as HTMLElement;
    desk.focus({ preventScroll: true });
    const handle = target.closest<HTMLElement>(".sel i"), node = target.closest<HTMLElement>(".el");
    if (handle) {
      startDrag(event, handle.className, selection);
    } else if (node) {
      const i = Number(node.dataset.index);
      let next = selection;
      if (event.shiftKey) next = selection.includes(i) ? selection.filter(k => k !== i) : [...selection, i];
      else if (!selection.includes(i)) next = [i];
      if (next !== selection) dispatch({ type: "select", selection: next });
      if (next.includes(i)) startDrag(event, "move", next);
    } else if (target.closest(".fit") || target === desk) {
      dispatch({ type: "select", selection: [] });
    }
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const snap = (v: number) => (event.altKey ? round(v) : Math.round(v)); // 1mm 単位。Alt を押すと細かく動く
    const dx = (event.clientX - d.x) / scale.current / PX_PER_MM, dy = (event.clientY - d.y) / scale.current / PX_PER_MM;
    if (!d.moved && Math.hypot(event.clientX - d.x, event.clientY - d.y) < 3) return;
    d.moved = true;
    // ドラッグを始めたときの状態から、毎回計算し直す
    const next: Layout = { ...d.base, elements: d.base.elements.map((e, i) => (d.indices.includes(i) ? cloneElement(e) : e)) };
    const first = d.from[0];
    if (d.mode === "move") {
      const mx = snap(first.x + dx) - first.x, my = snap(first.y + dy) - first.y;
      d.indices.forEach((i, k) => moveTo(next, next.elements[i], d.from[k].x + mx, d.from[k].y + my));
    } else {
      const e = next.elements[d.indices[0]];
      if (d.mode.includes("e")) setWidth(next, e, snap(first.x + first.w + dx) - first.x, first);
      if (d.mode.includes("s")) setHeight(next, e, snap(first.y + first.h + dy) - first.y);
    }
    dispatch({ type: "drag", layout: next });
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) dispatch({ type: "commit", before: JSON.stringify(d.base) });
  };

  // --- 保存 ---
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const saved = { name: name.trim(), layout };
      const savedId = await saveTemplate({ id, kind, ...saved });
      setSavedKey(JSON.stringify([name, layout]));
      toast.success("保存しました。");
      if (!id) {
        justSaved.set(savedId, { id: savedId, kind, name, layout, state });
        router.replace(`/templates/${savedId}`); // 以後は保存したテンプレートの画面として開く
      }
    } catch (e) {
      setNote({ text: message(e), bad: true });
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing) return;
    const target = event.target as HTMLElement;
    const command = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
    if (command && key === "s") {
      event.preventDefault();
      void save();
      return;
    }
    // 入力欄やメニューを操作しているあいだは、紙面のショートカットを効かせない
    if (target.closest("input, textarea, select, [role=combobox], [role=menu], [role=listbox], [role=dialog], [role=alertdialog]")) return;
    if (command && key === "z") { event.preventDefault(); dispatch({ type: event.shiftKey ? "redo" : "undo" }); }
    else if (command && key === "y") { event.preventDefault(); dispatch({ type: "redo" }); }
    else if (command && key === "d") { event.preventDefault(); duplicate(); }
    else if (key === "delete" || key === "backspace") { event.preventDefault(); remove(); }
    else if (key === "escape") dispatch({ type: "select", selection: [] });
    else if (key.startsWith("arrow") && selection.length && target.closest(".canvas")) {
      event.preventDefault();
      const step = event.altKey ? 0.2 : event.shiftKey ? 5 : 1;
      const [dx, dy] = ({ arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] } as Record<string, number[]>)[key];
      change((draft, picked) => picked.forEach(i => moveTo(draft, draft.elements[i], draft.elements[i].x + dx, draft.elements[i].y + dy)), "arrow");
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:h-[calc(100dvh-3.5rem)] lg:flex-none">
      <div className="sticky top-14 z-20 flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b bg-background px-3 py-2 lg:static">
        <Button asChild variant="ghost" size="icon-sm">
          <Link href="/templates" aria-label="テンプレートの一覧へ" onClick={guard}><ArrowLeftIcon /></Link>
        </Button>
        <Badge variant="outline" className="max-sm:hidden">{KIND[kind].paper}</Badge>
        <Label htmlFor="template-name" className="sr-only">テンプレート名</Label>
        <Input id="template-name" className="w-64 max-w-full" maxLength={100} placeholder="テンプレート名" value={name} onChange={e => setName(e.target.value)} />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="元に戻す" disabled={!state.past.length} onClick={() => dispatch({ type: "undo" })}><Undo2Icon /></Button>
          </TooltipTrigger>
          <TooltipContent>元に戻す (Ctrl+Z)</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="やり直す" disabled={!state.future.length} onClick={() => dispatch({ type: "redo" })}><Redo2Icon /></Button>
          </TooltipTrigger>
          <TooltipContent>やり直す (Ctrl+Shift+Z)</TooltipContent>
        </Tooltip>
        <p role="status" className={cn("min-w-0 flex-1 truncate text-sm", note?.bad ? "text-destructive" : "text-muted-foreground")}>{note?.text}</p>
        {dirty || !id ? <Badge variant="outline">未保存</Badge> : <Badge variant="secondary">保存済み</Badge>}
        {id && (
          <Button asChild variant="outline">
            <Link href={`${KIND[kind].path}/new?template=${id}`} onClick={guard}><FilePlus2Icon data-icon="inline-start" />この体裁で{KIND[kind].name}を作る</Link>
          </Button>
        )}
        <Button onClick={save} disabled={busy || (!dirty && !!id)}><SaveIcon data-icon="inline-start" />保存</Button>
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[13.5rem_minmax(0,1fr)_18.5rem]">
        <aside className="grid min-h-0 content-start gap-5 overflow-auto border-b p-3 lg:border-r lg:border-b-0">
          <section className="grid gap-2">
            <h2 className="text-sm font-medium">部品を追加</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {Object.keys(PARTS).map(part => <Button key={part} variant="outline" size="sm" onClick={() => addPart(part)}>{part}</Button>)}
              <Button variant="outline" size="sm" onClick={() => file.current?.click()}>ロゴ・印影</Button>
            </div>
            <input ref={file} type="file" accept="image/png,image/jpeg" hidden onChange={addImage} />
          </section>
          <section className="grid gap-2">
            <h2 className="text-sm font-medium">入力項目を追加</h2>
            {fieldGroups(kind).map(group => (
              <div key={group.label} className="grid gap-1.5">
                <h3 className="text-xs text-muted-foreground">{group.label}</h3>
                <div className="flex flex-wrap gap-1.5">
                  {group.fields.map(field => (
                    <Button
                      key={field} variant="outline" size="xs" className="border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100 hover:text-amber-950"
                      onClick={() => add(fieldPart(field))}
                    >
                      {field}
                    </Button>
                  ))}
                  {group.company && (
                    <Button variant="outline" size="xs" onClick={() => add(companyPart)}>住所などをまとめて置く</Button>
                  )}
                </div>
              </div>
            ))}
            <div className="grid gap-1.5">
              <Label htmlFor="custom-field" className="text-xs text-muted-foreground">独自の項目</Label>
              <div className="flex gap-1.5">
                <Input
                  id="custom-field" maxLength={30} placeholder="例: 納入場所" value={custom} onChange={e => setCustom(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) addCustom(); }}
                />
                <Button variant="outline" onClick={addCustom}>追加</Button>
              </div>
            </div>
          </section>
          <section className="grid gap-2">
            <h2 className="text-sm font-medium">用紙</h2>
            <div className="grid gap-1.5">
              <Label htmlFor="paper" className="text-xs text-muted-foreground">向き</Label>
              <Select value={layout.paper} onValueChange={v => change(draft => setPaper(draft, v as Layout["paper"]))}>
                <SelectTrigger id="paper" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="portrait">A4 縦</SelectItem>
                  <SelectItem value="landscape">A4 横</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="font" className="text-xs text-muted-foreground">書体</Label>
              <Select value={layout.font} onValueChange={v => change(draft => { draft.font = v as Layout["font"]; })}>
                <SelectTrigger id="font" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="gothic">ゴシック体</SelectItem>
                  <SelectItem value="mincho">明朝体</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </section>
        </aside>

        <div
          ref={canvas} className="desk canvas min-h-[70vh] lg:min-h-0" tabIndex={0} aria-label="紙面"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onDoubleClick={() => propsPane.current?.querySelector("textarea")?.select()}
        />

        <aside ref={propsPane} className="min-h-0 overflow-auto border-t p-3 lg:border-t-0 lg:border-l">
          <PropsPanel
            kind={kind} layout={layout} selection={selection} change={change}
            onDuplicate={duplicate} onReorder={reorder} onAlign={align} onRemove={remove}
            onProblem={text => setNote({ text, bad: true })}
          />
        </aside>
      </div>
    </div>
  );
}
