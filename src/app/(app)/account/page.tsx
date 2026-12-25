import type { Metadata } from "next";

import { Fresh } from "@/components/fresh";
import { AccountSettings } from "@/components/account-settings";

export const metadata: Metadata = { title: "アカウント設定" };

export default function AccountPage() {
  return <Fresh><AccountSettings /></Fresh>;
}
