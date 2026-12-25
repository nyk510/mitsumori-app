-- 見積書作成: テンプレートと見積を、利用者ごとに保存する。
-- どの表も行レベルセキュリティ (RLS) で「自分の行だけ」読み書きできるようにする。

create function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- テンプレート (体裁)。layout は画面で作った部品の配置。
create table public.templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  layout jsonb not null check (jsonb_typeof(layout) = 'object' and octet_length(layout::text) <= 6000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index templates_user_idx on public.templates (user_id, name);
create trigger templates_touch before update on public.templates
  for each row execute function public.touch_updated_at();

-- 見積。content は入力したままの内容 ({ rounding, fields, items })。
-- 一覧と検索に使う値 (宛先、件名、合計など) は列にも持つ。
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 自分のテンプレートの id か、見本の id (sample-...)。テンプレートを消しても見積は残す。
  template_id text not null check (char_length(template_id) <= 64),
  quote_number text not null default '' check (char_length(quote_number) <= 2000),
  customer text not null default '' check (char_length(customer) <= 2000),
  subject text not null default '' check (char_length(subject) <= 2000),
  issued_on date,
  total numeric(15, 0) not null default 0,
  content jsonb not null check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 2000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quotes_user_idx on public.quotes (user_id, updated_at desc);
create trigger quotes_touch before update on public.quotes
  for each row execute function public.touch_updated_at();

alter table public.templates enable row level security;
alter table public.quotes enable row level security;

create policy "自分のテンプレートだけ読める" on public.templates
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "自分のテンプレートとして作れる" on public.templates
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "自分のテンプレートだけ直せる" on public.templates
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "自分のテンプレートだけ消せる" on public.templates
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "自分の見積だけ読める" on public.quotes
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "自分の見積として作れる" on public.quotes
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "自分の見積だけ直せる" on public.quotes
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "自分の見積だけ消せる" on public.quotes
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ログインしていない人 (anon) には何も見せない。ログインした人にも、行の読み書きだけを許す。
revoke all on public.templates, public.quotes from anon, authenticated;
grant select, insert, update, delete on public.templates, public.quotes to authenticated;
