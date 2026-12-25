import type { Metadata } from "next";

import { CompanyForm } from "@/components/company/company-form";
import { Fresh } from "@/components/fresh";

export const metadata: Metadata = { title: "自社情報" };

export default function CompanyPage() {
  return <Fresh><CompanyForm /></Fresh>;
}
