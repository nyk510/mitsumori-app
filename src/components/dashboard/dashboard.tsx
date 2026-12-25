"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRightIcon, Building2Icon, CheckIcon, FileTextIcon, ReceiptTextIcon, UsersIcon } from "lucide-react";
import { cn } from "cn";

import { MonthlyChart } from "@/components/dashboard/monthly-chart";
import { StatusBadge } from "@/components/document/status-badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getCompany, listCustomers, listDocuments, type DocSummary } from "@/lib/db";
import { day, shownStatus, type Kind, type Shown } from "@/lib/kind";
import { companyFields, isBlankCompany } from "@/lib/party";
import { reportYears, yearReport } from "@/lib/report";

const yen = new Intl.NumberFormat("ja-JP");
const date = (iso: string | null) => (iso ? iso.replaceAll("-", "/") : "");
type Loaded = { quotes: DocSummary[]; invoices: DocSummary[]; hasCompany: boolean; hasBank: boolean; customers: number };
type Row = { doc: DocSummary; shown: Shown };

/** ホーム。いま手を打つべきもの (未入金・期限超過・返事待ち) と、年間の集計。 */
export function Dashboard() {
  const [data, setData] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const today = day();

  useEffect(() => {
    let cancelled = false;
    Promise.all([listDocuments("quote"), listDocuments("invoice"), getCompany(), listCustomers()]).then(([quotes, invoices, company, customers]) => {
      if (cancelled) return;
      setData({ quotes, invoices, hasCompany: !isBlankCompany(companyFields(company)), hasBank: !!company.bank_account.trim(), customers: customers.length });
    }).catch((e: Error) => { if (!cancelled) setProblem(e.message); });
    return () => { cancelled = true; };
  }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const rows = (kind: Kind, docs: DocSummary[]): Row[] => docs.map(doc => ({ doc, shown: shownStatus(kind, doc, today) }));
    const invoices = rows("invoice", data.invoices), quotes = rows("quote", data.quotes);
    const byDue = (a: Row, b: Row) => (a.doc.due_on ?? "9999").localeCompare(b.doc.due_on ?? "9999");
    const sum = (list: Row[]) => list.reduce((total, r) => total + r.doc.amount, 0);
    const open = invoices.filter(r => r.shown === "unpaid" || r.shown === "overdue").sort(byDue);
    const overdue = open.filter(r => r.shown === "overdue");
    const month = invoices.filter(r => r.doc.status !== "draft" && r.doc.issued_on?.startsWith(today.slice(0, 7)));
    const waiting = quotes.filter(r => r.shown === "sent" || r.shown === "expired").sort(byDue);
    const drafts = [...invoices, ...quotes].filter(r => r.shown === "draft");
    return { open, overdue, month, waiting, drafts, sum, years: reportYears(data.invoices, today) };
  }, [data, today]);

  const year = picked && view?.years.includes(picked) ? picked : today.slice(0, 4);
  const report = useMemo(() => (data ? yearReport(data.invoices, year) : null), [data, year]);

  if (problem) return <main className="p-6"><p role="alert" className="text-sm text-destructive">{problem}</p></main>;
  if (!data || !view || !report) {
    return (
      <main className="mx-auto grid w-full max-w-6xl gap-4 p-4 sm:p-6">
        <Skeleton className="h-8 w-40" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24" />)}</div>
        <Skeleton className="h-64" />
      </main>
    );
  }

  const steps = [
    { done: data.hasCompany, href: "/company", icon: Building2Icon, title: "自社情報を登録する", text: "名前・住所・登録番号・振込先。見積書と請求書に載ります。" },
    { done: data.customers > 0, href: "/customers", icon: UsersIcon, title: "取引先を登録する", text: "宛先を選ぶだけで書類を作れるようになります。" },
    { done: data.quotes.length > 0, href: "/quotes/new", icon: FileTextIcon, title: "見積を作る", text: "受注したら、そのまま請求書にできます。" },
    { done: data.invoices.length > 0, href: "/invoices/new", icon: ReceiptTextIcon, title: "請求書を作る", text: "送付と入金を記録して、未入金を追えます。" },
  ];
  const starting = steps.some(s => !s.done);
  const { total } = report;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">ホーム</h1>
        <Button asChild variant="outline"><Link href="/quotes/new"><FileTextIcon data-icon="inline-start" />見積を作る</Link></Button>
        <Button asChild><Link href="/invoices/new"><ReceiptTextIcon data-icon="inline-start" />請求書を作る</Link></Button>
      </div>

      {starting && (
        <section className="grid gap-3" aria-labelledby="start-heading">
          <h2 id="start-heading" className="font-medium">はじめに</h2>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ done, href, icon: Icon, title, text }) => (
              <li key={href}>
                <Link href={href} className={cn("flex h-full gap-3 rounded-lg border p-3 transition-colors hover:bg-muted", done && "bg-muted/50 text-muted-foreground")}>
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", done ? "bg-emerald-100 text-emerald-900" : "bg-muted")}>
                    {done ? <CheckIcon className="size-4" /> : <Icon className="size-4" />}
                  </span>
                  <span className="grid gap-0.5 text-sm">
                    <span className="font-medium">{title}{done && <span className="sr-only"> (済み)</span>}</span>
                    <span className="text-muted-foreground">{text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}
      {!starting && !data.hasBank && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          振込先がまだ登録されていません。<Link href="/company" className="underline underline-offset-4">自社情報</Link>に登録すると、請求書に載ります。
        </p>
      )}

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="未入金" count={view.open.length} value={view.sum(view.open)} href="/invoices?status=unpaid" />
        <Tile label="支払期限を過ぎたもの" count={view.overdue.length} value={view.sum(view.overdue)} href="/invoices?status=overdue" alert={view.overdue.length > 0} />
        <Tile label={`今月の請求 (${Number(today.slice(5, 7))} 月)`} count={view.month.length} value={view.sum(view.month)} />
        <Tile label="返事待ちの見積" count={view.waiting.length} value={view.sum(view.waiting)} href="/quotes?status=sent" />
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Todo
          title="入金待ちの請求書" empty="入金待ちの請求書はありません。" rows={view.open} kind="invoice" more="/invoices?status=unpaid"
          dueLabel="支払期限"
        />
        <Todo
          title="返事待ちの見積" empty="返事待ちの見積はありません。" rows={view.waiting} kind="quote" more="/quotes?status=sent"
          dueLabel="有効期限"
        />
      </div>
      {view.drafts.length > 0 && (
        <p className="text-sm text-muted-foreground">
          下書きのままの書類が {view.drafts.length} 件あります
          (<Link href="/quotes?status=draft" className="underline underline-offset-4">見積</Link>・
          <Link href="/invoices?status=draft" className="underline underline-offset-4">請求書</Link>)。
          送ったものは「送付済み」にすると、ここの数字に入ります。
        </p>
      )}

      <section className="grid gap-4" aria-labelledby="report-heading">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h2 id="report-heading" className="font-medium">年間の集計</h2>
            <p className="text-sm text-muted-foreground">請求日を基準に、下書きを除いて集計しています。</p>
          </div>
          <Select value={year} onValueChange={setPicked}>
            <SelectTrigger className="w-28" aria-label="集計する年"><SelectValue /></SelectTrigger>
            <SelectContent>{view.years.map(y => <SelectItem key={y} value={y}>{y} 年</SelectItem>)}</SelectContent>
          </Select>
        </div>

        {total.count === 0 ? (
          <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{year} 年に出した請求書は、まだありません。</p>
        ) : (
          <>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label="売上 (税抜)" value={total.subtotal} count={total.count} />
              <Tile label="消費税" value={total.tax} />
              <Tile label="源泉徴収された税額" value={total.withholding} />
              <Tile label="入金済み" value={total.paid} note={`請求金額 ¥${yen.format(total.amount)} のうち`} />
            </dl>
            <div className="rounded-lg border p-4">
              <h3 className="mb-3 text-sm font-medium">月別の請求金額</h3>
              <MonthlyChart months={report.months} year={year} />
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>月</TableHead>
                      <TableHead className="text-right">件数</TableHead>
                      <TableHead className="text-right">売上 (税抜)</TableHead>
                      <TableHead className="text-right">消費税</TableHead>
                      <TableHead className="text-right">源泉徴収税</TableHead>
                      <TableHead className="text-right">請求金額</TableHead>
                      <TableHead className="text-right">うち入金済み</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.months.map((m, i) => (
                      <TableRow key={i} className={cn("hover:bg-transparent", m.count === 0 && "text-muted-foreground")}>
                        <TableCell>{i + 1} 月</TableCell>
                        <TableCell className="text-right tabular-nums">{m.count}</TableCell>
                        <TableCell className="text-right tabular-nums">{yen.format(m.subtotal)}</TableCell>
                        <TableCell className="text-right tabular-nums">{yen.format(m.tax)}</TableCell>
                        <TableCell className="text-right tabular-nums">{yen.format(m.withholding)}</TableCell>
                        <TableCell className="text-right tabular-nums">{yen.format(m.amount)}</TableCell>
                        <TableCell className="text-right tabular-nums">{yen.format(m.paid)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="hover:bg-transparent">
                      <TableCell>合計</TableCell>
                      <TableCell className="text-right tabular-nums">{total.count}</TableCell>
                      <TableCell className="text-right tabular-nums">{yen.format(total.subtotal)}</TableCell>
                      <TableCell className="text-right tabular-nums">{yen.format(total.tax)}</TableCell>
                      <TableCell className="text-right tabular-nums">{yen.format(total.withholding)}</TableCell>
                      <TableCell className="text-right tabular-nums">{yen.format(total.amount)}</TableCell>
                      <TableCell className="text-right tabular-nums">{yen.format(total.paid)}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>取引先</TableHead>
                      <TableHead className="text-right">件数</TableHead>
                      <TableHead className="text-right">請求金額</TableHead>
                      <TableHead className="text-right">割合</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.customers.slice(0, 10).map(c => (
                      <TableRow key={c.name} className="hover:bg-transparent">
                        <TableCell className="max-w-48 truncate">{c.name}</TableCell>
                        <TableCell className="text-right tabular-nums">{c.count}</TableCell>
                        <TableCell className="text-right tabular-nums">{yen.format(c.amount)}</TableCell>
                        <TableCell className="text-right tabular-nums">{total.amount > 0 ? `${Math.round(c.amount / total.amount * 100)}%` : ""}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {report.customers.length > 10 && <p className="border-t px-3 py-2 text-sm text-muted-foreground">ほか {report.customers.length - 10} 件の取引先</p>}
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              明細ごとの内訳が要るときは、<Link href="/invoices" className="underline underline-offset-4">請求書の一覧</Link>で年を選び、CSV に書き出せます。
            </p>
          </>
        )}
      </section>
    </main>
  );
}

function Tile({ label, value, count, href, alert, note }: { label: string; value: number; count?: number; href?: string; alert?: boolean; note?: string }) {
  const body = (
    <>
      <dt className="flex items-center gap-1 text-sm text-muted-foreground">
        {label}{count !== undefined && ` (${count} 件)`}
        {href && <ArrowRightIcon className="ml-auto size-3.5" />}
      </dt>
      <dd className={cn("text-2xl font-semibold tabular-nums", alert && "text-red-800")}>¥{yen.format(value)}</dd>
      {note && <dd className="text-xs text-muted-foreground tabular-nums">{note}</dd>}
    </>
  );
  const frame = cn("block rounded-lg border px-4 py-3", alert && "border-red-200 bg-red-50");
  return href ? <Link href={href} className={cn(frame, "transition-colors hover:bg-muted", alert && "hover:bg-red-100")}>{body}</Link> : <div className={frame}>{body}</div>;
}

function Todo({ title, empty, rows, kind, more, dueLabel }: { title: string; empty: string; rows: Row[]; kind: Kind; more: string; dueLabel: string }) {
  const path = kind === "invoice" ? "/invoices" : "/quotes";
  return (
    <section className="grid content-start gap-2">
      <div className="flex items-center gap-2">
        <h2 className="mr-auto font-medium">{title}</h2>
        {rows.length > 5 && <Link href={more} className="text-sm text-muted-foreground underline underline-offset-4">すべて見る ({rows.length} 件)</Link>}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rows.slice(0, 5).map(({ doc, shown }) => (
            <li key={doc.id}>
              <Link href={`${path}/${doc.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-3 py-2 text-sm transition-colors hover:bg-muted">
                <span className="truncate font-medium">{doc.customer || "(宛先なし)"}</span>
                <span className="text-right font-medium tabular-nums">¥{yen.format(doc.amount)}</span>
                <span className="truncate text-muted-foreground">{[doc.number, doc.subject].filter(Boolean).join(" ・ ")}</span>
                <span className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
                  {doc.due_on && <span className="tabular-nums">{dueLabel} {date(doc.due_on)}</span>}
                  <StatusBadge shown={shown} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
