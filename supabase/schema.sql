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
--   * Reports can be filed by anyone signed in. Only managers read them,
--     on the site's Manage page (#/manage).
--   * Managers (the "admins" table) can remove any listing or post,
--     suspend accounts, and read a conversation only after someone in it
--     reported it. Everything they do is written to mod_log.
--   * Suspended accounts can still sign in and read, but can't post,
--     reply, message or report.
--
-- First manager: sign in on the site once, then run (with your email):
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'you@example.com';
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
-- Handling, for the Manage page
alter table public.reports add column if not exists status text not null default 'open'
  check (status in ('open', 'done', 'dismissed'));
alter table public.reports add column if not exists handled_by uuid references auth.users (id) on delete set null;
alter table public.reports add column if not exists handled_at timestamptz;
alter table public.reports add column if not exists note text check (note is null or char_length(note) <= 500);
create index if not exists reports_status_idx on public.reports (status, created_at desc);
create index if not exists reports_target_idx on public.reports (target_type, target_id);

-- ---------- Moderation tables ------------------------------------------
-- None of these can be read or written from the site directly; the
-- manager functions below are the only way in.

create table if not exists public.admins (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  added_by  uuid references auth.users (id) on delete set null,
  added_at  timestamptz not null default now()
);

create table if not exists public.bans (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  reason     text not null check (char_length(btrim(reason)) between 3 and 500),
  banned_by  uuid references auth.users (id) on delete set null,
  banned_at  timestamptz not null default now()
);

create table if not exists public.mod_log (
  id           bigint generated always as identity primary key,
  admin        uuid references auth.users (id) on delete set null,
  action       text not null,
  target_type  text,
  target_id    text,
  detail       text,
  at           timestamptz not null default now()
);
create index if not exists mod_log_at_idx on public.mod_log (at desc);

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

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;

create or replace function public.is_banned()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bans where user_id = (select auth.uid()))
$$;

-- A manager may read a conversation only once someone reported it.
create or replace function public.can_moderate(conv bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() and exists (
    select 1 from public.reports r where r.target_type = 'conversation' and r.target_id = conv
  )
$$;
create or replace function public.can_moderate_folder(folder text)
returns boolean language sql stable security definer set search_path = '' as $$
  select folder ~ '^[0-9]{1,18}$' and public.can_moderate(folder::bigint)
$$;

-- What the site needs to know about the signed-in person.
create or replace function public.whoami()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'admin',  public.is_admin(),
    'banned', b.user_id is not null,
    'reason', b.reason)
  from (select 1) one
  left join public.bans b on b.user_id = (select auth.uid())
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
  if public.is_banned() then raise exception 'Your account is suspended'; end if;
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
create policy "post own listing"    on public.listings for insert to authenticated with check (seller = (select auth.uid()) and not public.is_banned());
create policy "edit own listing"    on public.listings for update to authenticated using (seller = (select auth.uid())) with check (seller = (select auth.uid()));
create policy "delete own listing"  on public.listings for delete to authenticated using (seller = (select auth.uid()));

drop policy if exists "threads are public" on public.threads;
drop policy if exists "post own thread"    on public.threads;
drop policy if exists "edit own thread"    on public.threads;
drop policy if exists "delete own thread"  on public.threads;
create policy "threads are public" on public.threads for select using (true);
create policy "post own thread"    on public.threads for insert to authenticated with check (author = (select auth.uid()) and not public.is_banned());
create policy "edit own thread"    on public.threads for update to authenticated using (author = (select auth.uid())) with check (author = (select auth.uid()));
create policy "delete own thread"  on public.threads for delete to authenticated using (author = (select auth.uid()));

drop policy if exists "replies are public" on public.replies;
drop policy if exists "post own reply"     on public.replies;
drop policy if exists "edit own reply"     on public.replies;
drop policy if exists "delete own reply"   on public.replies;
create policy "replies are public" on public.replies for select using (true);
create policy "post own reply"     on public.replies for insert to authenticated with check (author = (select auth.uid()) and not public.is_banned());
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
  using (public.is_participant(conversation_id) or public.can_moderate(conversation_id));
create policy "send as yourself"  on public.messages for insert to authenticated
  with check (sender = (select auth.uid()) and public.is_participant(conversation_id) and not public.is_banned());

