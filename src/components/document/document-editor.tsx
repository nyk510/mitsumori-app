"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import {
  ArrowLeftIcon, Building2Icon, ChevronDownIcon, CopyIcon, EllipsisIcon, ExternalLinkIcon, FileTextIcon, PlusIcon, PrinterIcon, ReceiptTextIcon,
  RefreshCwIcon, SaveIcon, Trash2Icon, TriangleAlertIcon,
} from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { CustomerPicker } from "@/components/customer/customer-picker";
import { PaidDialog } from "@/components/document/paid-dialog";
import { StatusBadge } from "@/components/document/status-badge";
import { PaperView } from "@/components/paper/paper-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ROUNDINGS, type Rate, type Rounding } from "@/lib/calc";
import {
  deleteDocument, getCompany, getDocument, getTemplate, listCustomers, listInvoicesOfQuote, listNumbers, listTemplateNames, saveDocument,
  setDocumentStatus, type DocSummary, type Template, type TemplateSummary,
} from "@/lib/db";
import {
  buildDocument, copyContent, DATES, invoiceFromQuote, MAX_ITEMS, newContent, newItem, templateInputs, type QuoteContent, type QuoteItem,
} from "@/lib/document";
import { KIND, nextNumber, shownStatus, STATUS_LABEL, STATUSES, type Kind, type Status } from "@/lib/kind";
import {
  companyFields, CUSTOMER_FIELDS, customerFields, customerFromFields, HONORIFICS, isBlankCompany, sameCompany, type Customer,
} from "@/lib/party";
import { printPaper, type RenderData } from "@/lib/render";
import { confirmLeave, useUnsavedGuard } from "@/lib/unsaved";

// 最後に使ったテンプレート。見積の分は、以前からの名前のまま使う。
const LAST_TEMPLATE: Record<Kind, string> = { quote: "mitsumori:last-template", invoice: "mitsumori:last-invoice-template" };
const yen = new Intl.NumberFormat("ja-JP");
const slashed = (iso: string | null) => (iso ? iso.replaceAll("-", "/") : "");
const RATE_LABEL: Record<Rate, string> = { 10: "10%", 8: "8% 軽減", 0: "非課税" };
const keyOf = (templateId: string, content: QuoteContent) => JSON.stringify([templateId, content]);
const message = (e: unknown) => (e instanceof Error ? e.message : "処理に失敗しました。");

/** 書類の状態と、ほかの書類とのつながり。 */
type Meta = {
  status: Status;
  paidOn: string | null;
  /** 請求書のもとになった見積。 */
  quoteId: string | null;
  /** この見積から作った請求書。 */
  invoices: DocSummary[];
};
// 新しい書類を初めて保存すると、URL が変わって画面を開き直す。そのとき読み込みを待たせないための控え。
type Kept = {
  templates: TemplateSummary[]; template: Template; content: QuoteContent; customers: Customer[]; company: Record<string, string>; meta: Meta;
};
const justSaved = new Map<string, Kept>();
const NEW: Meta = { status: "draft", paidOn: null, quoteId: null, invoices: [] };

type Props = {
  /** 見積か請求書か。 */
  kind: Kind;
  /** 保存済みの書類を開くとき。 */
  docId?: string;
  /** この書類の内容を写して、新しい書類を作るとき。 */
  copyFrom?: string | null;
  /** この見積から、新しい請求書を作るとき。 */
  fromQuote?: string | null;
  /** 新しい書類で最初に選ぶテンプレート。 */
  templateParam?: string | null;
  /** 新しい書類で最初に宛先へ入れる取引先。 */
  customerParam?: string | null;
};

