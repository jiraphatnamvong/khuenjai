---
version: 1
slug: "design-prototype-assistant-js"
primary_target: "design/prototype/assistant.js"
related_targets: ["design/prototype/index.html"]
---

# Assistant (Chat + Suggestions)

Scope: the Assistant Chat panel. On a laptop it docks beside the main screen (Home stays visible); on a phone it fills the screen above the tab bar. Visitor mode: **Operate**. Inherits the Transit Line world from DESIGN.md; no new identity.

Audience and job: a User gives a Source (topic, pasted text, PDF, photo) and asks for Notes, or asks to fix Leeches or reorganize Decks. The Assistant replies with Suggestions; the User accepts or rejects each one, and can edit a suggested Note before accepting. Success: 20+ Suggestions reviewed quickly without losing track of which are done; nothing changes until accepted.

States: new Chat (starter prompts), conversation with a Suggestion board, a Suggestion expanded for editing, writing (reply arriving), all Suggestions handled, Usage Limit reached. Usage left shown in the header. A Source stays in the browser tab for one-tap reuse ("use same PDF"); nothing is stored on the server.

Constraints: Anki/CONTEXT.md terms only (Note, Card, Deck, Subdeck, Tag, Suggestion, Source, Chat, Usage Limit, Leech). Thai and English UI. No chat bubbles, no dark "AI app" look (user ruled it out).

## Direction contract

THESIS: the Assistant's answer is a departure board of Suggestions: each change is one row, scanned like trains, handled one by one. Refuses the category default of chat bubbles with a card list buried inside the reply.

OWN-WORLD: inherited: enamel panel, ink, stacked Thai/English signs, line-colour badges for Deck::Subdeck, the dark board with amber numerals for the waiting count. Messages are signage rows (speaker label, text), the User's on a sunk strip; no bubbles. Kind tags (New / Edit / Delete) are printed outline marks.

STORY: the User asks, the reply lands with a board of Suggestions, they tap ✓ or ✕ row by row (or edit first), the board tallies accepted / rejected / waiting, and when nothing is waiting it offers to study the new Cards.

FIRST VIEWPORT: phone: header (Assistant sign, usage left, New Chat); the user's message with its PDF chip; the reply text; the board with its waiting count and the first rows (kind, Deck badge + Subdeck, Front, Back, ✕ and ✓); composer with reuse chip and attach above the tab bar. Laptop: rail, Home in the middle column, the panel docked right at 460px.

FORM: grounded candidate 7 of 7 (departure board of Suggestions), dealt lead, seed key 1671f757. Signature interaction: a reply's rows arrive one after another like a board filling in (single axis, staggered, no overshoot); accepting fills the ✓ and prints "accepted" on the row, rejecting strikes it through. Keyboard on the board: J/K move, A accept, R reject, E edit.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
