"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRightIcon, CopyIcon, DownloadIcon, EllipsisIcon, FileTextIcon, PlusIcon, ReceiptTextIcon, SearchIcon, Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { PaidDialog } from "@/components/document/paid-dialog";
import { StatusBadge } from "@/components/document/status-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadCsv, toCsv } from "@/lib/csv";
import { deleteDocument, listDocuments, setDocumentStatus, type DocSummary } from "@/lib/db";
import { day, KIND, SHOWN, SHOWN_LABEL, shownStatus, STATUS_LABEL, STATUSES, type Kind, type Shown, type Status } from "@/lib/kind";

const yen = new Intl.NumberFormat("ja-JP");
const date = (iso: string | null) => (iso ? iso.slice(0, 10).replaceAll("-", "/") : "");
const normalize = (s: string) => s.normalize("NFKC").toLowerCase();
/** 「未入金」には期限超過を、「送付済み」には期限切れを含めて絞り込む。 */
const matches = (filter: string, shown: Shown) =>
  filter === "all" || filter === shown || (filter === "unpaid" && shown === "overdue") || (filter === "sent" && shown === "expired");

const TEXT: Record<Kind, { lead: string; empty: string; search: string }> = {
  quote: {
    lead: "これまでに作った見積です。状態を記録しておくと、返事待ちの見積がひと目で分かります。受注したら、そのまま請求書にできます。",
    empty: "見積を作って「保存」か「PDF・印刷」を押すと、ここに残ります。",
    search: "宛先・件名・番号・金額で探す",
  },
  invoice: {
    lead: "これまでに作った請求書です。送ったら「送付済み」、入金を確かめたら「入金済み」にすると、未入金と期限超過を追えます。",
    empty: "請求書を作って「保存」か「PDF・印刷」を押すと、ここに残ります。見積の画面から「請求書を作る」でも作れます。",
    search: "宛先・件名・番号・金額で探す",
  },
};

