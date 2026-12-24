-- 20261215180000_tutor_broadcast.sql
-- Tutor broadcast rooms: a shared study space where learners and the AI tutor
-- discuss a topic together, plus private one-to-one rooms.
--
-- Additive only. Safe to re-run. Never drop existing data.

create table if not exists public.tutor_rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  topic text not null default 'General' check (char_length(topic) <= 120),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  document_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create index if not exists idx_tutor_rooms_last_message
  on public.tutor_rooms(last_message_at desc);
create index if not exists idx_tutor_rooms_visibility
  on public.tutor_rooms(visibility);

alter table public.tutor_rooms enable row level security;

drop policy if exists "read_public_or_own_tutor_rooms" on public.tutor_rooms;
create policy "read_public_or_own_tutor_rooms" on public.tutor_rooms
  for select to authenticated
  using (visibility = 'public' or owner_id = auth.uid());

drop policy if exists "insert_own_tutor_rooms" on public.tutor_rooms;
create policy "insert_own_tutor_rooms" on public.tutor_rooms
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "update_own_tutor_rooms" on public.tutor_rooms;
create policy "update_own_tutor_rooms" on public.tutor_rooms
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "delete_own_tutor_rooms" on public.tutor_rooms;
create policy "delete_own_tutor_rooms" on public.tutor_rooms
  for delete to authenticated
  using (owner_id = auth.uid());

create table if not exists public.tutor_room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.tutor_rooms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  author_kind text not null check (author_kind in ('user', 'ai', 'system')),
  author_name text not null default 'Learner' check (char_length(author_name) between 1 and 60),
  content text not null check (char_length(content) between 1 and 8000),
  created_at timestamptz not null default now()
);

create index if not exists idx_tutor_messages_room_created
  on public.tutor_room_messages(room_id, created_at);

alter table public.tutor_room_messages enable row level security;

drop policy if exists "read_messages_in_visible_rooms" on public.tutor_room_messages;
create policy "read_messages_in_visible_rooms" on public.tutor_room_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.tutor_rooms r
      where r.id = room_id and (r.visibility = 'public' or r.owner_id = auth.uid())
    )
  );

drop policy if exists "insert_own_room_messages" on public.tutor_room_messages;
create policy "insert_own_room_messages" on public.tutor_room_messages
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.tutor_rooms r
      where r.id = room_id and (r.visibility = 'public' or r.owner_id = auth.uid())
    )
  );

drop policy if exists "delete_own_room_messages" on public.tutor_room_messages;
create policy "delete_own_room_messages" on public.tutor_room_messages
  for delete to authenticated
  using (user_id = auth.uid() and author_kind = 'user');

-- Keep the room list ordered by the latest activity.
create or replace function public.touch_tutor_room()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.tutor_rooms set last_message_at = now() where id = new.room_id;
  return new;
end;
$$;

drop trigger if exists tutor_room_message_touch on public.tutor_room_messages;
create trigger tutor_room_message_touch
  after insert on public.tutor_room_messages
  for each row execute function public.touch_tutor_room();

-- Stream new messages to open clients when Realtime is available.
do $$
begin
  alter publication supabase_realtime add table public.tutor_room_messages;
exception
  when others then null;
end $$;

grant select, insert, update, delete on public.tutor_rooms to authenticated;
grant select, insert, delete on public.tutor_room_messages to authenticated;
