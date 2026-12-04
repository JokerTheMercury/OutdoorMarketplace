# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/JS, no build step. Demo mode for now (user's choice): data is seeded sample content plus whatever the visitor creates, stored in the browser's localStorage, so nothing is shared between visitors yet. The data layer sits behind one module so a real backend (likely Supabase, as ThaiBeta uses) can replace it later.

## Users

Outdoor enthusiasts in Thailand (hiking, camping, climbing, trail running, fishing, cycling): people who talk about brands and gear and who buy, sell and trade used or spare gear with each other. Mostly on phones. Thai and English speakers.

## Product Purpose

OutdoorMarketplace has two parts:
1. **Board:** a web board for discussing outdoor brands, gear and trips. It has threads, replies and brand/topic categories.
2. **Marketplace:** listings to sell, buy (wanted posts) or exchange gear with other enthusiasts. Buyer and seller talk through private on-site messages (user's choice), so nobody has to publish a phone number or LINE ID.

The site doesn't take payments, and it doesn't sell anything itself (the user dropped the store idea).

## Positioning

A place made for Thai outdoor people. Marketplaces like Shopee are for shops. Facebook groups mix gear with everything else and lose old posts. Here, brand talk and second-hand trading sit together, so someone can check what people say about a brand before buying a used piece of it.

## Operating Context

People browse listings by category and condition, post a listing with photos, price (฿) or an "exchange for" note, message the seller, and read or start threads about brands. Meet-ups or shipping are arranged in messages.

## Capabilities and Constraints

- Demo only: a sample user is "logged in". Sample threads and listings are clearly marked as samples.
- Photos are stored in localStorage as small resized data URLs in demo mode.
- Undecided: real accounts, moderation and reporting, fees or ads, the real backend.

## Brand Commitments

Name: "OutdoorMarketplace" (repo name chosen by the user). It's a sibling of ThaiBeta but has its own look.

## Evidence on Hand

No real users, listings, reviews or numbers. Sample content must be labelled as samples. Don't invent member counts or testimonials.

## Product Principles

1. Talk and trade live together: listings link to brand threads, and threads link to listings.
2. Safe by default: contact through on-site messages, no public phone numbers, and clear trade tips.
3. Condition and honesty first: every listing states its condition, how much it's been used, and what's included.
4. Phones first, readable in Thai and English.

## Accessibility & Inclusion

WCAG AA contrast, keyboard-usable dialogs and forms, alt text on listing photos, and respect for reduced-motion settings.
