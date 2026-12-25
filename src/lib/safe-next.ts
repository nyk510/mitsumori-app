/** ログイン後の行き先。外部のサイトへ飛ばされないよう、このサイト内のパスだけを通す。 */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}
