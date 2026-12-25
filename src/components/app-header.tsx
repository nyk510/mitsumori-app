"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type MouseEvent } from "react";
import { Building2Icon, CircleUserRoundIcon, FileTextIcon, LogOutIcon, PlusIcon, ReceiptTextIcon, SettingsIcon } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { createClient } from "@/lib/supabase/client";
import { confirmLeave } from "@/lib/unsaved";

const NAV = [
  { href: "/dashboard", label: "ホーム" },
  { href: "/quotes", label: "見積" },
  { href: "/invoices", label: "請求" },
  { href: "/customers", label: "取引先" },
  { href: "/templates", label: "テンプレート" },
];
const CREATE = [
  { href: "/quotes/new", label: "見積書", icon: FileTextIcon },
  { href: "/invoices/new", label: "請求書", icon: ReceiptTextIcon },
];
const guard = (event: MouseEvent) => {
  if (!confirmLeave()) event.preventDefault();
};

export function AppHeader() {
  const pathname = usePathname();
  const [email, setEmail] = useState("");

  useEffect(() => {
    const { data } = createClient().auth.onAuthStateChange((event, session) => {
      setEmail(session?.user.email ?? "");
      // ほかのタブでログアウトしたときや、期限が切れたとき
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 裏に残った画面の状態ごと捨てるため、あえてページを読み直す
      if (!session && (event === "SIGNED_OUT" || event === "INITIAL_SESSION")) window.location.assign("/login");
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    if (!confirmLeave()) return;
    await createClient().auth.signOut(); // このあと上の監視が働き、ログイン画面を読み直す (裏に残った画面の状態も捨てる)
  };

  return (
    <HeaderFrame>
      <nav className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
        {NAV.map(({ href, label }) => (
          <Button
            key={href} asChild variant="ghost"
            className={cn("text-muted-foreground max-sm:px-2", pathname.startsWith(href) && "bg-secondary text-primary hover:bg-secondary hover:text-primary")}
          >
            <Link href={href} onClick={guard} aria-current={pathname.startsWith(href) ? "page" : undefined}>{label}</Link>
          </Button>
        ))}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button><PlusIcon data-icon="inline-start" /><span className="max-sm:sr-only">新規作成</span></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-40">
            {CREATE.map(({ href, label, icon: Icon }) => (
              <DropdownMenuItem key={href} asChild>
                <Link
                  href={href}
                  onClick={event => {
                    guard(event);
                    // 新しい書類の画面でもう一度選んだときも、白紙から始める
                    if (!event.defaultPrevented && pathname === href) {
                      event.preventDefault();
                      window.location.assign(href); // 裏に残った画面の状態ごと捨てるため、あえてページを読み直す
                    }
                  }}
                >
                  <Icon />{label}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="アカウント"><CircleUserRoundIcon /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{email || "ログイン中"}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/company" onClick={guard}><Building2Icon />自社情報</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/account" onClick={guard}><SettingsIcon />アカウント設定</Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={signOut}><LogOutIcon />ログアウト</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </HeaderFrame>
  );
}

/** 中身を読み込む前にも同じ高さで出す枠。 */
export function HeaderFrame({ children }: { children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 sm:gap-4 sm:px-4">
      <Link href="/dashboard" onClick={guard} className="flex shrink-0 items-center gap-2 font-semibold">
        <span className="flex size-7 items-center justify-center rounded-md bg-primary text-highlight">
          <FileTextIcon className="size-4" />
        </span>
        <span className="hidden lg:inline">見積・請求管理</span>
      </Link>
      {children}
    </header>
  );
}
