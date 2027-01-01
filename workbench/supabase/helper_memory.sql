-- Shared memory for the Workbench Helper. Run once in the Supabase SQL editor.
create table if not exists public.helper_memory (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('qa','circuit')),
  title text not null check (length(title) <= 200),
  answer text check (length(answer) <= 1000),
  circuit jsonb check (pg_column_size(circuit) < 20000),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.helper_memory enable row level security;
create policy "read approved or own" on public.helper_memory for select using (approved or user_id = auth.uid());
create policy "add own, unapproved" on public.helper_memory for insert to authenticated with check (user_id = auth.uid() and not approved);
