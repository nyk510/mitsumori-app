// すべての画面の手前で、ログイン状態を確かめて振り分ける。
// ここは「見せる画面の振り分け」だけ。データそのものは Supabase の RLS が守る。
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/signup", "/forgot-password", "/auth"];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        // 期限の近いログイン情報は更新され、ここで Cookie を書き直す
        setAll: list => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;

  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC.some(p => pathname === p || pathname.startsWith(`${p}/`));
  const go = (path: string, next?: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = next ? `?next=${encodeURIComponent(next)}` : "";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach(c => redirect.cookies.set(c));
    return redirect;
  };
  if (!signedIn && !isPublic) return go("/login", pathname === "/" ? undefined : pathname + request.nextUrl.search);
  if (signedIn && (pathname === "/login" || pathname === "/signup")) return go("/dashboard");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