-- reports: anyone signed in can file one; only managers read them
drop policy if exists "file a report" on public.reports;
drop policy if exists "managers read reports" on public.reports;
create policy "file a report" on public.reports for insert to authenticated with check (reporter = (select auth.uid()) and not public.is_banned());
create policy "managers read reports" on public.reports for select to authenticated using (public.is_admin());

-- managers can read a conversation that was reported
drop policy if exists "managers see reported conversations" on public.conversations;
create policy "managers see reported conversations" on public.conversations for select to authenticated
  using (public.can_moderate(id));

-- moderation tables: no direct access at all (functions only)
alter table public.admins  enable row level security;
alter table public.bans    enable row level security;
alter table public.mod_log enable row level security;

-- ---------- Privileges -------------------------------------------------

revoke all on public.profiles, public.listings, public.threads, public.replies,
              public.conversations, public.messages, public.reports,
              public.admins, public.bans, public.mod_log from anon, authenticated;
grant select on public.profiles, public.listings, public.threads, public.replies to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.listings, public.threads, public.replies to authenticated;
grant select on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;
-- Only these columns: nobody can file a report that's already "handled".
grant insert (target_type, target_id, reason) on public.reports to authenticated;
grant select on public.reports to authenticated;

revoke execute on function public.start_conversation(bigint), public.mark_read(bigint),
                           public.is_participant(bigint), public.is_participant_folder(text),
                           public.is_admin(), public.is_banned(), public.can_moderate(bigint),
                           public.can_moderate_folder(text), public.whoami() from public, anon;
