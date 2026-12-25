import type { Metadata } from "next";
import { Suspense } from "react";

import { Dashboard } from "@/components/dashboard/dashboard";

export const metadata: Metadata = { title: "ホーム" };

export default function DashboardPage() {
  // 今日の日付で数字が変わるので、開くたびに描く (あらかじめ作っておかない)
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}
