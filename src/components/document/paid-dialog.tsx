"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { day } from "@/lib/kind";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** どの請求書か (番号や宛先)。 */
  description?: string;
  onConfirm: (paidOn: string) => void;
};

/** 請求書を「入金済み」にするとき、入金日を聞く。 */
export function PaidDialog({ open, onOpenChange, description, onConfirm }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        {/* 開くたびに、今日の日付から始める */}
        {open && <PaidForm description={description} onCancel={() => onOpenChange(false)} onConfirm={onConfirm} />}
      </DialogContent>
    </Dialog>
  );
}

function PaidForm({ description, onCancel, onConfirm }: Pick<Props, "description" | "onConfirm"> & { onCancel: () => void }) {
  const [paidOn, setPaidOn] = useState(day());
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return;
    onConfirm(paidOn);
    onCancel();
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>入金済みにする</DialogTitle>
        <DialogDescription>{description || "入金を確認した日を記録します。"}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="paid-on">入金日</Label>
        <Input id="paid-on" type="date" required value={paidOn} max="9999-12-31" onChange={e => setPaidOn(e.target.value)} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>やめる</Button>
        <Button type="submit">入金済みにする</Button>
      </DialogFooter>
    </form>
  );
}
