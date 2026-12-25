"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { MailCheckIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authMessage, MIN_PASSWORD } from "@/lib/auth-errors";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/client";

function Field({ id, label, hint, ...props }: { id: string; label: string; hint?: ReactNode } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {hint}
      </div>
      <Input id={id} name={id} required {...props} />
    </div>
  );
}

function Problem({ message }: { message: string }) {
  return message ? <p role="alert" className="text-sm text-destructive">{message}</p> : null;
}

/** 送信中は二重に押せないようにし、失敗したら理由を出す。 */
function useSubmit(action: (form: FormData) => Promise<string | void>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setProblem("");
    try {
      const failed = await action(new FormData(form));
      setProblem(failed ?? "");
      if (!failed) form.reset(); // 画面を離れたあとに、パスワードを欄に残さない
    } finally {
      setBusy(false);
    }
  };
  // method="post": 画面の準備が終わる前に送信されても、入力内容が URL に載らないようにする
  return { busy, problem, form: { onSubmit, method: "post" as const } };
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { busy, problem, form } = useSubmit(async form => {
    const { error } = await createClient().auth.signInWithPassword({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    if (error) return authMessage(error);
    router.replace(safeNext(params.get("next")));
    router.refresh();
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>ログイン</CardTitle>
        <CardDescription>登録したメールアドレスとパスワードを入力してください。</CardDescription>
      </CardHeader>
      <form {...form}>
        <CardContent className="grid gap-4">
          {params.get("error") === "link" && (
            <Problem message="リンクの有効期限が切れているか、すでに使われています。もう一度お試しください。" />
          )}
          <Field id="email" label="メールアドレス" type="email" autoComplete="email" autoFocus />
          <Field
            id="password" label="パスワード" type="password" autoComplete="current-password"
            hint={<Link href="/forgot-password" className="text-sm text-muted-foreground underline-offset-4 hover:underline">お忘れですか？</Link>}
          />
          <Problem message={problem} />
          <Button type="submit" size="lg" disabled={busy}>{busy ? "ログイン中…" : "ログイン"}</Button>
        </CardContent>
      </form>
      <CardFooter className="justify-center text-sm text-muted-foreground">
        はじめての方は
        <Link href="/signup" className="ml-1 font-medium text-primary underline underline-offset-4">アカウントを作成</Link>
      </CardFooter>
    </Card>
  );
}

function Sent({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardContent className="grid gap-4">
        <Alert>
          <MailCheckIcon />
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription>{children}</AlertDescription>
        </Alert>
        <Button asChild variant="outline" size="lg"><Link href="/login">ログイン画面へ</Link></Button>
      </CardContent>
    </Card>
  );
}

export function SignupForm() {
  const router = useRouter();
  const [sentTo, setSentTo] = useState("");
  const { busy, problem, form } = useSubmit(async form => {
    const email = String(form.get("email")).trim(), password = String(form.get("password"));
    if (password.length < MIN_PASSWORD) return `パスワードは ${MIN_PASSWORD} 文字以上にしてください。`;
    if (password !== form.get("confirm")) return "確認用のパスワードが一致しません。";
    const { data, error } = await createClient().auth.signUp({
      email, password, options: { emailRedirectTo: `${location.origin}/auth/callback` },
    });
    if (error) return authMessage(error);
    if (!data.session) return setSentTo(email); // メールの確認が必要な設定のとき
    router.replace("/dashboard");
    router.refresh();
  });
  if (sentTo) {
    return <Sent title="確認メールを送りました">{sentTo} に届いたメールのリンクを開くと、登録が完了します。</Sent>;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>アカウントを作成</CardTitle>
        <CardDescription>作った見積・請求書とテンプレートは、このアカウントに保存されます。</CardDescription>
      </CardHeader>
      <form {...form}>
        <CardContent className="grid gap-4">
          <Field id="email" label="メールアドレス" type="email" autoComplete="email" autoFocus />
          <Field id="password" label={`パスワード (${MIN_PASSWORD} 文字以上)`} type="password" autoComplete="new-password" minLength={MIN_PASSWORD} />
          <Field id="confirm" label="パスワード (確認)" type="password" autoComplete="new-password" />
          <Problem message={problem} />
          <Button type="submit" size="lg" disabled={busy}>{busy ? "作成中…" : "アカウントを作成"}</Button>
        </CardContent>
      </form>
      <CardFooter className="justify-center text-sm text-muted-foreground">
        登録済みの方は
        <Link href="/login" className="ml-1 font-medium text-primary underline underline-offset-4">ログイン</Link>
      </CardFooter>
    </Card>
  );
}

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState("");
  const { busy, problem, form } = useSubmit(async form => {
    const email = String(form.get("email")).trim();
    const { error } = await createClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${location.origin}/auth/callback?next=/account`,
    });
    if (error) return authMessage(error);
    setSentTo(email);
  });
  if (sentTo) {
    return <Sent title="メールを送りました">{sentTo} が登録されていれば、パスワードを設定し直すためのリンクが届きます。</Sent>;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>パスワードの再設定</CardTitle>
        <CardDescription>登録したメールアドレスに、再設定用のリンクを送ります。</CardDescription>
      </CardHeader>
      <form {...form}>
        <CardContent className="grid gap-4">
          <Field id="email" label="メールアドレス" type="email" autoComplete="email" autoFocus />
          <Problem message={problem} />
          <Button type="submit" size="lg" disabled={busy}>{busy ? "送信中…" : "再設定用のメールを送る"}</Button>
        </CardContent>
      </form>
      <CardFooter className="justify-center text-sm">
        <Link href="/login" className="text-muted-foreground underline-offset-4 hover:underline">ログイン画面へ戻る</Link>
      </CardFooter>
    </Card>
  );
}
