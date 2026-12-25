"use client";

import { useState } from "react";
import { ChevronsUpDownIcon, PlusIcon } from "lucide-react";

import { CustomerDialog } from "@/components/customer/customer-dialog";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Customer, CustomerInput } from "@/lib/party";

const normalize = (s: string) => s.normalize("NFKC").toLowerCase();

type Props = {
  customers: Customer[];
  /** いま宛先に入っている名前。一覧で印を付ける。 */
  current: string;
  /** 「新しい取引先を登録」を選んだときに、最初から入れておく内容 (いまの宛先の欄)。 */
  draft: CustomerInput;
  onPick: (customer: Customer) => void;
  /** 新しく登録した取引先。一覧に加えて、宛先にも入れる。 */
  onCreated: (customer: Customer) => void;
};

/** 登録した取引先を探して選ぶ。見つからなければ、その場で登録できる。 */
export function CustomerPicker({ customers, current, draft, onPick, onCreated }: Props) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const known = customers.some(c => c.name === current.trim());

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" role="combobox" aria-expanded={open} className="justify-between sm:w-72">
            取引先から選ぶ<ChevronsUpDownIcon data-icon="inline-end" className="text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-0">
          <Command filter={(_, search, keywords) => (normalize((keywords ?? []).join(" ")).includes(normalize(search)) ? 1 : 0)}>
            {customers.length > 0 && <CommandInput placeholder="名前・担当者で探す" aria-label="取引先を探す" />}
            <CommandList>
              {customers.length > 0
                ? <CommandEmpty>合う取引先はありません。</CommandEmpty>
                : <p className="px-3 pt-4 pb-2 text-sm text-muted-foreground">取引先はまだ登録されていません。</p>}
              {customers.length > 0 && (
                <CommandGroup>
                  {customers.map(c => (
                    <CommandItem
                      key={c.id} value={c.id} keywords={[c.name, c.contact, c.address]} data-checked={c.name === current.trim()}
                      onSelect={() => { onPick(c); setOpen(false); }}
                    >
                      <span className="grid min-w-0">
                        <span className="truncate">{c.name} <span className="text-muted-foreground">{c.honorific}</span></span>
                        {c.contact && <span className="truncate text-xs text-muted-foreground">{c.contact}</span>}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              <CommandSeparator alwaysRender />
              <CommandGroup forceMount>
                <CommandItem forceMount value="新しい取引先を登録" onSelect={() => { setOpen(false); setAdding(true); }}>
                  <PlusIcon />
                  <span className="truncate">{draft.name && !known ? `「${draft.name}」を取引先に登録` : "新しい取引先を登録"}</span>
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <CustomerDialog open={adding} onOpenChange={setAdding} customer={known ? null : draft} onSaved={onCreated} />
    </>
  );
}
