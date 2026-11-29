-- BDIS database schema. Paste into Supabase: SQL Editor -> New query -> Run.

-- 1. Companies and members (multi-tenancy)
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'member' check (role in ('owner','admin','manager','member')),
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);

-- 2. Company data
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  category text,
  status text not null default 'active' check (status in ('active','paused','retired')),
  launched_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.product_history (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  period date not null,
  units_sold numeric,
  revenue numeric,
  cost numeric,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.manager_work (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  manager_id uuid references auth.users(id),
  title text not null,
  kind text not null default 'project' check (kind in ('project','task','decision')),
  status text not null default 'open',
  start_date date,
  due_date date,
  completed_on date,
  outcome text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid references auth.users(id),
  action text not null,
  details jsonb,
  created_at timestamptz not null default now()
);

-- 3. Helper: which companies does the current user belong to?
create or replace function public.my_company_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select company_id from public.memberships where user_id = auth.uid();
$$;

-- 4. Row Level Security: a company can only see its own data
alter table public.companies enable row level security;
alter table public.memberships enable row level security;
alter table public.products enable row level security;
alter table public.product_history enable row level security;
alter table public.manager_work enable row level security;
alter table public.audit_events enable row level security;

create policy "members read their company" on public.companies
  for select using (id in (select public.my_company_ids()));

create policy "members read memberships of their company" on public.memberships
  for select using (company_id in (select public.my_company_ids()));

create policy "company access" on public.products
  for all using (company_id in (select public.my_company_ids()))
  with check (company_id in (select public.my_company_ids()));

create policy "company access" on public.product_history
  for all using (company_id in (select public.my_company_ids()))
  with check (company_id in (select public.my_company_ids()));

create policy "company access" on public.manager_work
  for all using (company_id in (select public.my_company_ids()))
  with check (company_id in (select public.my_company_ids()));

create policy "company read audit" on public.audit_events
  for select using (company_id in (select public.my_company_ids()));
create policy "company write audit" on public.audit_events
  for insert with check (company_id in (select public.my_company_ids()));

-- 5. On sign up: create the company and make the new user its owner
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_company_id uuid;
begin
  insert into public.companies (name)
  values (coalesce(nullif(new.raw_user_meta_data->>'company_name', ''), 'My company'))
  returning id into new_company_id;

  insert into public.memberships (company_id, user_id, full_name, role)
  values (new_company_id, new.id, new.raw_user_meta_data->>'full_name', 'owner');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
