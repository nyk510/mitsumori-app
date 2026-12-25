import type { Metadata } from "next";
import { Suspense } from "react";

import { LoginForm } from "@/components/auth-forms";
import { Fresh } from "@/components/fresh";

export const metadata: Metadata = { title: "ログイン" };

export default function LoginPage() {
  return (
    <Suspense>
      {/* この画面に来るたびに、前に入力した内容を消す */}
      <Fresh><LoginForm /></Fresh>
    </Suspense>
  );
}
