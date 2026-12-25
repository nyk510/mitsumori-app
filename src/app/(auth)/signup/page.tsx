import type { Metadata } from "next";
import { Suspense } from "react";

import { SignupForm } from "@/components/auth-forms";
import { Fresh } from "@/components/fresh";

export const metadata: Metadata = { title: "アカウントを作成" };

export default function SignupPage() {
  return (
    <Suspense>
      {/* この画面に来るたびに、前に入力した内容を消す */}
      <Fresh><SignupForm /></Fresh>
    </Suspense>
  );
}
