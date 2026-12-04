# Design

## World

A ranger-station visitor register. It's the logbook at a trailhead where people write the date, their name and where they're headed. Listings are entries in that ledger, and the trade kind is a rubber stamp pressed onto the line.

## Tokens

| Token | Value | Use |
|---|---|---|
| `--paper` | `#f4f6f5` | Page |
| `--rule` | `#c3d5e6` | Blue ledger rules |
| `--margin` | `#d2473c` | Red double margin line, entry numbers |
| `--ink` | `#1b2738` | Text (blue-black ink) |
| `--canvas` | `#3d4a2e` | Cover band and footer (canvas green) |
| `--v-sell` | `#6a3c9e` | FOR SALE stamp, primary buttons |
| `--v-wanted` | `#b3302a` | WANTED stamp |
| `--v-exchange` | `#1d5aa3` | EXCHANGE stamp |
| `--v-sold` | `#6f6a7a` | SOLD stamp |

All text pairs meet WCAG AA (4.5:1).

### Dark theme ("night register")

The same book read by headlamp. Tokens are swapped on `:root[data-theme="dark"]`, and every colour in `app.css` goes through a token, so components don't change. There's no pure black or white: the page is `#19202a` and ink is `#dde4ec` (about 13:1). Stamp inks are lifted (sell `#bfa2ec`, wanted `#f08a80`, exchange `#86b6f0`, sold `#a8a3b4`), and text on filled accents turns dark (`--on-accent`). All pairs pass AA.

The theme lives in `theme.js`, loaded in `<head>` on its own (plain ES5) so it runs before first paint and keeps working even if `app.js` fails. It picks the theme: the saved choice (`localStorage["om-theme"]`) wins, then `prefers-color-scheme`. The header button flips it.

## Type

Sarabun, a Thai government-document face, in 400, 600 and 800 weights, with Latin and Thai subsets self-hosted. Small-caps-style column labels are set in 600 weight with letter spacing.

## Components

- **Ledger row:** No. (red, left of the margin line), date, item icon in a ruled box, title and brand, condition, where, price or swap, and the stamp.
- **Dividers:** index-tab buttons above the ledger (kind or topic).
- **Stamp:** a rotated double border with a mask texture, coloured by kind.
- **Stamp press:** the signature motion. After you post, the stamp lands on your new entry. It's skipped when reduced motion is set.
- **Messages:** ruled paper pane; your bubbles in violet ink, theirs on paper.

## Breakpoints

- 1060 px: the ledger drops the date and location columns.
- 760 px: rows become cards, the cover stacks, and messages show the list or a conversation, one at a time.

## Don'ts

No emoji icons, no eyebrow labels, no hard offset shadows, no invented member counts or reviews.
