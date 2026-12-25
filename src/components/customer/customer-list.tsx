"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Building2Icon, EllipsisIcon, FilePlus2Icon, PencilIcon, PlusIcon, ReceiptTextIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { CustomerDialog } from "@/components/customer/customer-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deleteCustomer, listCustomers } from "@/lib/db";
import { postal, type Customer } from "@/lib/party";

const normalize = (s: string) => s.normalize("NFKC").toLowerCase();
const byName = (a: Customer, b: Customer) => a.name.localeCompare(b.name, "ja");

export function CustomerList() {
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [problem, setProblem] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const [removing, setRemoving] = useState<Customer | null>(null);

  useEffect(() => {
    let cancelled = false;
    listCustomers().then(list => { if (!cancelled) setCustomers(list); }).catch((e: Error) => { if (!cancelled) setProblem(e.message); });
    return () => { cancelled = true; };
  }, []);

  const shown = useMemo(() => {
    const words = normalize(search).split(/\s+/).filter(Boolean);
    if (!customers || !words.length) return customers ?? [];
    return customers.filter(c => {
      const text = normalize([c.name, c.contact, c.postal_code, c.address, c.note].join(" "));
      return words.every(w => text.includes(w));
    });
  }, [customers, search]);

  const saved = (customer: Customer) =>
    setCustomers(list => [...(list ?? []).filter(c => c.id !== customer.id), customer].sort(byName));
  const remove = async () => {
    if (!removing) return;
    try {
      await deleteCustomer(removing.id);
      setCustomers(list => list?.filter(c => c.id !== removing.id) ?? null);
      toast.success("取引先を削除しました。");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold">取引先</h1>
          <p className="text-sm text-muted-foreground">見積書・請求書の宛先です。登録しておくと、書類を作るときに選ぶだけで入ります。</p>
        </div>
        <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search" className="pl-8" placeholder="名前・担当者・住所で探す" aria-label="取引先を探す"
              value={search} onChange={e => setSearch(e.target.value)}
            />
          </div>
          <Button variant="outline" onClick={() => setEditing("new")}><PlusIcon data-icon="inline-start" />取引先を追加</Button>
        </div>
      </div>

      {problem ? (
        <p role="alert" className="text-sm text-destructive">{problem}</p>
      ) : !customers ? (
        <div className="grid gap-2">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-10" />)}</div>
      ) : !customers.length ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-secondary"><Building2Icon className="size-5 text-primary" /></span>
          <h2 className="font-medium">取引先はまだありません</h2>
          <p className="max-w-sm text-sm text-muted-foreground">よく取引する相手を登録しておくと、宛先を選ぶだけで見積や請求書を作れます。</p>
          <Button onClick={() => setEditing("new")}><PlusIcon data-icon="inline-start" />取引先を追加</Button>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>名前</TableHead>
                  <TableHead>担当者</TableHead>
                  <TableHead>住所</TableHead>
                  <TableHead>メモ</TableHead>
                  <TableHead className="w-10" />
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map(c => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => setEditing(c)}>
                    <TableCell className="max-w-72 truncate font-medium">
                      {c.name} <span className="font-normal text-muted-foreground">{c.honorific}</span>
                    </TableCell>
                    <TableCell className="max-w-48 truncate">{c.contact}</TableCell>
                    <TableCell className="max-w-80 truncate">{[postal(c.postal_code), c.address.replaceAll("\n", " ")].filter(Boolean).join(" ")}</TableCell>
                    <TableCell className="max-w-56 truncate text-muted-foreground">{c.note.replaceAll("\n", " ")}</TableCell>
                    <TableCell className="p-1" onClick={e => e.stopPropagation()}>
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/quotes/new?customer=${c.id}`}><FilePlus2Icon data-icon="inline-start" />見積を作る</Link>
                      </Button>
                    </TableCell>
                    <TableCell className="p-1" onClick={e => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`${c.name} の操作`}><EllipsisIcon /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-auto">
                          <DropdownMenuItem asChild><Link href={`/invoices/new?customer=${c.id}`}><ReceiptTextIcon />請求書を作る</Link></DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setEditing(c)}><PencilIcon />編集</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(c)}><Trash2Icon />削除</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {!shown.length && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">「{search}」に合う取引先はありません。</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <p className="text-sm text-muted-foreground">{search ? `${customers.length} 件中 ${shown.length} 件` : `${customers.length} 件`}</p>
        </>
      )}

      <CustomerDialog
        open={!!editing} onOpenChange={open => { if (!open) setEditing(null); }}
        customer={editing === "new" ? null : editing} onSaved={saved}
      />
      <ConfirmDialog
        open={!!removing} onOpenChange={open => { if (!open) setRemoving(null); }}
        title="この取引先を削除しますか？"
        description={removing ? `${removing.name} ${removing.honorific}。すでに作った見積・請求書は、そのまま残ります。` : undefined}
        action="削除する" destructive onConfirm={remove}
      />
    </main>
  );
}
