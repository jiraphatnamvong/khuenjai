# Changelog

Notable changes to KhuenJai. Versions follow [Semantic Versioning](https://semver.org); every merge to `main` deploys to https://khuenjai.vercel.app, and a version marks a known-good point.

## [1.0.0] - 2026-12-20

The first release: everything planned for personal use is built, live, and in daily use.

### Study

- Anki-style Decks and Subdecks, Notes and Cards, scheduled by FSRS (`ts-fsrs`).
- Study Session with Again / Hard / Good / Easy and their next intervals, Undo of the last review, an edit panel, and reviews mixed with New Cards.
- Note Types: Basic, Basic and reversed, and Vocabulary (word, pronunciation, Thai and English meaning, example, optional Production Card, one Note per Sense).
- Leeches tagged automatically.

### AI Assistant

- Turns a topic, a PDF or a photo into Notes, and reorganises Decks and Tags, through 10 tools (Claude API).
- Acts directly, with one Undo per request ([ADR 0006](docs/adr/0006-assistant-acts-directly-with-undo.md)).
- Deletes Notes and Tags directly too; Undo restores the Cards with their Review Log. A whole Deck, any delete in a Chat that had a file attached, and more than 200 Notes in one request wait for the User's OK, with Keep all / Delete all ([ADR 0007](docs/adr/0007-assistant-deletes-with-undo.md)).
- A full page in two halves: the Chat, and the Cards each request made, ready to flip and check.
- Chats in the sidebar, each with a ⋯ menu to rename or delete it.

### Browse and sharing

- Search with `deck:`, `tag:` and `is:due`; move, tag, suspend and delete Notes in bulk.
- Deck options (daily limits, Production Cards), rename, move and delete from each Deck's ⋯ menu.
- Share Links: whoever opens one adds their own copy of the Deck.

### Accounts and site

- Google or email magic-link sign-in, Invite Links only, and an Admin page for invites and daily Assistant limits.
- Thai and English interface.
- Public homepage, and a demo at `/demo` that runs the real screens on sample data in the browser, with a small daily Assistant allowance.
- Clear URL paths (`/decks`, `/browse`, `/assistant/[chatId]`, `/study`); the demo's pages use the same paths under `/demo`.

### Known gaps

- Nightly database backups, error monitoring and a production email sender (Resend) are not set up yet.

[1.0.0]: https://github.com/jiraphatnamvong/khuenjai/releases/tag/v1.0.0
