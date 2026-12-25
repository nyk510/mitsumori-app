"use client";

import { useRouter } from "next/navigation";
import { Fragment, type ReactNode } from "react";

/**
 * リンクなどでこの画面に来るたびに、中身を作り直す。
 * Next.js は移動前の画面の状態 (入力した値など) を裏で保持するので、何もしないと前回の入力がそのまま出てくる。
 * ブラウザーの「戻る」「進む」で戻ったときだけは、入力途中の状態を復元する。
 */
export function Fresh({ children, id = "" }: { children: ReactNode; id?: string }) {
  const { bfcacheId } = useRouter();
  return <Fragment key={`${bfcacheId}:${id}`}>{children}</Fragment>;
}
