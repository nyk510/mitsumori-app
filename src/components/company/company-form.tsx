"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { getCompany, saveCompany } from "@/lib/db";
import type { Company } from "@/lib/party";
import { useUnsavedGuard } from "@/lib/unsaved";

const message = (e: unknown) => (e instanceof Error ? e.message : "処理に失敗しました。");

/** 自社情報の登録。ここの内容が、見積書・請求書の自社欄に入る。 */
export function CompanyForm() {
  const [company, setCompany] = useState<Company | null>(null);
  const [saved, setSaved] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (company) return; // 「戻る」で復元された画面では、入力途中の内容を読み直しで消さない
    let cancelled = false;
    getCompany().then(loaded => {
      if (cancelled) return;
      setCompany(loaded);
      setSaved(JSON.stringify(loaded));
    }).catch(e => { if (!cancelled) setProblem(message(e)); });
    return () => { cancelled = true; };
  }, [company]);

  const dirty = !!company && JSON.stringify(company) !== saved;
  useUnsavedGuard(dirty);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!company) return;
    setBusy(true);
    try {
      const stored = await saveCompany(company);
      setCompany(stored);
      setSaved(JSON.stringify(stored));
      toast.success("自社情報を保存しました。これから作る書類に入ります。");
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  };

  const field = (key: keyof Company, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="grid gap-2">
      <Label htmlFor={`company-${key}`}>{label}</Label>
      <Input
        id={`company-${key}`} value={company?.[key] ?? ""} onChange={e => company && setCompany({ ...company, [key]: e.target.value })}
        {...props}
      />
    </div>
  );

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold">自社情報</h1>
        <p className="text-sm text-muted-foreground">見積書と請求書に載せる、あなたの屋号 (または会社) の情報です。</p>
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">{problem}</p>
      ) : !company ? (
        <Skeleton className="h-96" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>書類に載せる内容</CardTitle>
            <CardDescription>
              空のままの項目は、書類に出ません。保存した内容は、これから作る見積・請求書に入ります (すでに保存したものは、開いて「最新の内容にする」を押すと入れ替わります)。
            </CardDescription>
          </CardHeader>
          <form onSubmit={submit} autoComplete="off">
            <CardContent className="grid gap-4">
              {field("name", "屋号・氏名 (会社名)", { maxLength: 200, placeholder: "例: サンプルデザイン事務所 山田 太郎" })}
              <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
                {field("postal_code", "郵便番号", { maxLength: 20, placeholder: "例: 100-0001", inputMode: "numeric" })}
                <div className="grid gap-2">
                  <Label htmlFor="company-address">住所</Label>
                  <Textarea
                    id="company-address" rows={2} maxLength={500} placeholder={"例: 東京都千代田区千代田 1-1\nサンプルビル 3 階"}
                    value={company.address} onChange={e => setCompany({ ...company, address: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {field("tel", "電話番号", { maxLength: 50, placeholder: "例: 03-1234-5678", type: "tel" })}
                {field("fax", "FAX", { maxLength: 50, type: "tel" })}
              </div>
              {field("email", "メールアドレス", { maxLength: 200, type: "email" })}
              <div className="grid gap-2">
                <Label htmlFor="company-registration_number">登録番号 (インボイス)</Label>
                <Input
                  id="company-registration_number" maxLength={50} placeholder="例: T1234567890123" className="sm:w-64"
                  value={company.registration_number} onChange={e => setCompany({ ...company, registration_number: e.target.value })}
                />
                <p className="text-sm text-muted-foreground">適格請求書発行事業者の登録番号です。登録していなければ空のままで構いません。</p>
                {company.registration_number.trim() !== "" && !/^T\d{13}$/.test(company.registration_number.normalize("NFKC").trim()) && (
                  <p className="text-sm text-amber-900">登録番号は、ふつう「T」と数字 13 桁です。入力を確かめてください。</p>
                )}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="company-bank_account">振込先 (請求書に載ります)</Label>
                <Textarea
                  id="company-bank_account" rows={3} maxLength={500} placeholder={"例: サンプル銀行 本店営業部 (店番 001)\n普通 1234567\nヤマダ タロウ"}
                  value={company.bank_account} onChange={e => setCompany({ ...company, bank_account: e.target.value })}
                />
              </div>
            </CardContent>
            <CardFooter className="mt-6 gap-3">
              <Button type="submit" disabled={busy || !dirty}>{busy ? "保存中…" : "保存"}</Button>
              <span className="text-sm text-muted-foreground">{dirty ? "保存していない変更があります" : "保存済み"}</span>
            </CardFooter>
          </form>
        </Card>
      )}
      <p className="text-sm text-muted-foreground">
        ロゴや印影は、テンプレートの編集画面で「ロゴ・印影」から置けます。載せる位置や文字の大きさも、テンプレートで決めます。
      </p>
    </main>
  );
}
