# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated to the Startup CTO agent: Next.js (App Router, TypeScript) on Vercel with Supabase (Postgres, Auth, Storage), styled with design tokens as CSS variables plus CSS Modules. Details in docs/stack.md and docs/adr/0003–0005. The design prototype lives in design/prototype/ and its tokens.css ports directly.

## Users

- The Admin and a small invite-only group of friends or classmates, each with a private account.
- They mostly study **languages**: English, Japanese and Chinese vocabulary and phrases (e.g. `cat → แมว`). Thai is the native language of most Users.
- They use phones and laptops about equally: short Study Sessions on the phone (BTS, queues, before sleep, one hand), and longer writing and organizing with the Assistant on a laptop.

## Product Purpose

KhuenJai (ขึ้นใจ, from จำขึ้นใจ, "to know by heart") is an Anki-style spaced-repetition flashcard web app where an AI Assistant writes and organizes the cards. Success means Users keep up with their Due Cards every day and spend their time studying rather than typing cards.

## Positioning

Anki's proven study model (Notes → Cards, FSRS, Decks and Subdecks, Anki's terms) with an Assistant that turns a topic, pasted text, a PDF or a photo into Notes and reorganizes Decks like an agent: it makes the changes itself, lists every one, and one Undo reverses a whole request. Only deleting asks first.

## Operating Context

- Daily ritual: open the app, see what is Due, finish a Study Session, rate each Card Again / Hard / Good / Easy.
- Creating and organizing: a Chat panel beside the main screen; the User gives a Source or a request, the Assistant makes the changes and lists them, and the User keeps them, presses Undo, or accepts or rejects any delete Suggestions.
- Moving from Anki: export the words from Anki as plain text and paste them into the Assistant (`.apkg` import and export were cut from the first version on 2026-10-02).
- Admin work: create one-time Invite Links, change Users' daily Usage Limits.

## Capabilities and Constraints

- Terms follow Anki and FSRS exactly; the glossary is CONTEXT.md. Requirements: docs/requirements.md. Decisions: docs/adr/.
- Note Types: "Basic" and "Basic (and reversed card)". Cloze is later.
- Media is images only in the first version.
- Online only; no offline study in the first version (ADR 0002).
- Sign in with Google, email magic link as backup, no passwords. Sign-up only through an Invite Link.
- Per-Deck daily limits (Anki defaults: 20 new, 200 reviews). Leeches are detected.
- The Assistant has a daily Usage Limit per User, reset at midnight; studying and editing never count.
- Menus in Thai and English, switchable, built for more languages. The UI must handle Thai script (no word spaces, tall vowel and tone marks) and CJK text on Cards.

## Brand Commitments

- Name: KhuenJai / ขึ้นใจ.
- Emblem: the **forget-me-not** flower (its name means "remember me"). Chosen by the user over an earlier elephant idea.

## Evidence on Hand

No logo, illustrations, screenshots, testimonials or usage data exist yet. Do not invent user counts, reviews or statistics.

## Product Principles

1. Studying comes first: the path from opening the app to rating the first Due Card is as short as possible.
2. The Assistant acts; the User can always take it back. Every change is listed and one Undo reverses a request; nothing is deleted without an explicit accept.
3. Speak Anki: use Anki and FSRS terms so Anki users feel at home and nothing needs re-learning.
4. Works one-handed on a phone and fast with a keyboard on a laptop.
5. Thai and English are equal citizens in the interface.
