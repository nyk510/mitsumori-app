"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { saveCustomer } from "@/lib/db";
import { emptyCustomer, HONORIFICS, type Customer, type CustomerInput } from "@/lib/party";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 直す取引先。新しく作るときは id のない内容 (省くと空)。 */
  customer?: (CustomerInput & { id?: string }) | null;
  onSaved: (customer: Customer) => void;
};

/** 取引先を追加・編集する。 */
export function CustomerDialog({ open, onOpenChange, customer, onSaved }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* 開くたびに作り直して、前の入力を残さない */}
        {open && <CustomerForm customer={customer ?? emptyCustomer()} onSaved={onSaved} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function CustomerForm({ customer, onSaved, onClose }: { customer: CustomerInput & { id?: string }; onSaved: Props["onSaved"]; onClose: () => void }) {
  const [draft, setDraft] = useState(customer);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<CustomerInput>) => setDraft({ ...draft, ...patch });
  const honorifics = HONORIFICS.includes(draft.honorific) || !draft.honorific ? HONORIFICS : [...HONORIFICS, draft.honorific];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation(); // 書類の編集画面の中で開いたとき、外側のフォームまで送らない
    setBusy(true);
    setProblem("");
    try {
      const saved = await saveCustomer(draft);
      toast.success(customer.id ? "取引先を保存しました。" : "取引先を登録しました。");
      onSaved(saved);
      onClose();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "処理に失敗しました。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} autoComplete="off" className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{customer.id ? "取引先を編集" : "取引先を追加"}</DialogTitle>
        <DialogDescription>見積や請求書で選ぶと、宛先の欄にこの内容が入ります。</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <div className="grid grid-cols-[1fr_6.5rem] gap-3">
          <div className="grid gap-2">
            <Label htmlFor="customer-name">名前 (会社名・氏名)</Label>
            <Input id="customer-name" required maxLength={200} autoFocus value={draft.name} onChange={e => set({ name: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="customer-honorific">敬称</Label>
            <Select value={draft.honorific || "御中"} onValueChange={honorific => set({ honorific })}>
              <SelectTrigger id="customer-honorific" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{honorifics.map(h => <SelectItem key={h} value={h}>{h}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="customer-contact">担当者</Label>
          <Input id="customer-contact" maxLength={200} placeholder="例: 総務部 山田" value={draft.contact} onChange={e => set({ contact: e.target.value })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
          <div className="grid gap-2">
            <Label htmlFor="customer-postal">郵便番号</Label>
            <Input id="customer-postal" maxLength={20} inputMode="numeric" value={draft.postal_code} onChange={e => set({ postal_code: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="customer-address">住所</Label>
            <Textarea id="customer-address" rows={2} maxLength={500} value={draft.address} onChange={e => set({ address: e.target.value })} />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="customer-note">メモ (書類には出ません)</Label>
          <Textarea id="customer-note" rows={2} maxLength={2000} value={draft.note} onChange={e => set({ note: e.target.value })} />
        </div>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>やめる</Button>
        <Button type="submit" disabled={busy}>{busy ? "保存中…" : customer.id ? "保存" : "登録"}</Button>
      </DialogFooter>
    </form>
  );
}
