-- 請求書と、見積・請求の状態 (送付済み・受注・入金済みなど)、振込先を加える。
-- 既存の行はそのまま残る (テンプレートは見積用、見積は「下書き」になる)。

-- テンプレートは、見積書用か請求書用かを持つ。
alter table public.templates
  add column kind text not null default 'quote' check (kind in ('quote', 'invoice'));

-- 見積の状態と有効期限。有効期限は content の中にもあるが、一覧で「期限切れ」を出すために列にも持つ。
alter table public.quotes
  add column status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined')),
  add column valid_until date;

-- すでにある見積の有効期限を写す。更新日は変えない。日付として読めない値は飛ばす。
alter table public.quotes disable trigger quotes_touch;
do $$
declare
  r record;
begin
  for r in select id, content -> 'fields' ->> '有効期限' as v from public.quotes loop
    begin
      if r.v ~ '^\d{4}-\d{2}-\d{2}$' then
        update public.quotes set valid_until = r.v::date where id = r.id;
      end if;
    exception when others then
      null;
    end;
  end loop;
end;
$$;
alter table public.quotes enable trigger quotes_touch;

-- 自社情報に振込先 (請求書に載せる)。
alter table public.companies
  add column bank_account text not null default '' check (char_length(bank_account) <= 500);

-- 請求書。content は見積と同じ形 ({ rounding, fields, company, items })。
-- 一覧・集計に使う値 (金額、期限、状態など) は列にも持つ。
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 自分のテンプレートの id か、見本の id (sample-...)。テンプレートを消しても請求書は残す。
  template_id text not null check (char_length(template_id) <= 64),
  -- もとになった見積。見積を消しても請求書は残す。
  quote_id uuid references public.quotes (id) on delete set null,
  invoice_number text not null default '' check (char_length(invoice_number) <= 2000),
  customer text not null default '' check (char_length(customer) <= 2000),
  subject text not null default '' check (char_length(subject) <= 2000),
  issued_on date,
  due_on date,
  -- 小計 (税抜)、消費税、合計 (税込)、源泉徴収税、請求金額 (合計 − 源泉徴収税)
  subtotal numeric(15, 0) not null default 0,
  tax numeric(15, 0) not null default 0,
  total numeric(15, 0) not null default 0,
  withholding numeric(15, 0) not null default 0,
  amount_due numeric(15, 0) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid')),
  paid_on date,
  content jsonb not null check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 2000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invoices_user_idx on public.invoices (user_id, issued_on desc);
create index invoices_quote_idx on public.invoices (quote_id) where quote_id is not null;
create trigger invoices_touch before update on public.invoices
  for each row execute function public.touch_updated_at();

alter table public.invoices enable row level security;

-- もとの見積として指せるのは、自分の見積だけ。
create policy "自分の請求書だけ読める" on public.invoices
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "自分の請求書として作れる" on public.invoices
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and (quote_id is null or exists (select 1 from public.quotes q where q.id = quote_id and q.user_id = (select auth.uid())))
  );
create policy "自分の請求書だけ直せる" on public.invoices
  for update to authenticated using ((select auth.uid()) = user_id) with check (
    (select auth.uid()) = user_id
    and (quote_id is null or exists (select 1 from public.quotes q where q.id = quote_id and q.user_id = (select auth.uid())))
  );
create policy "自分の請求書だけ消せる" on public.invoices
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ログインしていない人 (anon) には何も見せない。ログインした人にも、行の読み書きだけを許す。
revoke all on public.invoices from anon, authenticated;
grant select, insert, update, delete on public.invoices to authenticated;
