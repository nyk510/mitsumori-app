import { FileTextIcon } from "lucide-react";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-muted p-6">
      <div className="flex items-center gap-2 text-lg font-semibold">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-highlight">
          <FileTextIcon className="size-4" />
        </span>
        見積・請求管理
      </div>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