/** 見積・請求書の一覧。状態と年で絞り込み、状態の変更と CSV の書き出しができる。 */
export function DocumentList({ kind }: { kind: Kind }) {
  const router = useRouter();
  const params = useSearchParams();
  const info = KIND[kind], text = TEXT[kind];
  const wanted = params.get("status") ?? "all";
  const filter = wanted === "all" || (SHOWN[kind] as string[]).includes(wanted) ? wanted : "all";
  const [docs, setDocs] = useState<DocSummary[] | null>(null);
  const [problem, setProblem] = useState("");
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("all");
  const [removing, setRemoving] = useState<DocSummary | null>(null);
  const [paying, setPaying] = useState<DocSummary | null>(null);
  const today = day();

  useEffect(() => {
    let cancelled = false;
    listDocuments(kind).then(list => { if (!cancelled) setDocs(list); }).catch((e: Error) => { if (!cancelled) setProblem(e.message); });
    return () => { cancelled = true; };
  }, [kind]);

  const rows = useMemo(() => (docs ?? []).map(doc => ({ doc, shown: shownStatus(kind, doc, today) })), [docs, kind, today]);
  const years = useMemo(() => [...new Set(rows.flatMap(r => (r.doc.issued_on ? [r.doc.issued_on.slice(0, 4)] : [])))].sort().reverse(), [rows]);
  const inYear = useMemo(() => rows.filter(r => year === "all" || r.doc.issued_on?.startsWith(year)), [rows, year]);
  const shown = useMemo(() => {
    const words = normalize(search).split(/\s+/).filter(Boolean);
    return inYear.filter(r => {
      if (!matches(filter, r.shown)) return false;
      if (!words.length) return true;
      const d = r.doc;
      const haystack = normalize([d.number, d.customer, d.subject, date(d.issued_on), date(d.due_on), String(d.amount), yen.format(d.amount), SHOWN_LABEL[r.shown]].join(" "));
      return words.every(w => haystack.includes(w));
    });
  }, [inYear, filter, search]);
  const count = (f: string) => inYear.filter(r => matches(f, r.shown)).length;
  const sum = (list: typeof rows) => list.reduce((total, r) => total + r.doc.amount, 0);
  const open = rows.filter(r => r.shown === "unpaid" || r.shown === "overdue"), overdue = rows.filter(r => r.shown === "overdue");

  const setFilter = (next: string) => router.replace(next === "all" ? info.path : `${info.path}?status=${next}`, { scroll: false });

  const changeStatus = async (doc: DocSummary, status: Status, paidOn: string | null = null) => {
    try {
      await setDocumentStatus(kind, doc.id, status, paidOn);
      setDocs(list => list?.map(d => (d.id === doc.id ? { ...d, status, paid_on: status === "paid" ? paidOn : null } : d)) ?? null);
      toast.success(`「${STATUS_LABEL[kind][status]}」にしました。`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const remove = async () => {
    if (!removing) return;
    try {
      await deleteDocument(kind, removing.id);
      setDocs(list => list?.filter(d => d.id !== removing.id) ?? null);
      toast.success(`${info.name}を削除しました。`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const exportCsv = () => {
    const list = shown.map(r => r.doc), label = (r: (typeof shown)[number]) => SHOWN_LABEL[r.shown];
    const csv = kind === "quote"
      ? toCsv(
        ["見積番号", "見積日", "有効期限", "宛先", "件名", "合計(税込)", "状態"],
        shown.map(r => [r.doc.number, r.doc.issued_on, r.doc.due_on, r.doc.customer, r.doc.subject, r.doc.total, label(r)]),
      )
      : toCsv(
        ["請求番号", "請求日", "支払期限", "宛先", "件名", "小計(税抜)", "消費税", "合計(税込)", "源泉徴収税", "請求金額", "状態", "入金日"],
        shown.map(r => [
          r.doc.number, r.doc.issued_on, r.doc.due_on, r.doc.customer, r.doc.subject,
          r.doc.subtotal, r.doc.tax, r.doc.total, r.doc.withholding, r.doc.amount, label(r), r.doc.paid_on,
        ]),
      );
    downloadCsv(`${info.name}_${year === "all" ? today.replaceAll("-", "") : `${year}年`}.csv`, csv);
    toast.success(`${list.length} 件を CSV に書き出しました。`);
  };

  const columns = 8;
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-xl font-semibold">{info.name}</h1>
          <p className="text-sm text-muted-foreground">{text.lead}</p>
        </div>
        <Button asChild><Link href={`${info.path}/new`}><PlusIcon data-icon="inline-start" />新しい{info.name}</Link></Button>
      </div>

      {problem ? (
        <p role="alert" className="text-sm text-destructive">{problem}</p>
      ) : !docs ? (
        <div className="grid gap-2">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-10" />)}</div>
      ) : !docs.length ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-secondary">
            {kind === "quote" ? <FileTextIcon className="size-5 text-primary" /> : <ReceiptTextIcon className="size-5 text-primary" />}
          </span>
          <h2 className="font-medium">保存した{info.name}はまだありません</h2>
          <p className="max-w-sm text-sm text-muted-foreground">{text.empty}</p>
          <Button asChild><Link href={`${info.path}/new`}><PlusIcon data-icon="inline-start" />新しい{info.name}を作る</Link></Button>
        </div>
      ) : (
        <>
          {kind === "invoice" && (
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border px-4 py-3">
                <dt className="text-sm text-muted-foreground">未入金 ({open.length} 件)</dt>
                <dd className="text-xl font-semibold tabular-nums">¥{yen.format(sum(open))}</dd>
              </div>
              <div className={cn("rounded-lg border px-4 py-3", overdue.length > 0 && "border-red-200 bg-red-50")}>
                <dt className="text-sm text-muted-foreground">うち支払期限を過ぎたもの ({overdue.length} 件)</dt>
                <dd className={cn("text-xl font-semibold tabular-nums", overdue.length > 0 && "text-red-800")}>¥{yen.format(sum(overdue))}</dd>
              </div>
            </dl>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="状態で絞り込む" className="flex flex-wrap gap-1">
              {["all", ...SHOWN[kind]].map(f => (
                <Button
                  key={f} variant={filter === f ? "secondary" : "ghost"} size="sm" aria-pressed={filter === f}
                  className={cn(filter !== f && "text-muted-foreground")} onClick={() => setFilter(f)}
                >
                  {f === "all" ? "すべて" : SHOWN_LABEL[f as Shown]}
                  <span className="tabular-nums opacity-70">{count(f)}</span>
                </Button>
              ))}
            </div>
            <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {years.length > 0 && (
                <Select value={year} onValueChange={setYear}>
                  <SelectTrigger className="w-32" aria-label="年で絞り込む"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">すべての年</SelectItem>
                    {years.map(y => <SelectItem key={y} value={y}>{y} 年</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
              <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search" className="pl-8" placeholder={text.search} aria-label={`${info.name}を探す`}
                  value={search} onChange={e => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{info.number}</TableHead>
                  <TableHead>宛先</TableHead>
                  <TableHead>件名</TableHead>
                  <TableHead className="text-right">{kind === "invoice" ? "請求金額" : "合計 (税込)"}</TableHead>
                  <TableHead>{info.date}</TableHead>
                  <TableHead>{info.due}</TableHead>
                  <TableHead>状態</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map(({ doc: d, shown: state }) => {
                  const href = `${info.path}/${d.id}`, late = state === "overdue" || state === "expired";
                  return (
                    <TableRow key={d.id} className="cursor-pointer" onClick={() => router.push(href)}>
                      <TableCell className="font-medium">
                        <Link href={href} className="text-primary underline-offset-4 hover:underline" onClick={e => e.stopPropagation()}>
                          {d.number || <span className="font-normal text-muted-foreground">(番号なし)</span>}
                        </Link>
                      </TableCell>
                      <TableCell className="max-w-56 truncate">{d.customer}</TableCell>
                      <TableCell className="max-w-64 truncate">{d.subject}</TableCell>
                      <TableCell className="text-right tabular-nums">¥{yen.format(d.amount)}</TableCell>
                      <TableCell className="tabular-nums">{date(d.issued_on)}</TableCell>
                      <TableCell className={cn("tabular-nums", late && "font-medium text-red-800")}>{date(d.due_on)}</TableCell>
                      <TableCell>
                        <span className="flex items-center gap-2">
                          <StatusBadge shown={state} />
                          {d.paid_on && <span className="text-xs text-muted-foreground tabular-nums">{date(d.paid_on)}</span>}
                        </span>
                      </TableCell>
                      <TableCell className="p-1" onClick={e => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`${d.number || d.customer || info.name} の操作`}><EllipsisIcon /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-auto">
                            <DropdownMenuItem asChild><Link href={href}><FileTextIcon />開く</Link></DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link href={`${info.path}/new?copy=${d.id}`}><CopyIcon />写して新しい{info.name}を作る</Link>
                            </DropdownMenuItem>
                            {kind === "quote" && (
                              <DropdownMenuItem asChild>
                                <Link href={`/invoices/new?quote=${d.id}`}><ReceiptTextIcon />この見積から請求書を作る</Link>
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel className="font-normal text-muted-foreground">状態を変える</DropdownMenuLabel>
                            {STATUSES[kind].filter(s => s !== d.status).map(s => (
                              <DropdownMenuItem key={s} onSelect={() => (s === "paid" ? setPaying(d) : void changeStatus(d, s))}>
                                <ArrowRightIcon />{STATUS_LABEL[kind][s]}にする
                              </DropdownMenuItem>
                            ))}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(d)}><Trash2Icon />削除</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!shown.length && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={columns} className="h-24 text-center text-muted-foreground">条件に合う{info.name}はありません。</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <p>
              {shown.length === docs.length ? `${docs.length} 件` : `${docs.length} 件中 ${shown.length} 件`}
              {shown.length > 0 && <span className="ml-3 tabular-nums">合計 ¥{yen.format(sum(shown))}</span>}
              {docs.length >= 1000 && " (新しい順に 1000 件まで表示しています)"}
            </p>
            <Button variant="outline" size="sm" className="ml-auto" disabled={!shown.length} onClick={exportCsv}>
              <DownloadIcon data-icon="inline-start" />表示中の {shown.length} 件を CSV に書き出す
            </Button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={!!removing} onOpenChange={next => { if (!next) setRemoving(null); }}
        title={`この${info.name}を削除しますか？`}
        description={[removing?.number, removing?.customer, removing?.subject].filter(Boolean).join(" / ") || undefined}
        action="削除する" destructive onConfirm={remove}
      />
      <PaidDialog
        open={!!paying} onOpenChange={next => { if (!next) setPaying(null); }}
        description={[paying?.number, paying?.customer].filter(Boolean).join(" ") || undefined}
        onConfirm={paidOn => { if (paying) void changeStatus(paying, "paid", paidOn); }}
      />
    </main>
  );
}