/** 見積・請求書の編集画面。左で入力し、右に仕上がりを出す。 */
export function DocumentEditor({ kind, docId, copyFrom, fromQuote, templateParam, customerParam }: Props) {
  const router = useRouter();
  const info = KIND[kind];
  const [kept] = useState(() => (docId && justSaved.get(docId)) || null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">(kept ? "ready" : "loading");
  const [loadProblem, setLoadProblem] = useState("");
  const [templates, setTemplates] = useState<TemplateSummary[]>(kept?.templates ?? []);
  const [template, setTemplate] = useState<Template | null>(kept?.template ?? null);
  const [content, setContent] = useState<QuoteContent | null>(kept?.content ?? null);
  const [customers, setCustomers] = useState<Customer[]>(kept?.customers ?? []);
  /** いま登録されている自社情報。見積が持っている写し (content.company) と違うことがある。 */
  const [company, setCompany] = useState<Record<string, string>>(kept?.company ?? {});
  const [meta, setMeta] = useState<Meta>(kept?.meta ?? NEW);
  /** 請求書のもとにする見積の、いまの状態。請求書を保存したら「受注」にする。 */
  const [origin, setOrigin] = useState<{ id: string; status: Status } | null>(null);
  const [id, setId] = useState<string | null>(docId ?? null);
  const [savedKey, setSavedKey] = useState(kept ? keyOf(kept.template.id, kept.content) : "");
  const [busy, setBusy] = useState(false);
  const [overflow, setOverflow] = useState("");
  const [preview, setPreview] = useState<RenderData | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [askPaid, setAskPaid] = useState(false);

  // --- 読み込み ---
  useEffect(() => {
    if (docId) justSaved.delete(docId);
    if (status !== "loading") return; // 「戻る」で復元された画面では、入力途中の内容を読み直しで消さない
    let cancelled = false;
    (async () => {
      try {
        const sourceId = docId ?? copyFrom;
        const quoteSource = !sourceId && kind === "invoice" ? fromQuote : null;
        const [names, source, quote, customerList, profile, numbers, invoices] = await Promise.all([
          listTemplateNames(kind), sourceId ? getDocument(kind, sourceId) : null, quoteSource ? getDocument("quote", quoteSource) : null,
          listCustomers(), getCompany(), docId ? [] : listNumbers(kind), docId && kind === "quote" ? listInvoicesOfQuote(docId) : [],
        ]);
        if (cancelled) return;
        if ((sourceId && !source) || (quoteSource && !quote)) return setStatus("missing");
        const latest = companyFields(profile);
        const number = nextNumber(kind, numbers);
        // 写しと、見積から作る請求書は、番号と日付を付け直し、自社情報もいまの内容にする
        let loaded = docId ? source!.content
          : source ? copyContent(kind, source.content, latest, number)
            : quote ? invoiceFromQuote(quote.content, latest, number)
              : newContent(kind, latest, number);
        if (!loaded.company) loaded = { ...loaded, company: latest };
        const picked = !source && customerParam ? customerList.find(c => c.id === customerParam) : null;
        if (picked) loaded = { ...loaded, fields: { ...loaded.fields, ...customerFields(picked) } };
        const wanted = source ? [source.template_id] : [templateParam, localStorage.getItem(LAST_TEMPLATE[kind])];
        const templateId = [...wanted, names[0].id].find(t => t && names.some(n => n.id === t))!;
        const first = await getTemplate(templateId);
        if (cancelled) return;
        if (!first) throw new Error("テンプレートを読み込めませんでした。");
        if (source && source.template_id !== templateId) {
          toast.info(`この${KIND[kind].name}で使っていたテンプレートは削除されています。別のテンプレートで表示しています。`);
        }
        setTemplates(names);
        setTemplate(first);
        setContent(loaded);
        setCustomers(customerList);
        setCompany(latest);
        setMeta(docId
          ? { status: source!.status, paidOn: source!.paid_on, quoteId: source!.quote_id, invoices }
          : { ...NEW, quoteId: quote?.id ?? null });
        setOrigin(quote ? { id: quote.id, status: quote.status } : null);
        setSavedKey(keyOf(docId ? source!.template_id : first.id, loaded));
        setStatus("ready");
      } catch (e) {
        if (cancelled) return;
        setLoadProblem(message(e));
        setStatus("error");
      }
    })();
    return () => { cancelled = true; };
  }, [kind, docId, copyFrom, fromQuote, templateParam, customerParam, status]);

  // 別のタブで体裁・自社情報・取引先を直して戻ってきたら、新しい内容を読み直す
  const refresh = useEffectEvent(async () => {
    try {
      const [names, latest, customerList, profile] = await Promise.all([
        listTemplateNames(kind), template && !template.builtin ? getTemplate(template.id) : null, listCustomers(), getCompany(),
      ]);
      setTemplates(names);
      if (latest && latest.updated_at !== template?.updated_at) setTemplate(latest);
      setCustomers(customerList);
      const fresh = companyFields(profile);
      setCompany(fresh);
      // まだ保存していない書類には、そのまま反映する。保存済みの書類は、出した内容を勝手に変えない (画面で知らせる)
      if (!id && template && content && !sameCompany(content.company, fresh)) {
        const next = { ...content, company: fresh };
        if (keyOf(template.id, content) === savedKey) setSavedKey(keyOf(template.id, next));
        setContent(next);
      }
    } catch { /* 読み直せなくても、いまの内容で続けられる */ }
  });
  useEffect(() => {
    if (status !== "ready") return;
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [status]);

  // --- 計算 ---
  const inputs = useMemo(() => (template ? templateInputs(template.layout) : null), [template]);
  const built = useMemo(() => {
    if (!inputs || !content) return null;
    try {
      return { ok: true as const, ...buildDocument(content, inputs) };
    } catch (e) {
      return { ok: false as const, problem: message(e) };
    }
  }, [inputs, content]);

  // 入力のたびに描き直すと重いので、少し待ってからプレビューに反映する。入力に誤りがあるあいだは前の表示を残す。
  useEffect(() => {
    if (!built?.ok) return;
    const timer = setTimeout(() => setPreview(built.data), preview ? 150 : 0);
    return () => clearTimeout(timer);
  }, [built]); // eslint-disable-line react-hooks/exhaustive-deps -- preview は待ち時間を決めるだけ

  const dirty = !!template && !!content && keyOf(template.id, content) !== savedKey;
  useUnsavedGuard(dirty);

  if (status === "loading") return <DocumentEditorLoading />;
  if (status === "missing" || status === "error" || !template || !content || !inputs || !built) {
    return (
      <Notice
        kind={kind}
        title={status === "missing" ? `${info.name}が見つかりません` : "読み込めませんでした"}
        text={status === "missing" ? `削除されたか、別のアカウントで作られた${info.name}です。` : loadProblem}
      />
    );
  }

  // --- 操作 ---
  const setFields = (name: string, value: string) => setContent({ ...content, fields: { ...content.fields, [name]: value } });
  const setItem = (index: number, patch: Partial<QuoteItem>) =>
    setContent({ ...content, items: content.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  const removeItem = (index: number) => {
    const items = content.items.filter((_, i) => i !== index);
    setContent({ ...content, items: items.length ? items : [newItem()] });
  };
  const addItem = () => {
    if (content.items.length >= MAX_ITEMS) return toast.error(`明細は ${MAX_ITEMS} 行までです。`);
    setContent({ ...content, items: [...content.items, newItem()] });
  };

  const chooseTemplate = async (templateId: string) => {
    try {
      const next = await getTemplate(templateId);
      if (!next) throw new Error("テンプレートが見つかりません。削除された可能性があります。");
      setTemplate(next);
      setOverflow("");
      localStorage.setItem(LAST_TEMPLATE[kind], templateId);
    } catch (e) {
      toast.error(message(e));
    }
  };

  /** 保存する。できたら true。 */
  const save = async (quiet = false): Promise<boolean> => {
    if (!built.ok) {
      toast.error(built.problem);
      return false;
    }
    setBusy(true);
    try {
      const key = keyOf(template.id, content);
      const savedId = await saveDocument({
        id, kind, template_id: template.id, content, status: meta.status, paid_on: meta.paidOn, quote_id: meta.quoteId,
        subtotal: Number(built.subtotal), tax: Number(built.tax), total: Number(built.total),
        withholding: Number(built.withholding), amount: Number(built.amountDue),
      });
      setSavedKey(key);
      localStorage.setItem(LAST_TEMPLATE[kind], template.id);
      // 見積から請求書を作ったら、その見積は受注したものとして扱う
      let accepted = false;
      if (!id && origin && (origin.status === "draft" || origin.status === "sent")) {
        accepted = await setDocumentStatus("quote", origin.id, "accepted").then(() => true, () => false);
      }
      if (!id) {
        setId(savedId);
        justSaved.set(savedId, { templates, template, content, customers, company, meta });
        router.replace(`${info.path}/${savedId}`); // 以後は保存した書類の画面として開く
      }
      if (accepted) toast.success("保存しました。もとの見積を「受注」にしました。");
      else if (!quiet) toast.success("保存しました。");
      return true;
    } catch (e) {
      toast.error(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const makePdf = () => {
    if (!built.ok) return toast.error(built.problem);
    // 作った書類が履歴に残るよう、PDF にするときは保存もする
    if (dirty || !id) void save(true).then(ok => ok && toast.success(`${info.name}を保存しました。`));
    if (meta.status === "draft") toast.info("相手に送ったら、状態を「送付済み」にしておくと、あとの管理が楽になります。", { duration: 8000 });
    void printPaper(template.layout, built.data, [info.paper, number, customer].filter(Boolean).join("_"));
  };

  /** 状態を変える。保存済みの書類は、その場で記録する (内容の保存とは別)。 */
  const changeStatus = async (next: Status, paidOn: string | null = null) => {
    const updated = { ...meta, status: next, paidOn: next === "paid" ? paidOn : null };
    if (!id) return setMeta(updated); // まだ保存していなければ、最初の保存のときに一緒に記録する
    try {
      await setDocumentStatus(kind, id, next, paidOn);
      setMeta(updated);
      toast.success(`「${STATUS_LABEL[kind][next]}」にしました。`);
    } catch (e) {
      toast.error(message(e));
    }
  };

  const remove = async () => {
    if (!id) return;
    try {
      await deleteDocument(kind, id);
      setSavedKey(keyOf(template.id, content)); // 離れるときに確認を出さない
      toast.success(`${info.name}を削除しました。`);
      router.push(info.path);
    } catch (e) {
      toast.error(message(e));
    }
  };

  const number = (content.fields[info.number] ?? "").trim();
  const customer = (content.fields["宛先"] ?? "").trim();
  const title = id ? [number, customer].filter(Boolean).join(" ") || info.name : `新しい${info.name}`;
  const shown = shownStatus(kind, { status: meta.status, due_on: /^\d{4}-\d{2}-\d{2}$/.test(content.fields[info.due] ?? "") ? content.fields[info.due] : null });
  const textColumns = [...(inputs.columns.includes("品名") ? ["品名"] : []), ...inputs.customColumns];
  const hasUnit = inputs.columns.includes("単位");
  const own = templates.filter(t => !t.builtin), samples = templates.filter(t => t.builtin);
  const editHref = template.builtin ? `/templates/new?from=${template.id}` : `/templates/${template.id}`;
  const pickCustomer = (c: Customer) => setContent({ ...content, fields: { ...content.fields, ...customerFields(c) } });
  const usesCustomer = inputs.fieldNames.some(n => CUSTOMER_FIELDS.includes(n));
  const companyStale = !sameCompany(content.company, company, inputs.companyNames);
  const noBank = inputs.companyNames.includes("振込先") && !(content.company?.["振込先"] ?? "").trim();
  const guardLink = (e: { preventDefault(): void }) => { if (!confirmLeave()) e.preventDefault(); };
  const problem = built.ok ? (overflow ? `枠に入りきらない文字があります: ${overflow.slice(0, 20)}` : "") : built.problem;

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:h-[calc(100dvh-3.5rem)] lg:flex-none">
      <div className="sticky top-14 z-20 flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b bg-background px-3 py-2 lg:static">
        <Button asChild variant="ghost" size="icon-sm">
          <Link href={info.path} aria-label={`${info.name}の一覧へ`} onClick={guardLink}><ArrowLeftIcon /></Link>
        </Button>
        <h1 className="max-w-[40vw] truncate text-sm font-medium">{title}</h1>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-1 px-1.5" aria-label={`状態: ${STATUS_LABEL[kind][meta.status]}。押して変更`}>
              <StatusBadge shown={shown} /><ChevronDownIcon className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-auto">
            <DropdownMenuLabel className="font-normal text-muted-foreground">状態を変える</DropdownMenuLabel>
            {STATUSES[kind].map(s => (
              <DropdownMenuCheckboxItem
                key={s} checked={meta.status === s}
                onSelect={() => { if (s === meta.status) return; if (s === "paid") setAskPaid(true); else void changeStatus(s); }}
              >
                {STATUS_LABEL[kind][s]}
                {s === "paid" && meta.paidOn && <span className="ml-2 text-muted-foreground tabular-nums">{slashed(meta.paidOn)}</span>}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {dirty || !id ? <Badge variant="outline">未保存</Badge> : <Badge variant="secondary" className="max-sm:hidden">保存済み</Badge>}
        <p role="status" className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm text-destructive">
          {problem && <><TriangleAlertIcon className="size-4 shrink-0" /><span className="truncate">{problem}</span></>}
        </p>
        <Button variant="outline" onClick={() => save()} disabled={busy || (!dirty && !!id)}>
          <SaveIcon data-icon="inline-start" />保存
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button onClick={makePdf} disabled={busy}><PrinterIcon data-icon="inline-start" />PDF・印刷</Button>
          </TooltipTrigger>
          <TooltipContent>印刷の画面が開きます。送信先で「PDF に保存」を選ぶと PDF になります。</TooltipContent>
        </Tooltip>
        {id && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="そのほかの操作"><EllipsisIcon /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto">
              <DropdownMenuItem asChild>
                <Link href={`${info.path}/new?copy=${id}`} onClick={guardLink}><CopyIcon />写して新しい{info.name}を作る</Link>
              </DropdownMenuItem>
              {kind === "quote" && (
                <DropdownMenuItem asChild>
                  <Link href={`/invoices/new?quote=${id}`} onClick={guardLink}><ReceiptTextIcon />この見積から請求書を作る</Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}><Trash2Icon />削除</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <form className="min-h-0 overflow-auto" autoComplete="off" onSubmit={e => e.preventDefault()}>
          <div className="mx-auto flex max-w-4xl flex-col gap-8 p-4 pb-16 sm:p-6">
            {kind === "invoice" && meta.status !== "draft" && dirty && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                「{STATUS_LABEL.invoice[meta.status]}」の請求書を変更しています。相手に渡した内容と食い違わないよう、変えたときは送り直してください。
              </p>
            )}
            {kind === "invoice" && meta.quoteId && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <FileTextIcon className="size-4 shrink-0" />見積をもとにした請求書です。
                <a href={`/quotes/${meta.quoteId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-foreground underline underline-offset-4">
                  もとの見積を開く<ExternalLinkIcon className="size-3.5" />
                </a>
              </p>
            )}
            {kind === "quote" && id && (
              <section className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm">
                <ReceiptTextIcon className="size-4 shrink-0 text-muted-foreground" />
                {meta.invoices.length ? (
                  <ul className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1">
                    {meta.invoices.map(inv => (
                      <li key={inv.id} className="flex items-center gap-2">
                        <Link href={`/invoices/${inv.id}`} onClick={guardLink} className="underline underline-offset-4">
                          請求書 {inv.number || "(番号なし)"}
                        </Link>
                        <span className="tabular-nums">¥{yen.format(inv.amount)}</span>
                        <StatusBadge shown={shownStatus("invoice", inv)} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="min-w-0 flex-1 text-muted-foreground">受注したら、この内容のまま請求書にできます。</span>
                )}
                <Button asChild variant="outline" size="sm">
                  <Link href={`/invoices/new?quote=${id}`} onClick={guardLink}><PlusIcon data-icon="inline-start" />請求書を作る</Link>
                </Button>
              </section>
            )}

            <section className="grid gap-2">
              <Label htmlFor="template">テンプレート</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={template.id} onValueChange={chooseTemplate}>
                  <SelectTrigger id="template" className="w-full sm:w-72"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {own.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>自分のテンプレート</SelectLabel>
                        {own.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                      </SelectGroup>
                    )}
                    <SelectGroup>
                      <SelectLabel>見本</SelectLabel>
                      {samples.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Button asChild variant="outline">
                  <a href={editHref} target="_blank" rel="noreferrer">
                    {template.builtin ? "写しを作って体裁を編集" : "体裁を編集"}<ExternalLinkIcon data-icon="inline-end" />
                  </a>
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">
                体裁の編集は別のタブで開きます。保存してこのタブに戻ると、プレビューに反映されます。
                {kind === "invoice" && !inputs.withholding && " 源泉徴収税を差し引く請求書は、「源泉徴収あり」の体裁を選んでください。"}
              </p>
            </section>

            {inputs.companyNames.length > 0 && (
              <section className="grid gap-2">
                <h2 className="font-medium">自社情報</h2>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm">
                  <Building2Icon className="size-4 shrink-0 text-muted-foreground" />
                  {isBlankCompany(content.company) ? (
                    <span className="min-w-0 flex-1 text-muted-foreground">まだ登録されていません。登録すると、{info.paper}の自社欄に入ります。</span>
                  ) : (
                    <span className="min-w-0 flex-1 truncate">
                      {content.company?.["自社名"] || "(会社名なし)"}
                      <span className="ml-2 text-muted-foreground">{(content.company?.["自社住所"] ?? "").replaceAll("\n", " ")}</span>
                    </span>
                  )}
                  <Button asChild variant="outline" size="sm">
                    <a href="/company" target="_blank" rel="noreferrer">
                      {isBlankCompany(company) ? "自社情報を登録" : "自社情報を編集"}<ExternalLinkIcon data-icon="inline-end" />
                    </a>
                  </Button>
                </div>
                {noBank && !companyStale && (
                  <p className="text-sm text-amber-900">振込先が登録されていません。自社情報に登録すると、請求書に載ります。</p>
                )}
                {companyStale && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                    <span className="min-w-0 flex-1">この{info.name}を作ったあとで、登録されている自社情報が変わっています。</span>
                    <Button variant="outline" size="sm" onClick={() => setContent({ ...content, company })}>
                      <RefreshCwIcon data-icon="inline-start" />最新の内容にする
                    </Button>
                  </div>
                )}
              </section>
            )}

            {inputs.fieldNames.length > 0 && (
              <section className="grid gap-3">
                <h2 className="font-medium">基本情報</h2>
                {usesCustomer && (
                  <CustomerPicker
                    customers={customers} current={content.fields["宛先"] ?? ""} draft={customerFromFields(content.fields)}
                    onPick={pickCustomer}
                    onCreated={c => { setCustomers(list => [...list, c].sort((a, b) => a.name.localeCompare(b.name, "ja"))); pickCustomer(c); }}
                  />
                )}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-x-4 gap-y-3">
                  {inputs.fieldNames.map(name => {
                    const long = name === "備考", fieldId = `field-${name}`;
                    return (
                      <div key={name} className={long ? "col-span-full grid gap-1.5" : "grid gap-1.5"}>
                        <Label htmlFor={fieldId}>{name}</Label>
                        {long ? (
                          <Textarea id={fieldId} rows={3} maxLength={2000} value={content.fields[name] ?? ""} onChange={e => setFields(name, e.target.value)} />
                        ) : (
                          <Input
                            id={fieldId} type={DATES.includes(name) ? "date" : "text"} maxLength={2000}
                            list={name === "敬称" ? "honorifics" : undefined}
                            value={content.fields[name] ?? ""} onChange={e => setFields(name, e.target.value)}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                <datalist id="honorifics">{HONORIFICS.map(h => <option key={h} value={h} />)}</datalist>
              </section>
            )}

            {inputs.hasTable && (
              <section className="grid gap-3">
                <h2 className="font-medium">明細</h2>
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        {textColumns.map(c => <TableHead key={c}>{c}</TableHead>)}
                        <TableHead className="text-right">数量</TableHead>
                        {hasUnit && <TableHead>単位</TableHead>}
                        <TableHead className="text-right">単価</TableHead>
                        <TableHead>税率</TableHead>
                        <TableHead className="text-right">金額</TableHead>
                        <TableHead className="w-8" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {content.items.map((item, i) => (
                        <TableRow key={i} className="hover:bg-transparent">
                          {textColumns.map(c => (
                            <TableCell key={c} className="p-1.5">
                              <Input
                                className="min-w-36" maxLength={2000} aria-label={`${i + 1} 行目の${c}`}
                                value={(c === "品名" ? item.品名 : item.custom[c]) ?? ""}
                                onChange={e => setItem(i, c === "品名" ? { 品名: e.target.value } : { custom: { ...item.custom, [c]: e.target.value } })}
                              />
                            </TableCell>
                          ))}
                          <TableCell className="p-1.5">
                            <Input
                              className="w-20 text-right tabular-nums" inputMode="decimal" maxLength={30} aria-label={`${i + 1} 行目の数量`}
                              value={item.数量} onChange={e => setItem(i, { 数量: e.target.value })}
                            />
                          </TableCell>
                          {hasUnit && (
                            <TableCell className="p-1.5">
                              <Input className="w-14" maxLength={2000} aria-label={`${i + 1} 行目の単位`} value={item.単位} onChange={e => setItem(i, { 単位: e.target.value })} />
                            </TableCell>
                          )}
                          <TableCell className="p-1.5">
                            <Input
                              className="w-24 text-right tabular-nums" inputMode="decimal" maxLength={30} aria-label={`${i + 1} 行目の単価`}
                              value={item.単価} onChange={e => setItem(i, { 単価: e.target.value })}
                            />
                          </TableCell>
                          <TableCell className="p-1.5">
                            <Select value={String(item.税率)} onValueChange={v => setItem(i, { 税率: Number(v) as Rate })}>
                              <SelectTrigger className="w-26" aria-label={`${i + 1} 行目の税率`}><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {([10, 8, 0] as const).map(r => <SelectItem key={r} value={String(r)}>{RATE_LABEL[r]}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell className="min-w-20 text-right tabular-nums">{built.ok ? built.amounts[i] : ""}</TableCell>
                          <TableCell className="p-1.5">
                            <Button type="button" variant="ghost" size="icon-sm" aria-label={`${i + 1} 行目を削除`} onClick={() => removeItem(i)}>
                              <Trash2Icon className="text-muted-foreground" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Button type="button" variant="outline" onClick={addItem}><PlusIcon data-icon="inline-start" />行を追加</Button>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="rounding" className="text-muted-foreground">端数処理</Label>
                    <Select value={content.rounding} onValueChange={v => setContent({ ...content, rounding: v as Rounding })}>
                      <SelectTrigger id="rounding" className="w-28"><SelectValue /></SelectTrigger>
                      <SelectContent>{ROUNDINGS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {built.ok && (
                    <p className="ml-auto text-sm">
                      {inputs.withholding ? (
                        <>
                          <span className="text-muted-foreground">
                            合計 (税込) ¥{built.data.fields["合計"]} − 源泉徴収税 ¥{yen.format(Number(built.withholding))} ＝
                          </span>{" "}
                          ご請求金額
                        </>
                      ) : "合計 (税込)"}
                      <span className="ml-1 text-base font-semibold tabular-nums">¥{yen.format(Number(built.amountDue))}</span>
                    </p>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">単価は税抜で入力します。値引きは単価にマイナスを付けてください。</p>
              </section>
            )}
          </div>
        </form>

        <div className="flex min-h-0 flex-col border-t lg:border-t-0 lg:border-l">
          {preview
            ? <PaperView layout={template.layout} data={preview} className="min-h-[70vh] flex-1 lg:min-h-0" onOverflow={texts => setOverflow(texts[0] ?? "")} />
            : <div className="desk min-h-[70vh] flex-1 lg:min-h-0" />}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete} onOpenChange={setConfirmDelete} title={`この${info.name}を削除しますか？`}
        description="削除すると元に戻せません。" action="削除する" destructive onConfirm={remove}
      />
      <PaidDialog
        open={askPaid} onOpenChange={setAskPaid} description={[number, customer].filter(Boolean).join(" ") || undefined}
        onConfirm={paidOn => void changeStatus("paid", paidOn)}
      />
    </div>
  );
}

export function DocumentEditorLoading() {
  return (
    <div className="grid flex-1 gap-6 p-6 lg:grid-cols-[1.15fr_1fr]">
      <div className="grid content-start gap-4">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-24" />
        <Skeleton className="h-48" />
      </div>
      <Skeleton className="hidden min-h-96 lg:block" />
    </div>
  );
}

function Notice({ kind, title, text }: { kind: Kind; title: string; text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-medium">{title}</h1>
      <p className="text-sm text-muted-foreground">{text}</p>
      <Button asChild variant="outline"><Link href={KIND[kind].path}>{KIND[kind].name}の一覧へ</Link></Button>
    </div>
  );
}
