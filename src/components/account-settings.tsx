"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authMessage, MIN_PASSWORD } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

export function AccountSettings() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget, data = new FormData(form);
    const password = String(data.get("password"));
    if (password.length < MIN_PASSWORD) return setProblem(`パスワードは ${MIN_PASSWORD} 文字以上にしてください。`);
    if (password !== data.get("confirm")) return setProblem("確認用のパスワードが一致しません。");
    setBusy(true);
    setProblem("");
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (error) return setProblem(authMessage(error));
    form.reset();
    toast.success("パスワードを変更しました。");
  };

  const signOut = async () => {
    await createClient().auth.signOut();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 裏に残った画面の状態ごと捨てるため、あえてページを読み直す
    window.location.assign("/login");
  };

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4 sm:p-6">
      <h1 className="text-xl font-semibold">アカウント設定</h1>
      <Card>
        <CardHeader>
          <CardTitle>ログイン中のアカウント</CardTitle>
          <CardDescription>見積・請求書とテンプレートは、このアカウントに保存されています。</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          <Label htmlFor="email">メールアドレス</Label>
          <Input id="email" value={email} readOnly />
        </CardContent>
        <CardFooter>
          <Button variant="outline" onClick={signOut}>ログアウト</Button>
        </CardFooter>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>パスワードの変更</CardTitle>
          <CardDescription>再設定用のメールから来た場合も、ここで新しいパスワードを決めてください。</CardDescription>
        </CardHeader>
        <form onSubmit={changePassword}>
          <CardContent className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="password">新しいパスワード ({MIN_PASSWORD} 文字以上)</Label>
              <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="confirm">新しいパスワード (確認)</Label>
              <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
            </div>
            {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
            <div><Button type="submit" disabled={busy}>{busy ? "変更中…" : "パスワードを変更"}</Button></div>
          </CardContent>
        </form>
      </Card>
    </main>
  );
}
