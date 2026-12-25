import { createBrowserClient } from "@supabase/ssr";

/** ブラウザー用の Supabase クライアント。ログイン状態は Cookie に持ち、読み書きは RLS で本人の行だけに限られる。 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
