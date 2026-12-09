-- Private, per-song playing notes. Never included in public profile/song RPCs.
create table if not exists public.song_chord_sheets (
  item_id uuid primary key references public.items(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content text not null default '' check (char_length(content) <= 12000),
  updated_at timestamptz not null default now()
);
alter table public.song_chord_sheets enable row level security;
revoke all on public.song_chord_sheets from anon;
grant select, insert, update, delete on public.song_chord_sheets to authenticated;
create policy "chord_sheets_select_own" on public.song_chord_sheets for select to authenticated
  using (user_id = auth.uid());
create policy "chord_sheets_insert_own" on public.song_chord_sheets for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.items i where i.id = item_id and i.user_id = auth.uid()));
create policy "chord_sheets_update_own" on public.song_chord_sheets for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.items i where i.id = item_id and i.user_id = auth.uid()));
create policy "chord_sheets_delete_own" on public.song_chord_sheets for delete to authenticated
  using (user_id = auth.uid());
