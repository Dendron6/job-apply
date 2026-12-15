-- Run this once in the Supabase SQL editor.
-- It lets each signed-in user read and write only their own profile, applications, and resume PDFs.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  target_title text not null default '',
  location text not null default '',
  email text not null default '',
  phone text not null default '',
  links text not null default '',
  summary text not null default '',
  skills jsonb not null default '[]'::jsonb,
  experience text not null default '',
  projects text not null default '',
  education text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  company text not null default '',
  role text not null default '',
  url text not null default '',
  status text not null default 'applied',
  created_at timestamptz not null default now(),
  score integer,
  tailored_score integer,
  ai_score integer,
  notes text not null default '',
  headline text not null default '',
  resume_name text not null default ''
);

alter table public.applications add column if not exists tailored_score integer;
alter table public.applications add column if not exists ai_score integer;
alter table public.applications add column if not exists salary text not null default '';

create index if not exists applications_user_id_idx on public.applications (user_id);

alter table public.profiles enable row level security;
alter table public.applications enable row level security;

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.applications to authenticated;

drop policy if exists "profiles_owner" on public.profiles;
create policy "profiles_owner" on public.profiles
  for all to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "applications_owner" on public.applications;
create policy "applications_owner" on public.applications
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

insert into storage.buckets (id, name, public)
values ('resumes', 'resumes', false)
on conflict (id) do nothing;

drop policy if exists "resumes_owner_read" on storage.objects;
create policy "resumes_owner_read" on storage.objects
  for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "resumes_owner_insert" on storage.objects;
create policy "resumes_owner_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "resumes_owner_update" on storage.objects;
create policy "resumes_owner_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "resumes_owner_delete" on storage.objects;
create policy "resumes_owner_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
