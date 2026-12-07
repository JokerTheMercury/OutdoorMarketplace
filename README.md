# OutdoorMarketplace

A web board and gear register for outdoor people in Thailand. Talk about brands, gear and trips, and sell, buy or swap gear with other enthusiasts. Buyers and sellers talk through private messages on the site, so nobody has to post a phone number or LINE ID.

The site runs in one of two modes:

- **Live:** when [`config.js`](config.js) has Supabase settings, people sign in and everyone shares the same listings, threads and messages. To set it up, follow **[SETUP.md](SETUP.md)** (about 20 minutes).
- **Demo:** when `config.js` is empty, the site uses sample people and listings. Anything you post is saved only in your own browser, and "Reset demo" starts over.

## What's in it

- **Market** (`#/market`): the gear register. Entries are For sale, Wanted or Exchange, each with a stamp. You can filter by kind, category and condition, search, and sort.
- **Entry page** (`#/item/:id`):
  - condition, location and details, plus the board threads about the same brand
  - a button to message the poster
  - for the owner: mark as sold, found or swapped, or delete; for everyone else: report
- **Post an entry** (`#/post`): sell, wanted or exchange, with up to 4 photos. Photos are shrunk in the browser before upload.
- **Board** (`#/board`): threads by topic (Brands, Gear talk, Trips & places, Trade tips) and by brand, with replies.
- **Messages** (`#/messages`): private conversations about a listing. Only the two people in a conversation can read it or see its photos.
  - New messages arrive without reloading.
  - You can send up to 4 photos per message, and tapping one opens it full size.
  - A notice, and a check before sending, warn against sharing passwords, OTP codes or card details.
- **Sign in** (`#/signin`): there are no passwords. People get an email with a link and a 6-digit code, then choose the name others see.
- **Account** (`#/account`): your name, province and entries, and sign out.
- **Manage** (`#/manage`), for managers only:
  - an overview of the site
  - reports, grouped by what they're about, with buttons to remove the post, suspend the person, or close the report
  - everyone who signed up, with suspend and restore
  - a log of every manager action
  - adding and removing managers

  In the demo you're a manager, and there are sample reports to try it on.
- **Trading safely** (`#/safety`): trade tips.
- **Light and dark themes:** the site follows your device setting. The moon/sun button switches between them, and your choice is remembered.

## Run it

It's static HTML, CSS and JavaScript with no build step.

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Files

| File | What it is |
|---|---|
| `index.html` | Shell: cover bar, icon sprite, report dialog |
| `config.js` | Supabase settings (empty = demo mode) |
| `app.js` | Hash router, views, and the data layer (demo store or Supabase) |
| `app.css` | The trail-register look: ledger paper, margin line, rubber stamps |
| `theme.js` | Light/dark switch, loaded first and independent of the app |
| `data.js` | Demo sample data, plus the category, condition and province lists |
| `vendor/supabase.js` | Supabase's browser library (v2), kept in the repo so the site doesn't depend on a CDN |
| `supabase/schema.sql` | Database: tables, security rules, photo storage, live updates |
| `supabase/email-magic-link.html` | Sign-in email with both a link and a code |
| `tests/security.test.mjs` | Tries to break the security rules with three users and a visitor |
| `fonts/` | Sarabun (Latin and Thai), self-hosted |
| `PRODUCT.md`, `DESIGN.md`, `SETUP.md` | Product, design and setup notes |

## Security in short

- Every table has row-level security. You can only change or delete your own posts.
- Managers are listed in a table the site can't write to. Every manager tool checks for a manager in the database, and every action is logged.
- Managers can read a conversation only after someone in it reports it.
- Conversations and messages are visible only to their two people.
- Message photos are in a private bucket, served through links that expire after an hour.
- Photo file names and owners are checked in the database. Everything shown on the page is escaped.
- The key in `config.js` is the public anon key. The secret key is never used by the site.

## Not built yet

- Editing a listing after posting. For now, delete it and post again.
- Blocking another user.
- Paging: the newest 500 listings and threads load at once, which is fine for a young community.
