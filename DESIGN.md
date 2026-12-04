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
