# OutdoorMarketplace

A web board and gear register for outdoor people in Thailand. Talk about brands, gear and trips, and sell, buy or swap gear with other enthusiasts. Buyers and sellers talk through messages on the site, so nobody has to post a phone number or LINE ID.

> **Demo mode.** Every person, listing, thread and message is sample content. What you post is saved only in your own browser (localStorage), so other visitors can't see it. Use "Reset demo" to start over.

## What's in it

- **Market** (`#/market`): the gear register. Entries are For sale, Wanted or Exchange, each with a stamp. You can filter by kind, category and condition, search, and sort.
- **Entry page** (`#/item/:id`): condition, location and details, a button to message the poster, and the board threads about the same brand.
- **Post an entry** (`#/post`): sell, wanted or exchange. Up to 4 photos are resized in the browser.
- **Board** (`#/board`): threads by topic (Brands, Gear talk, Trips & places, Trade tips) and by brand, with replies.
- **Messages** (`#/messages`): private conversations tied to a listing. You can send up to 4 photos per message (resized in the browser), and tapping one opens it full size. A notice and a check before sending warn against sharing passwords, OTP codes or card details. In the demo, the other person sends an automatic reply that's labelled as one.
- **Trading safely** (`#/safety`): trade tips.
- **Light and dark themes**: the site follows your device setting. The moon/sun button in the header switches between them, and your choice is remembered.

## Run it

It's static HTML, CSS and JavaScript with no build step.

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

You can also open `index.html` directly in a browser.

## Files

| File | What it is |
|---|---|
| `index.html` | Shell: cover bar, icon sprite, demo note |
| `app.css` | The trail-register look: ledger paper, margin line, rubber stamps |
| `app.js` | Hash router, views and the `db` data layer |
| `theme.js` | Light/dark switch, loaded first and independent of the app |
| `data.js` | Demo seed data (all samples) |
| `fonts/` | Sarabun (Latin and Thai), self-hosted |
| `PRODUCT.md`, `DESIGN.md` | Product and design context |

## Going live later

The `db` object in `app.js` is the only code that touches storage. To make the site shared, swap its methods for a real backend (for example Supabase: tables for users, listings, threads, replies, conversations and messages, plus auth and row-level security so a conversation is visible only to its two people). The views don't need to change. Before real launch you'd also need accounts, reporting and moderation, and image storage.
