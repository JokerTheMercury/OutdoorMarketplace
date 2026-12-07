# Going live

The site runs in **demo mode** until `config.js` has your Supabase settings. Then it's **live**:

- real accounts (sign in with an email link or code)
- listings, threads and replies everyone can see
- private messages with photos, which update without reloading
- reports, and a **Manage** page for you to handle them

It takes about 20 minutes. You need a free [Supabase](https://supabase.com) account and this GitHub repo.

## 1. Create the Supabase project

1. On supabase.com, choose **New project**. Name it `outdoormarketplace`.
2. For the region, pick **Southeast Asia (Singapore)**, the closest one to Thailand.
3. Set a database password and keep it somewhere safe. The site doesn't need it.
4. Wait for the project to finish setting up.

## 2. Create the database

1. Open **SQL Editor** and choose **New query**.
2. Paste in the whole of [`supabase/schema.sql`](supabase/schema.sql) and press **Run**. You should see "Success. No rows returned".

The file creates:
- the tables
- the security rules, so people can only change their own posts and only read their own messages
- photo storage
- live updates for Messages

It's safe to run again after future updates.

## 3. Set up sign-in

Go to **Authentication** and change these settings:

1. **URL Configuration:**
   - **Site URL:** `https://jokerthemercury.github.io/OutdoorMarketplace/`
   - **Redirect URLs:** add `https://jokerthemercury.github.io/OutdoorMarketplace/`
2. **Email Templates → Magic Link:**
   - Subject: `Your OutdoorMarketplace sign-in link`
   - Message body: replace it with the contents of [`supabase/email-magic-link.html`](supabase/email-magic-link.html).

   The new template adds a 6-digit code next to the link. People who open the email in a different app or on another phone can type the code instead.
3. **Sign In / Providers → Email:** check that it's enabled. Leave "Confirm email" on.

### Email sending (needed before real users join)

Supabase's built-in email only sends to members of your Supabase team, and only a few emails an hour. That's fine for testing with your own address. Strangers can't sign in until you connect your own email service:

1. Pick an email service. **[Resend](https://resend.com)** is one option. It has a free tier and needs a domain you own, like `outdoormarketplace.co.th`. Any SMTP service works.
2. In Supabase, go to **Authentication → Emails → SMTP Settings**, turn on **custom SMTP** and enter that service's details.
3. In **Authentication → Rate Limits**, raise "emails per hour" to something like 30.

## 4. Connect the site

1. In Supabase, open **Project Settings → API** (or **Data API / API Keys**).
2. Copy the **Project URL** and the **anon / publishable** key.
3. Paste them into [`config.js`](config.js):

   ```js
   window.OM_CONFIG = {
     supabaseUrl: "https://xxxxxxxx.supabase.co",
     supabaseAnonKey: "eyJ... or sb_publishable_..."
   };
   ```

The anon/publishable key is meant to be public. It can only do what the security rules allow. **Never** put the `service_role` / secret key in the site.

## 5. Turn on GitHub Pages

1. In the repo on GitHub, go to **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**. Pick branch `main` and folder `/ (root)`, then **Save**.
3. After a minute the site is at **https://jokerthemercury.github.io/OutdoorMarketplace/**.

## 6. Check it works

Open the site:
1. Press **Sign in**, enter your email (one that's on your Supabase team, until custom SMTP is set up), then open the link or type the code.
2. Choose a name.
3. Post an entry with a photo.

From a second browser or phone, sign in as someone else, open the entry and send a message. The first browser should show it straight away.

## 7. Make yourself a manager

Managers get a **Manage** link in the top bar. Nobody is a manager at first, and the site can't make the first one, so you do it once by hand:

1. Sign in on the site with your own email and choose a name.
2. In Supabase, open **SQL Editor → New query**, paste this with your email, and **Run**:

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

3. Reload the site. **Manage** appears next to Messages.

Add more managers from **Manage → Managers**, by email. They must have signed in once first.

Optional: put an email address in `contactEmail` in `config.js`. Suspended people see it and can write to you if they think it was a mistake.

## Running the site

The **Manage** page (`#/manage`) is where you run things day to day:

- **Overview:** open reports, people, entries, board posts and messages, with this week's numbers.
- **Reports:** several reports about the same thing are grouped together. For each one you can:
  - remove the entry, thread or reply
  - suspend the person
  - mark it handled, or dismiss it

  Reports about a conversation let you read that conversation, and only that one. Managers can never read a conversation nobody reported.
- **People:** everyone who signed up, with their email, when they joined and were last seen, and how much they've posted. You can suspend or restore anyone from here.
  - A suspended person can still sign in and read. They can't post, reply, message or report, and they see your reason.
  - You can also remove everything they posted.
- **Log:** every removal, suspension and report decision, and which manager did it.
- **Managers:** add or remove managers. The site always keeps at least one.

Managers also get a **Remove as manager** button on every entry, and **Remove** on every thread and reply.

Other jobs, in the Supabase dashboard:

- **Deleting an account completely** (for example, when someone asks you to): go to **Authentication → Users**, find them and **Delete user**. Their profile, posts and messages are deleted too.
- **Free tier limits:**
  - 500 MB database and 1 GB file storage. Photos are shrunk to about 100–200 KB each.
  - A free project **pauses after a week with no visitors**. Open the dashboard to wake it, or move to the Pro plan once people rely on it.
- **Backups:** the free tier has none you can restore yourself. Export important tables from the Table Editor now and then.

## Developing locally

You need [Docker](https://www.docker.com/) and Node:

```sh
npx supabase init            # once
npx supabase start           # local database, auth, storage and email inbox
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/schema.sql
python3 -m http.server 8766  # then open http://127.0.0.1:8766
```

Point `config.js` at `http://127.0.0.1:54321` with the local anon key that `npx supabase status` prints, but don't commit that. Sign-in emails arrive in the local inbox at http://127.0.0.1:54324.

### Security test

[`tests/security.test.mjs`](tests/security.test.mjs) signs in four test users and a logged-out visitor. Each one tries what they shouldn't be able to do:
- read other people's messages, or open their private photos
- edit other people's posts, or post as someone else
- use the manager tools without being a manager
- read a conversation that wasn't reported, even as a manager
- post while suspended Run it after any change to the schema:

```sh
npm install @supabase/supabase-js
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... node tests/security.test.mjs
```

Only run it against a local or test project: it creates users and posts.
