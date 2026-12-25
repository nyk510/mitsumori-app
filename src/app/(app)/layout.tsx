import { Suspense } from "react";

import { AppHeader, HeaderFrame } from "@/components/app-header";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Suspense fallback={<HeaderFrame />}>
        <AppHeader />
      </Suspense>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </>
  );
}
