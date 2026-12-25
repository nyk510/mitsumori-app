import type { Metadata } from "next";

import { CustomerList } from "@/components/customer/customer-list";

export const metadata: Metadata = { title: "取引先" };

export default function CustomersPage() {
  return <CustomerList />;
}
