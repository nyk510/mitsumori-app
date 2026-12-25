// 保存していない変更があるあいだ、画面を離れる前に確かめる。
import { useEffect } from "react";

let dirty = false;

/** 画面内のリンクで移動する前に呼ぶ。移動してよければ true。 */
export function confirmLeave(): boolean {
  return !dirty || window.confirm("保存していない変更があります。破棄して移動しますか？");
}

export function useUnsavedGuard(unsaved: boolean) {
  useEffect(() => {
    dirty = unsaved;
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      dirty = false;
      window.removeEventListener("beforeunload", warn);
    };
  }, [unsaved]);
}
