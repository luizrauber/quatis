-- ============================================================================
-- Quatis — Schema PostgreSQL + Row Level Security (Supabase)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tabela de Perfis & Token da CLI/MCP
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null,
  api_token text not null unique default ('quatis_' || encode(gen_random_bytes(24), 'hex')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_api_token on public.profiles (api_token);

alter table public.profiles enable row level security;

-- Usuário autenticado só lê o próprio perfil
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

-- Usuário autenticado só atualiza o próprio perfil
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Trigger para criar perfil automaticamente quando um usuário se cadastra
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    coalesce(new.email, '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Função segura para o próprio usuário rotacionar seu token da CLI/MCP
create or replace function public.regenerate_api_token()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  new_token text;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;

  new_token := 'quatis_' || encode(gen_random_bytes(24), 'hex');

  update public.profiles
     set api_token = new_token,
         updated_at = now()
   where id = auth.uid();

  return new_token;
end;
$$;

grant execute on function public.regenerate_api_token() to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Tabela de Relatórios Publicados
-- ----------------------------------------------------------------------------
create table if not exists public.reports (
  id text primary key,
  owner_id uuid references auth.users (id) on delete cascade,
  project_name text not null,
  app_url text,
  overall_score integer not null check (overall_score >= 0 and overall_score <= 100),
  readiness text not null check (readiness in ('red', 'yellow', 'green')),
  findings_count integer not null default 0,
  is_public boolean not null default false,
  report_json jsonb not null,
  screenshots_data jsonb not null default '{}'::jsonb,
  published_at timestamptz not null default now()
);

create index if not exists idx_reports_owner_published
  on public.reports (owner_id, published_at desc);

alter table public.reports enable row level security;

-- Dono pode ler seus próprios relatórios; qualquer pessoa pode ler relatórios marcados como públicos
drop policy if exists "reports_select_own_or_public" on public.reports;
create policy "reports_select_own_or_public"
  on public.reports
  for select
  to anon, authenticated
  using (is_public = true or auth.uid() = owner_id);

-- Apenas usuário autenticado pode inserir relatórios em seu próprio nome
drop policy if exists "reports_insert_own" on public.reports;
create policy "reports_insert_own"
  on public.reports
  for insert
  to authenticated
  with check (auth.uid() = owner_id);

-- Apenas o dono pode atualizar (ex.: alternar is_public)
drop policy if exists "reports_update_own" on public.reports;
create policy "reports_update_own"
  on public.reports
  for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Apenas o dono pode excluir seus relatórios
drop policy if exists "reports_delete_own" on public.reports;
create policy "reports_delete_own"
  on public.reports
  for delete
  to authenticated
  using (auth.uid() = owner_id);
