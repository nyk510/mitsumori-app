"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CopyIcon, EllipsisIcon, FilePlus2Icon, PencilIcon, PlusIcon, ReceiptTextIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { PaperView } from "@/components/paper/paper-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { deleteTemplate, listTemplates, type Template } from "@/lib/db";
import { KIND, KINDS } from "@/lib/kind";

export function TemplateList() {
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [problem, setProblem] = useState("");
  const [removing, setRemoving] = useState<Template | null>(null);

  useEffect(() => {
    let cancelled = false;
    listTemplates().then(list => { if (!cancelled) setTemplates(list); }).catch((e: Error) => { if (!cancelled) setProblem(e.message); });
    return () => { cancelled = true; };
  }, []);

  const remove = async () => {
    if (!removing) return;
    try {
      await deleteTemplate(removing.id);
      setTemplates(list => list?.filter(t => t.id !== removing.id) ?? null);
      toast.success("テンプレートを削除しました。");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold">テンプレート</h1>
          <p className="text-sm text-muted-foreground">見積書と請求書の体裁です。見本の写しから作るか、白紙から部品を置いて作れます。</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="ml-auto"><PlusIcon data-icon="inline-start" />白紙から作る</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            {KINDS.map(kind => (
              <DropdownMenuItem key={kind} asChild><Link href={`/templates/new?kind=${kind}`}>{KIND[kind].paper}のテンプレート</Link></DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {problem ? (
        <p role="alert" className="text-sm text-destructive">{problem}</p>
      ) : !templates ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">{[0, 1, 2].map(i => <Skeleton key={i} className="h-96" />)}</div>
      ) : (
        KINDS.map(kind => (
          <section key={kind} className="grid gap-3" aria-labelledby={`templates-${kind}`}>
            <h2 id={`templates-${kind}`} className="font-medium">{KIND[kind].paper}</h2>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] items-start gap-4">
              {templates.filter(t => t.kind === kind).map(t => {
            const editHref = t.builtin ? `/templates/new?from=${t.id}` : `/templates/${t.id}`;
            return (
              <li key={t.id} className="flex flex-col overflow-hidden rounded-xl border bg-card">
                <Link href={editHref} tabIndex={-1} aria-hidden className="block border-b">
                  <PaperView layout={t.layout} thumb />
                </Link>
                <div className="flex flex-col gap-3 p-3">
                  <div className="flex items-start gap-2">
                    <h3 className="min-w-0 flex-1 font-medium break-words">{t.name}</h3>
                    {t.builtin && <Badge variant="secondary">見本</Badge>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button asChild size="sm" className="flex-1">
                      <Link href={`${KIND[kind].path}/new?template=${t.id}`}><FilePlus2Icon data-icon="inline-start" />{KIND[kind].name}を作る</Link>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <Link href={editHref}>{t.builtin ? <><CopyIcon data-icon="inline-start" />写しを編集</> : <><PencilIcon data-icon="inline-start" />編集</>}</Link>
                    </Button>
                    {(!t.builtin || kind === "quote") && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`${t.name} の操作`}><EllipsisIcon /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-auto">
                          {!t.builtin && <DropdownMenuItem asChild><Link href={`/templates/new?from=${t.id}`}><CopyIcon />写しを作る</Link></DropdownMenuItem>}
                          {kind === "quote" && (
                            <DropdownMenuItem asChild>
                              <Link href={`/templates/new?from=${t.id}&kind=invoice`}><ReceiptTextIcon />請求書用の写しを作る</Link>
                            </DropdownMenuItem>
                          )}
                          {!t.builtin && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(t)}><Trash2Icon />削除</DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>
              </li>
            );
              })}
            </ul>
          </section>
        ))
      )}

      <ConfirmDialog
        open={!!removing} onOpenChange={open => { if (!open) setRemoving(null); }}
        title={`「${removing?.name ?? ""}」を削除しますか？`}
        description="元に戻せません。このテンプレートで作った書類は残り、開くときは別のテンプレートで表示されます。"
        action="削除する" destructive onConfirm={remove}
      />
    </main>
  );
}
