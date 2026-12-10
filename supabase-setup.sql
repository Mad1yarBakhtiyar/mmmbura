-- Выполните этот SQL в Supabase -> SQL Editor -> New Query -> Run

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  wins integer not null default 0,
  games_played integer not null default 0,
  total_points integer not null default 0,
  bura_count integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Все могут читать таблицу лидеров
create policy "Public leaderboard read"
  on public.profiles for select
  using (true);

-- Пользователь может создавать и обновлять только свой профиль
create policy "Users insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Индексы для быстрого топа по победам и очкам
create index if not exists idx_profiles_wins on public.profiles (wins desc, total_points desc);
create index if not exists idx_profiles_points on public.profiles (total_points desc, wins desc);
