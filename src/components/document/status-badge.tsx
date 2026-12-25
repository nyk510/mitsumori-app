import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { SHOWN_LABEL, type Shown } from "@/lib/kind";

const TONE: Record<Shown, string> = {
  draft: "bg-highlight text-highlight-foreground",
  sent: "bg-secondary text-secondary-foreground",
  unpaid: "bg-secondary text-secondary-foreground",
  expired: "bg-amber-100 text-amber-900",
  overdue: "bg-red-100 text-red-800",
  accepted: "bg-emerald-100 text-emerald-900",
  paid: "bg-emerald-100 text-emerald-900",
  declined: "bg-muted text-muted-foreground",
};

/** 書類の状態。色だけに頼らず、必ず文字でも示す。 */
export function StatusBadge({ shown, className }: { shown: Shown; className?: string }) {
  return <Badge variant="outline" className={cn(TONE[shown], className)}>{SHOWN_LABEL[shown]}</Badge>;
}
