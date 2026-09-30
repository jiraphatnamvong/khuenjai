---
version: 1
slug: "design-prototype-index-html"
primary_target: "design/prototype/index.html"
related_targets: []
---

# Home + Study Session

Scope: the daily flow, Home (what is Due, Decks and Subdecks) into a Study Session and its end screen. Visitor mode: **Operate**. Phone (one hand, on the BTS) and laptop (keyboard) equally.

Audience and job: Thai Users studying mostly languages open the app, see what is Due, study, and leave. Success: first Card on screen in one tap; rating a Card never needs a second look.

Constraints: Anki/FSRS terms only (CONTEXT.md). Thai and English menus, switchable, more languages later. Code-led (no image generation). Prototype is static HTML/CSS/JS under design/prototype/, tokens in tokens.css so it ports into the Next.js stack (docs/stack.md: CSS variables + CSS Modules).

Unresolved: bilingual labels stack both languages signage-style (chosen language large, the other small); confirm with the user. Assistant, Browse and Settings are nav entries only in this round.

## Direction contract

THESIS: KhuenJai reads like the Bangkok transit signs its Users study under. Every Deck is a coloured line, every Subdeck a station, a Study Session is a ride. Refuses the category default of a white list of rounded deck cards with a green progress ring.

OWN-WORLD: cool enamel-white sign panels, near-black ink, one dark LED platform board with amber dot-matrix numerals, line colours (forget-me-not blue is KhuenJai's own line; green, purple, pink, yellow, dark-green for Decks). Anuphan (loopless Thai sans) for all text, Thai stacked over English on key signs. Round line badges, thick route lines with station dots, square-cornered panels, 1px rules. States as printed marks: thin at rest, filled when pressed, struck through when done.

STORY: the User sees one number, knows how long today takes, taps Study, rides through their Cards with Again/Hard/Good/Easy, and arrives at an end-of-line screen that tells them when the next Cards are Due.

FIRST VIEWPORT: phone: header with emblem + wordmark and language switch; the LED board fills the top third with the huge amber Due number, New/Due split and time estimate; below it the route map of Decks, each line unfolding its Subdecks in place with counts adding up; a thumb-reach Study button fixed above the bottom tab bar. Laptop: left station-sign nav rail, board and Study at left, route map at right. Study: route-line progress across the top, the Card as a platform-door panel in the Deck's colour, Show answer then four rating buttons with next-interval and key labels (Space, 1–4, E).

FORM: grounded candidate 3 of 7 (Bangkok BTS/MRT wayfinding), seed key c7ffaa8e. Raises kept: one dominant number (plate); printed-mark states (centre rail); full keyboard grammar (terminal); edit the Note in place with E (HyperCard); Decks unfold into Subdecks (Miura); space carries structure (quarry). Signature interaction: rating a Card makes it depart along the line axis while the next arrives and the progress marker moves one station; damped, single axis, no overshoot.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