grant execute on function public.start_conversation(bigint), public.mark_read(bigint),
                          public.is_participant(bigint), public.is_participant_folder(text),
                          public.is_admin(), public.is_banned(), public.can_moderate(bigint),
                          public.can_moderate_folder(text), public.whoami() to authenticated;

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
drop policy if exists "see own listing photo files" on storage.objects;
create policy "upload own listing photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own listing photos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Deleting a file needs read access to it as well (the photos are public by
-- URL anyway; this only lets you, or a manager, list and remove them).
create policy "see own listing photo files" on storage.objects for select to authenticated
  using (bucket_id = 'listing-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin()));

-- Message photos: "<conversation id>/<your user id>/<file>". Private.
drop policy if exists "upload message photos"  on storage.objects;
drop policy if exists "view message photos"    on storage.objects;
create policy "upload message photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'message-photos'
              and public.is_participant_folder((storage.foldername(name))[1])
              and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "view message photos" on storage.objects for select to authenticated
  using (bucket_id = 'message-photos' and public.is_participant_folder((storage.foldername(name))[1]));

-- Managers: remove photos of listings they took down, and see the photos
-- in a conversation that was reported.
drop policy if exists "managers delete listing photos" on storage.objects;
drop policy if exists "managers view reported message photos" on storage.objects;
create policy "managers delete listing photos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and public.is_admin());
create policy "managers view reported message photos" on storage.objects for select to authenticated
  using (bucket_id = 'message-photos' and public.can_moderate_folder((storage.foldername(name))[1]));

-- ---------- Manager functions (the Manage page) -------------------------
-- Every one checks that the caller is a manager and writes to mod_log.

create or replace function public.require_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Managers only' using errcode = '42501'; end if;
end $$;

create or replace function public.mod_note(p_action text, p_type text, p_id text, p_detail text)
returns void language sql security definer set search_path = '' as $$
  insert into public.mod_log (admin, action, target_type, target_id, detail)
  values ((select auth.uid()), p_action, p_type, p_id, left(p_detail, 500))
$$;

-- Reports about things that no longer exist are closed automatically.
create or replace function public.close_orphan_reports()
returns void language sql security definer set search_path = '' as $$
  update public.reports r
     set status = 'done', handled_by = (select auth.uid()), handled_at = now(),
         note = coalesce(r.note, 'Removed')
   where r.status = 'open' and not case r.target_type
     when 'listing'      then exists (select 1 from public.listings      x where x.id = r.target_id)
     when 'thread'       then exists (select 1 from public.threads       x where x.id = r.target_id)
     when 'reply'        then exists (select 1 from public.replies       x where x.id = r.target_id)
     when 'conversation' then exists (select 1 from public.conversations x where x.id = r.target_id)
     else true end
$$;

create or replace function public.admin_overview()
returns json language plpgsql stable security definer set search_path = '' as $$
declare week timestamptz := now() - interval '7 days';
begin
  perform public.require_admin();
  return json_build_object(
    'people',        (select count(*) from public.profiles),
    'people_7d',     (select count(*) from public.profiles where created_at > week),
    'banned',        (select count(*) from public.bans),
    'listings',      (select count(*) from public.listings),
    'listings_open', (select count(*) from public.listings where not sold),
    'listings_7d',   (select count(*) from public.listings where created_at > week),
    'threads',       (select count(*) from public.threads),
    'replies',       (select count(*) from public.replies),
    'posts_7d',      (select count(*) from public.threads where created_at > week)
                   + (select count(*) from public.replies where created_at > week),
    'conversations', (select count(*) from public.conversations),
    'messages_7d',   (select count(*) from public.messages where created_at > week),
    'reports_open',  (select count(*) from public.reports where status = 'open'));
end $$;

-- People, newest first; search by name or email. Includes accounts that
-- signed in but never chose a name.
create or replace function public.admin_people(p_q text default '')
returns table (id uuid, email text, name text, province text, joined timestamptz, last_seen timestamptz,
               listings bigint, posts bigint, is_admin boolean, banned_at timestamptz, ban_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
  select u.id, u.email::text, p.name, p.province, u.created_at, u.last_sign_in_at,
         (select count(*) from public.listings l where l.seller = u.id),
         (select count(*) from public.threads t where t.author = u.id) + (select count(*) from public.replies r where r.author = u.id),
         exists (select 1 from public.admins a where a.user_id = u.id),
         b.banned_at, b.reason
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.bans b on b.user_id = u.id
  where coalesce(p_q, '') = ''
     or u.email ilike '%' || p_q || '%'
     or p.name ilike '%' || p_q || '%'
  order by u.created_at desc
  limit 300;
end $$;

-- Take down a listing, thread or reply. Closes its open reports. Returns
-- the listing's photo paths so the page can delete the files too.
create or replace function public.admin_remove(p_type text, p_id bigint, p_note text default null)
returns text[] language plpgsql security definer set search_path = '' as $$
declare v_photos text[] := '{}'; v_what text;
begin
  perform public.require_admin();
  if p_type = 'listing' then
    delete from public.listings where id = p_id returning photos, title into v_photos, v_what;
  elsif p_type = 'thread' then
    delete from public.threads where id = p_id returning title into v_what;
  elsif p_type = 'reply' then
    delete from public.replies where id = p_id returning left(body, 80) into v_what;
  else
    raise exception 'Only listings, threads and replies can be removed';
  end if;
  if v_what is null then raise exception 'It was already removed'; end if;
  update public.reports set status = 'done', handled_by = (select auth.uid()), handled_at = now(),
         note = coalesce(nullif(btrim(p_note), ''), 'Removed')
   where target_type = p_type and target_id = p_id and status = 'open';
  perform public.close_orphan_reports();
  perform public.mod_note('remove', p_type, p_id::text, v_what || coalesce(' — ' || nullif(btrim(p_note), ''), ''));
  return coalesce(v_photos, '{}');
end $$;

-- Mark reports handled, dismissed, or open again.
create or replace function public.admin_resolve(p_ids bigint[], p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  perform public.require_admin();
  if p_status not in ('open', 'done', 'dismissed') then raise exception 'Unknown status'; end if;
  update public.reports
     set status = p_status,
         handled_by = case when p_status = 'open' then null else (select auth.uid()) end,
         handled_at = case when p_status = 'open' then null else now() end,
         note = case when p_status = 'open' then null else nullif(btrim(p_note), '') end
   where id = any (p_ids);
  get diagnostics v_n = row_count;
  perform public.mod_note(case p_status when 'open' then 'reopen' when 'done' then 'resolve' else 'dismiss' end,
                          'report', array_to_string(p_ids, ','), coalesce(nullif(btrim(p_note), ''), v_n || ' report(s)'));
end $$;

-- Suspend or restore an account. Optionally remove everything they posted
-- in public (their messages stay, for the record). Returns photo paths of
-- removed listings.
create or replace function public.admin_ban(p_user uuid, p_ban boolean, p_reason text default null, p_remove_posts boolean default false)
returns text[] language plpgsql security definer set search_path = '' as $$
declare v_photos text[] := '{}'; v_name text;
begin
  perform public.require_admin();
  select coalesce(p.name, u.email) into v_name from auth.users u left join public.profiles p on p.id = u.id where u.id = p_user;
  if v_name is null then raise exception 'No such account'; end if;
  if p_ban then
    if p_user = (select auth.uid()) then raise exception 'You can''t suspend yourself'; end if;
    if exists (select 1 from public.admins where user_id = p_user) then raise exception 'Remove them as a manager first'; end if;
    if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason (they will see it)'; end if;
    insert into public.bans (user_id, reason, banned_by) values (p_user, btrim(p_reason), (select auth.uid()))
      on conflict (user_id) do update set reason = excluded.reason, banned_by = excluded.banned_by, banned_at = now();
    if p_remove_posts then
      select coalesce(array_agg(x), '{}') into v_photos
        from public.listings l, unnest(l.photos) x where l.seller = p_user;
      delete from public.listings where seller = p_user;
      delete from public.replies  where author = p_user;
      delete from public.threads  where author = p_user;
      perform public.close_orphan_reports();
    end if;
    perform public.mod_note('suspend', 'user', p_user::text, v_name || ': ' || btrim(p_reason) || case when p_remove_posts then ' (posts removed)' else '' end);
  else
    delete from public.bans where user_id = p_user;
    perform public.mod_note('restore', 'user', p_user::text, v_name);
  end if;
  return v_photos;
end $$;

create or replace function public.admin_log(p_limit int default 200)
returns table (at timestamptz, admin_name text, action text, target_type text, target_id text, detail text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
  select m.at, coalesce(p.name, u.email::text, 'Former manager'), m.action, m.target_type, m.target_id, m.detail
  from public.mod_log m
  left join auth.users u on u.id = m.admin
  left join public.profiles p on p.id = m.admin
  order by m.at desc limit least(greatest(p_limit, 1), 1000);
end $$;

create or replace function public.admin_managers()
returns table (user_id uuid, email text, name text, added_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
  select a.user_id, u.email::text, p.name, a.added_at
  from public.admins a join auth.users u on u.id = a.user_id left join public.profiles p on p.id = a.user_id
  order by a.added_at;
end $$;

-- Add a manager by email. They must have signed in at least once.
create or replace function public.admin_add_manager(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.require_admin();
  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_id is null then raise exception 'No account with that email. Ask them to sign in on the site once, then try again.'; end if;
  if exists (select 1 from public.bans where user_id = v_id) then raise exception 'That account is suspended'; end if;
  insert into public.admins (user_id, added_by) values (v_id, (select auth.uid())) on conflict do nothing;
  perform public.mod_note('add-manager', 'user', v_id::text, btrim(p_email));
end $$;

create or replace function public.admin_drop_manager(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  if (select count(*) from public.admins) <= 1 then raise exception 'The site needs at least one manager'; end if;
  delete from public.admins where user_id = p_user;
  perform public.mod_note('remove-manager', 'user', p_user::text, null);
end $$;

-- Internal helpers can't be called from the site at all; the admin_*
-- functions check for a manager themselves.
revoke execute on function public.require_admin(), public.mod_note(text, text, text, text),
                           public.close_orphan_reports() from public, anon, authenticated;
revoke execute on function public.admin_overview(), public.admin_people(text),
                           public.admin_remove(text, bigint, text), public.admin_resolve(bigint[], text, text),
                           public.admin_ban(uuid, boolean, text, boolean), public.admin_log(int),
                           public.admin_managers(), public.admin_add_manager(text),
                           public.admin_drop_manager(uuid) from public, anon;
grant execute on function public.admin_overview(), public.admin_people(text),
                          public.admin_remove(text, bigint, text), public.admin_resolve(bigint[], text, text),
                          public.admin_ban(uuid, boolean, text, boolean), public.admin_log(int),
                          public.admin_managers(), public.admin_add_manager(text),
                          public.admin_drop_manager(uuid) to authenticated;
