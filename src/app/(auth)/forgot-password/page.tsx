import type { Metadata } from "next";
import { Suspense } from "react";

import { ForgotPasswordForm } from "@/components/auth-forms";
import { Fresh } from "@/components/fresh";

export const metadata: Metadata = { title: "パスワードの再設定" };

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      {/* この画面に来るたびに、前に入力した内容を消す */}
      <Fresh><ForgotPasswordForm /></Fresh>
    </Suspense>
  );
}
