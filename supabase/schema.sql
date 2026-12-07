-- =====================================================================
-- OutdoorMarketplace database
--
-- How to use: Supabase dashboard -> SQL Editor -> New query -> paste this
-- whole file -> Run. It is safe to run again after changes.
--
-- Security model (row-level security on every table):
--   * Anyone can read listings, threads, replies and public profile names.
--   * You must be signed in to post, and you can only change or delete
--     your own rows.
--   * Conversations and messages are visible only to their two people.
--     They are started and marked read through functions, never written
--     to directly.
--   * Listing photos are public. Message photos are private: only the two
--     people in the conversation can open them.
--   * Reports can be filed by anyone signed in; only the project owner
--     reads them (Table editor -> reports).
-- =====================================================================

-- ---------- Helpers ----------------------------------------------------

-- Photo paths must look like "<folder>/<folder>/<file>.jpg": no tricks,
-- nothing that could break out of an HTML attribute.
create or replace function public.valid_photo_paths(paths text[])
returns boolean language sql immutable as $$
  select coalesce(bool_and(p ~ '^[A-Za-z0-9-]+(/[A-Za-z0-9-]+)?/[A-Za-z0-9-]+\.(jpg|jpeg|png|webp)$'), true)
  from unnest(paths) as p
$$;

-- ---------- Tables -----------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 40),
  province    text not null default 'Other' check (char_length(province) <= 40),
  created_at  timestamptz not null default now()
);

create table if not exists public.listings (
  id            bigint generated always as identity primary key,
  seller        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind          text not null check (kind in ('sell', 'wanted', 'exchange')),
  title         text not null check (char_length(btrim(title)) between 3 and 80),
  brand         text not null check (char_length(btrim(brand)) between 1 and 40),
  cat           text not null check (cat in ('shelter','packs','footwear','clothing','climbing','cooking','sleep','lights','other')),
  cond          text not null check (cond in ('New','Like new','Good','Used','Needs repair')),
  price         integer check (price is null or price between 0 and 10000000),
  exchange_for  text check (exchange_for is null or char_length(exchange_for) <= 80),
  province      text not null check (char_length(province) <= 40),
  body          text not null check (char_length(btrim(body)) between 1 and 1500),
  photos        text[] not null default '{}' check (cardinality(photos) <= 4 and public.valid_photo_paths(photos)),
  sold          boolean not null default false,
  created_at    timestamptz not null default now(),
  check (kind = 'exchange' or coalesce(price, 0) > 0),
  check (kind <> 'exchange' or char_length(btrim(coalesce(exchange_for, ''))) > 0)
);
create index if not exists listings_created_idx on public.listings (created_at desc);
create index if not exists listings_seller_idx  on public.listings (seller);

create table if not exists public.threads (
  id             bigint generated always as identity primary key,
  author         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  topic          text not null check (topic in ('brands', 'gear', 'trips', 'trade')),
  brand          text not null default '' check (char_length(brand) <= 40),
  title          text not null check (char_length(btrim(title)) between 3 and 120),
  body           text not null check (char_length(btrim(body)) between 1 and 3000),
  created_at     timestamptz not null default now()
);
create index if not exists threads_created_idx on public.threads (created_at desc);

