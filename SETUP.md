# Going live

The site runs in **demo mode** until `config.js` has your Supabase settings. Then it's **live**:

- real accounts (sign in with an email link or code)
- listings, threads and replies everyone can see
- private messages with photos, which update without reloading
- reports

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

## Running the site

- **Reports:** see them in Supabase under **Table Editor → reports**. To remove a listing, thread or reply, delete its row in the Table Editor. Its conversations and messages are deleted with it.
- **Banning someone:** go to **Authentication → Users**, find them and **Delete user**. Their profile, posts and messages go too.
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

[`tests/security.test.mjs`](tests/security.test.mjs) signs in three test users and a logged-out visitor. Each one tries what they shouldn't be able to do: read other people's messages, edit other people's posts, post as someone else, open private photos, and so on. Run it after any change to the schema:

```sh
npm install @supabase/supabase-js
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... node tests/security.test.mjs
```

Only run it against a local or test project: it creates users and posts.
