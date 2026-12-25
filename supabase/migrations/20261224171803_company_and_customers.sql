-- 自社情報と取引先を、利用者ごとに保存する。
-- 見積には、作ったときの自社情報と宛先を写して持たせる (content の中)。あとで登録内容を直しても、出した見積は変わらない。

-- 自社情報。利用者ごとに 1 行。
create table public.companies (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 200),
  postal_code text not null default '' check (char_length(postal_code) <= 20),
  address text not null default '' check (char_length(address) <= 500),
  tel text not null default '' check (char_length(tel) <= 50),
  fax text not null default '' check (char_length(fax) <= 50),
  email text not null default '' check (char_length(email) <= 200),
  -- 適格請求書発行事業者の登録番号 (T + 13 桁)
  registration_number text not null default '' check (char_length(registration_number) <= 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger companies_touch before update on public.companies
  for each row execute function public.touch_updated_at();

-- 取引先 (見積の宛先)。
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  -- 御中・様・殿 など
  honorific text not null default '御中' check (char_length(honorific) <= 10),
  -- 先方の担当者 (部署と氏名)
  contact text not null default '' check (char_length(contact) <= 200),
  postal_code text not null default '' check (char_length(postal_code) <= 20),
  address text not null default '' check (char_length(address) <= 500),
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_user_idx on public.customers (user_id, name);
create trigger customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();

alter table public.companies enable row level security;
alter table public.customers enable row level security;

create policy "自分の自社情報だけ読める" on public.companies
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "自分の自社情報として作れる" on public.companies
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "自分の自社情報だけ直せる" on public.companies
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "自分の自社情報だけ消せる" on public.companies
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "自分の取引先だけ読める" on public.customers
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "自分の取引先として作れる" on public.customers
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "自分の取引先だけ直せる" on public.customers
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "自分の取引先だけ消せる" on public.customers
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ログインしていない人 (anon) には何も見せない。ログインした人にも、行の読み書きだけを許す。
revoke all on public.companies, public.customers from anon, authenticated;
grant select, insert, update, delete on public.companies, public.customers to authenticated;