create table if not exists public.replies (
  id          bigint generated always as identity primary key,
  thread_id   bigint not null references public.threads (id) on delete cascade,
  author      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index if not exists replies_thread_idx on public.replies (thread_id, created_at);

create table if not exists public.conversations (
  id               bigint generated always as identity primary key,
  listing_id       bigint not null references public.listings (id) on delete cascade,
  buyer            uuid not null references public.profiles (id) on delete cascade,
  seller           uuid not null references public.profiles (id) on delete cascade,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz,
  last_sender      uuid,
  buyer_read_at    timestamptz,
  seller_read_at   timestamptz,
  unique (listing_id, buyer),
  check (buyer <> seller)
);
create index if not exists conversations_buyer_idx  on public.conversations (buyer);
create index if not exists conversations_seller_idx on public.conversations (seller);

create table if not exists public.messages (
  id               bigint generated always as identity primary key,
  conversation_id  bigint not null references public.conversations (id) on delete cascade,
  sender           uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body             text not null default '' check (char_length(body) <= 1000),
  photos           text[] not null default '{}' check (cardinality(photos) <= 4 and public.valid_photo_paths(photos)),
  created_at       timestamptz not null default now(),
  check (char_length(btrim(body)) > 0 or cardinality(photos) > 0)
);
create index if not exists messages_conv_idx on public.messages (conversation_id, created_at);

create table if not exists public.reports (
  id           bigint generated always as identity primary key,
  reporter     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type  text not null check (target_type in ('listing', 'thread', 'reply', 'conversation')),
  target_id    bigint not null,
  reason       text not null check (char_length(btrim(reason)) between 3 and 1000),
  created_at   timestamptz not null default now()
);

-- ---------- Functions --------------------------------------------------

-- Is the signed-in person one of the two people in this conversation?
-- security definer so policies can call it without recursing into RLS.
create or replace function public.is_participant(conv bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c
    where c.id = conv and (select auth.uid()) in (c.buyer, c.seller)
  )
$$;

-- Same check from a storage folder name ("<conversation id>"). Never throws
-- on a folder that isn't a number.
create or replace function public.is_participant_folder(folder text)
returns boolean language sql stable security definer set search_path = '' as $$
  select folder ~ '^[0-9]{1,18}$' and public.is_participant(folder::bigint)
$$;

-- Open (or reopen) the conversation between the signed-in buyer and the
-- listing's seller. Returns its id.
create or replace function public.start_conversation(p_listing bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_seller uuid;
  v_me     uuid := (select auth.uid());
  v_id     bigint;
begin
  if v_me is null then raise exception 'Sign in to send messages'; end if;
  select seller into v_seller from public.listings where id = p_listing;
  if v_seller is null then raise exception 'That entry no longer exists'; end if;
  if v_seller = v_me then raise exception 'This is your own entry'; end if;
  insert into public.conversations (listing_id, buyer, seller)
  values (p_listing, v_me, v_seller)
  on conflict (listing_id, buyer) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.conversations where listing_id = p_listing and buyer = v_me;
  end if;
  return v_id;
end $$;

create or replace function public.mark_read(p_conv bigint)
returns void language sql security definer set search_path = '' as $$
  update public.conversations set buyer_read_at = now()
    where id = p_conv and buyer = (select auth.uid());
  update public.conversations set seller_read_at = now()
    where id = p_conv and seller = (select auth.uid());
$$;

-- Keep conversation summary fields up to date, and make sure a message's
-- photos live in that conversation's folder, under the sender's name.
create or replace function public.on_message_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare p text;
begin
  foreach p in array new.photos loop
    if split_part(p, '/', 1) <> new.conversation_id::text or split_part(p, '/', 2) <> new.sender::text then
      raise exception 'Photo is not in this conversation''s folder';
    end if;
  end loop;
  update public.conversations
     set last_message_at = new.created_at,
         last_sender = new.sender,
         buyer_read_at  = case when buyer  = new.sender then new.created_at else buyer_read_at  end,
         seller_read_at = case when seller = new.sender then new.created_at else seller_read_at end
   where id = new.conversation_id;
  return new;
end $$;
drop trigger if exists messages_after_insert on public.messages;
create trigger messages_after_insert after insert on public.messages
  for each row execute function public.on_message_insert();

-- Listing photos must be in the seller's own folder.
create or replace function public.check_listing_photos()
returns trigger language plpgsql as $$
declare p text;
begin
  foreach p in array new.photos loop
    if split_part(p, '/', 1) <> new.seller::text then
      raise exception 'Photo is not in your folder';
    end if;
  end loop;
  return new;
end $$;
-- Triggers run in name order: "20_" runs after the owner lock ("10_") below.
drop trigger if exists listings_check_photos on public.listings;
drop trigger if exists listings_20_check_photos on public.listings;
create trigger listings_20_check_photos before insert or update of photos, seller on public.listings
  for each row execute function public.check_listing_photos();

-- Fixed fields: nobody can move a post to someone else or back-date it.
create or replace function public.keep_owner_fields()
returns trigger language plpgsql as $$
begin
  if tg_table_name = 'listings' then new.seller := old.seller; end if;
  if tg_table_name in ('threads', 'replies') then new.author := old.author; end if;
  if tg_table_name = 'replies' then new.thread_id := old.thread_id; end if;
  if tg_table_name = 'profiles' then new.id := old.id; end if;
  new.created_at := old.created_at;
  return new;
end $$;
drop trigger if exists listings_keep_owner on public.listings;
drop trigger if exists listings_10_keep_owner on public.listings;
create trigger listings_10_keep_owner before update on public.listings for each row execute function public.keep_owner_fields();
drop trigger if exists threads_keep_owner on public.threads;
drop trigger if exists threads_10_keep_owner on public.threads;
create trigger threads_10_keep_owner before update on public.threads for each row execute function public.keep_owner_fields();
drop trigger if exists replies_keep_owner on public.replies;
drop trigger if exists replies_10_keep_owner on public.replies;
create trigger replies_10_keep_owner before update on public.replies for each row execute function public.keep_owner_fields();
drop trigger if exists profiles_keep_owner on public.profiles;
drop trigger if exists profiles_10_keep_owner on public.profiles;
create trigger profiles_10_keep_owner before update on public.profiles for each row execute function public.keep_owner_fields();

-- ---------- Row-level security ----------------------------------------

alter table public.profiles      enable row level security;
alter table public.listings      enable row level security;
alter table public.threads       enable row level security;
alter table public.replies       enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;
alter table public.reports       enable row level security;

-- profiles
drop policy if exists "profiles are public"      on public.profiles;
drop policy if exists "create own profile"       on public.profiles;
drop policy if exists "edit own profile"         on public.profiles;
create policy "profiles are public" on public.profiles for select using (true);
create policy "create own profile"  on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "edit own profile"    on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- listings, threads, replies: public read, own write
drop policy if exists "listings are public" on public.listings;
drop policy if exists "post own listing"    on public.listings;
drop policy if exists "edit own listing"    on public.listings;
drop policy if exists "delete own listing"  on public.listings;
create policy "listings are public" on public.listings for select using (true);
create policy "post own listing"    on public.listings for insert to authenticated with check (seller = (select auth.uid()));
create policy "edit own listing"    on public.listings for update to authenticated using (seller = (select auth.uid())) with check (seller = (select auth.uid()));
create policy "delete own listing"  on public.listings for delete to authenticated using (seller = (select auth.uid()));

drop policy if exists "threads are public" on public.threads;
drop policy if exists "post own thread"    on public.threads;
drop policy if exists "edit own thread"    on public.threads;
drop policy if exists "delete own thread"  on public.threads;
create policy "threads are public" on public.threads for select using (true);
create policy "post own thread"    on public.threads for insert to authenticated with check (author = (select auth.uid()));
create policy "edit own thread"    on public.threads for update to authenticated using (author = (select auth.uid())) with check (author = (select auth.uid()));
create policy "delete own thread"  on public.threads for delete to authenticated using (author = (select auth.uid()));

drop policy if exists "replies are public" on public.replies;
drop policy if exists "post own reply"     on public.replies;
drop policy if exists "edit own reply"     on public.replies;
drop policy if exists "delete own reply"   on public.replies;
create policy "replies are public" on public.replies for select using (true);
create policy "post own reply"     on public.replies for insert to authenticated with check (author = (select auth.uid()));
create policy "edit own reply"     on public.replies for update to authenticated using (author = (select auth.uid())) with check (author = (select auth.uid()));
create policy "delete own reply"   on public.replies for delete to authenticated using (author = (select auth.uid()));

-- conversations: only the two people can see them; no direct writes
drop policy if exists "see own conversations" on public.conversations;
create policy "see own conversations" on public.conversations for select to authenticated
  using ((select auth.uid()) in (buyer, seller));

-- messages: only the two people can read; only they can write, as themselves
drop policy if exists "read own messages" on public.messages;
drop policy if exists "send as yourself"  on public.messages;
create policy "read own messages" on public.messages for select to authenticated
  using (public.is_participant(conversation_id));
create policy "send as yourself"  on public.messages for insert to authenticated
  with check (sender = (select auth.uid()) and public.is_participant(conversation_id));

-- reports: write only
drop policy if exists "file a report" on public.reports;
create policy "file a report" on public.reports for insert to authenticated with check (reporter = (select auth.uid()));

-- ---------- Privileges -------------------------------------------------

revoke all on public.profiles, public.listings, public.threads, public.replies,
              public.conversations, public.messages, public.reports from anon, authenticated;
grant select on public.profiles, public.listings, public.threads, public.replies to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.listings, public.threads, public.replies to authenticated;
grant select on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;
grant insert on public.reports to authenticated;

revoke execute on function public.start_conversation(bigint), public.mark_read(bigint),
                           public.is_participant(bigint), public.is_participant_folder(text) from public, anon;
grant execute on function public.start_conversation(bigint), public.mark_read(bigint),
                          public.is_participant(bigint), public.is_participant_folder(text) to authenticated;

-- ---------- Live updates for Messages ---------------------------------

do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

-- ---------- Photo storage ----------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('listing-photos', 'listing-photos', true,  2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('message-photos', 'message-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Listing photos: "<your user id>/<file>". Anyone can view (public bucket).
drop policy if exists "upload own listing photos" on storage.objects;
drop policy if exists "delete own listing photos" on storage.objects;
create policy "upload own listing photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own listing photos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Message photos: "<conversation id>/<your user id>/<file>". Private.
drop policy if exists "upload message photos"  on storage.objects;
drop policy if exists "view message photos"    on storage.objects;
create policy "upload message photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'message-photos'
              and public.is_participant_folder((storage.foldername(name))[1])
              and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "view message photos" on storage.objects for select to authenticated
  using (bucket_id = 'message-photos' and public.is_participant_folder((storage.foldername(name))[1]));
