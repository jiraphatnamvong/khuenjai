---
name: KhuenJai
description: Anki-style spaced-repetition flashcards that read like Bangkok transit signage.
colors:
  line-kj: "#2f5fd6"
  line-kj-ink: "#ffffff"
  line-green: "#357a14"
  line-darkgreen: "#0b7454"
  line-purple: "#6a3fa8"
  line-pink: "#c02c63"
  line-orange: "#b8480f"
  led: "#ffb21e"
  led-ghost: "rgba(255, 178, 30, 0.1)"
  board: "#111418"
  board-2: "#1c2128"
  board-rule: "#2c333c"
  board-ink: "#eef1f4"
  board-ink-2: "#a3adb8"
  board-good: "#5fcf86"
  board-bad: "#ff8f85"
  ground: "#eef1f3"
  panel: "#ffffff"
  panel-sunk: "#f6f8f9"
  ink: "#14171c"
  ink-2: "#444c56"
  ink-3: "#626b76"
  rule: "#d3d9de"
  notice: "#fff1c2"
  notice-ink: "#3d2f00"
  again: "#cc3326"
  hard: "#9a5b00"
  good: "#1f8445"
  easy: "#2f5fd6"
  count-new: "#2d5fd4"
  count-learn: "#c3302a"
  count-due: "#1c7d40"
  ground-dark: "#0d1013"
  panel-dark: "#171b20"
  panel-sunk-dark: "#13171b"
  ink-dark: "#e9edf0"
  ink-2-dark: "#b4bdc6"
  ink-3-dark: "#8b95a0"
  rule-dark: "#2a3139"
  board-dark: "#050607"
  board-2-dark: "#12161b"
  board-edge-dark: "#2f3740"
  board-rule-dark: "#232a32"
  notice-dark: "#3a3014"
  notice-ink-dark: "#ffe7a3"
  again-dark: "#e5574a"
  hard-dark: "#d98a1c"
  good-dark: "#3aa862"
  easy-dark: "#6f97f4"
  count-new-dark: "#6f97f4"
  count-learn-dark: "#ef6b5f"
  count-due-dark: "#4cbc72"
typography:
  board-count:
    fontFamily: "Anuphan, Noto Sans Thai, Leelawadee UI, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "\"tnum\" 1"
  card-front-cjk:
    fontFamily: "var(--font-ja) | var(--font-zh), chosen by the Card's lang"
    fontSize: "clamp(3rem, 13vw, 5.5rem)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "0.01em"
  card-front:
    fontFamily: "Anuphan, Noto Sans Thai, Leelawadee UI, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 10vw, 4.25rem)"
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Anuphan, Noto Sans Thai, Leelawadee UI, system-ui, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 700
    lineHeight: 1.35
  title:
    fontFamily: "Anuphan, Noto Sans Thai, Leelawadee UI, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title-sm:
    fontFamily: "Anuphan, Noto Sans Thai, Leelawadee UI, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.2
  body:
    fontFamily: "Anuphan, Noto Sans Thai, Leelawadee UI, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Anuphan, Noto Sans Thai, Leelawadee UI, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.2
  caption:
    fontFamily: "Anuphan, Noto Sans Thai, Leelawadee UI, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.6
  sign-secondary:
    fontFamily: "Anuphan, Noto Sans Thai, Leelawadee UI, system-ui, sans-serif"
    fontSize: "0.72em"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.01em"
rounded:
  sign: "4px"
  round: "999px"
  door: "6px"
  window: "3px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "32px"
  s7: "48px"
  s8: "64px"
components:
  button-study:
    backgroundColor: "{colors.line-kj}"
    textColor: "{colors.line-kj-ink}"
    typography: "{typography.title-sm}"
    rounded: "{rounded.sign}"
    padding: "8px 16px"
    height: "60px"
  button-reveal:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.sign}"
    height: "64px"
    width: "100%"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sign}"
    padding: "0 12px"
    height: "36px"
  button-ghost-hover:
    backgroundColor: "{colors.panel}"
  button-ghost-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
  button-go:
    backgroundColor: "{colors.line-green}"
    textColor: "{colors.line-kj-ink}"
    rounded: "{rounded.round}"
    size: "44px"
  button-go-disabled:
    backgroundColor: "{colors.panel-sunk}"
    textColor: "{colors.ink-3}"
  button-save:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.sign}"
    padding: "0 16px"
    height: "40px"
  button-plain-board:
    backgroundColor: "transparent"
    textColor: "{colors.board-ink}"
    rounded: "{rounded.sign}"
    height: "52px"
  button-plain-board-hover:
    backgroundColor: "{colors.board-2}"
  rate:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.good}"
    rounded: "{rounded.sign}"
    padding: "8px 4px"
    height: "72px"
  rate-pressed:
    backgroundColor: "{colors.good}"
    textColor: "{colors.line-kj-ink}"
  lang-switch-on:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    typography: "{typography.label}"
    rounded: "{rounded.sign}"
    height: "34px"
  line-badge:
    backgroundColor: "{colors.line-green}"
    textColor: "{colors.line-kj-ink}"
    rounded: "{rounded.round}"
    size: "36px"
  platform-board:
    backgroundColor: "{colors.board}"
    textColor: "{colors.board-ink}"
    rounded: "{rounded.sign}"
    padding: "16px"
  route-panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sign}"
  card-door:
    backgroundColor: "{colors.line-green}"
    textColor: "{colors.line-kj-ink}"
    rounded: "{rounded.door}"
    padding: "0 10px 10px"
  card-window:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.window}"
    padding: "24px 24px 32px"
  notice:
    backgroundColor: "{colors.notice}"
    textColor: "{colors.notice-ink}"
    rounded: "{rounded.sign}"
    padding: "16px"
  rail-item-current:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.sign}"
    padding: "8px 12px"
    height: "52px"
  tab:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink-3}"
    typography: "{typography.caption}"
    height: "56px"
  assistant-panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    width: "460px"
  message-user:
    backgroundColor: "{colors.panel-sunk}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sign}"
    padding: "12px 16px"
  source-chip:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sign}"
    padding: "0 12px 0 8px"
    height: "36px"
  source-chip-on:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
  suggestion-board:
    backgroundColor: "{colors.board}"
    textColor: "{colors.board-ink}"
    rounded: "{rounded.sign}"
  kind-tag:
    backgroundColor: "transparent"
    textColor: "{colors.board-ink}"
    typography: "{typography.caption}"
    rounded: "{rounded.sign}"
    padding: "1px 6px"
  button-accept:
    backgroundColor: "transparent"
    textColor: "{colors.board-good}"
    rounded: "{rounded.sign}"
    size: "44px"
  button-accept-landing:
    backgroundColor: "{colors.board-good}"
    textColor: "{colors.board}"
  button-reject:
    backgroundColor: "transparent"
    textColor: "{colors.board-ink}"
    rounded: "{rounded.sign}"
    size: "44px"
  suggestion-editor:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "0"
    padding: "16px"
  button-send:
    backgroundColor: "{colors.line-kj}"
    textColor: "{colors.line-kj-ink}"
    rounded: "{rounded.sign}"
    size: "44px"
---

# Design System: KhuenJai

## Overview

**Creative North Star: "The Platform Board"**

KhuenJai reads like the BTS and MRT signs its Users study under. Every Deck is a coloured line with a round code badge, every Subdeck is a station on a vertical strip line, a Study Session is a ride with a train marker moving station to station, and the Card is a platform-screen door: a frame in the Deck's line colour, a sign strip naming the station, a white window holding the question. Home is anchored by one dark LED platform board whose amber dot-matrix numeral gives the single number that matters today, followed by a departure list per Deck.

The rest of the system is enamel signage: cool enamel-white ground, white sign panels, near-black ink, 1px rules, square 4px corners on everything rectangular and full circles on everything that belongs to a line. Density is transit-sign density: few words, big numbers, generous targets (44px for go buttons, route toggles and tabs; 52–72px for Study, Show answer and Ratings), one strong accent per surface. Thai and English are stacked on key signs the way Bangkok signage stacks them, the chosen language large and the other small beneath.

State is printed, not glowing: marks are thin at rest, filled solid when pressed, and struck through with a 2px line when done. Motion is one authored moment, the rated Card departing along the line axis while the next one arrives. The system rejects the category default of a white list of rounded deck cards with a green progress ring.

**Key Characteristics:**
- One dark LED platform board per screen at most; its big numeral drawn as amber 5×7 dot-matrix with dim unlit dots. The Assistant's Cards pane head is a slim board strip with an amber count, not a platform board.
- Decks as lines: round code badges, 6px route lines, hollow station stops that fill when done.
- The Card as a platform-screen door in the Deck's line colour.
- Bilingual stacked signs: chosen language large, the other small beneath.
- Printed-mark states: thin at rest, filled when pressed, struck through when done.
- Anki's colours for ratings and counts; nothing else borrows them.
- Light enamel-white default with a full dark theme.

## Colors

A cool, near-neutral enamel palette carrying saturated transit line colours and one amber LED, with Anki's own rating and count colours kept strictly to their meanings.

### Primary
- **Forget-me-not Line** (line-kj): KhuenJai's own line, named after the emblem flower. It carries the Study button on Home, the avatar, focus rings, text selection tint and the caret. White text on it clears 4.5:1.

### Secondary
- **Deck Lines** (line-green, line-darkgreen, line-purple, line-pink, line-orange): one per Deck, assigned as a `--line` custom property on the Deck's route, Study Session and end screen. The line colour paints the badge, the route and station strip, the go button, the ride progress fill and train, the Card's door frame, and the end screen's terminus. Each carries white text at 4.5:1 or better.

### Tertiary
- **Platform LED Amber** (led): the lit dots of the drawn dot-matrix numerals, the departure-list counts on the platform board, and the focus ring on the board's Study button. Its ghost (led-ghost) fills the unlit dots of each drawn digit.
- **Board Black** (board, board-2, board-rule, board-ink, board-ink-2): the LED platform board on Home, the end-of-line panel and the head strip of the Assistant's Cards pane. It stays dark in both themes.
- **Board Marks** (board-good, board-bad): a light signal green and a light signal red, used only on a board surface for Suggestion marks: the ✓ stroke and its fill as an accept lands, the printed "Accepted" (board-good) and "Rejected" (board-bad). Shared by both themes, because the board is dark in both.

### Neutral
- **Enamel Ground** (ground): the page, behind every panel.
- **Sign Panel White** (panel): route map, study bar, answer area, rating buttons, tab bar, rail, the Card's window.
- **Sunk Panel** (panel-sunk): hover wash on rail items and End, the edit bar, disabled go buttons.
- **Sign Ink** (ink, ink-2, ink-3): primary text; secondary text such as readings and second meanings; tertiary text for the small sign line, captions, zero counts and done labels.
- **Hairline Rule** (rule): 1px dividers between routes, bars and the Card's question and answer.
- **Notice Cream** (notice, notice-ink): the announcement panel (Leech notices).

### Anki Colours
- **Ratings** (again, hard, good, easy): the rating label and next-interval text at rest, the full button fill when pressed.
- **Counts** (count-new, count-learn, count-due): New blue, Learning red, Due green on every count.

The dark theme swaps ground, panels, ink, rules, notice, ratings and counts for their `-dark` tokens; line colours, the board's text and amber are shared by both themes.

### Named Rules
**The White-Text Line Rule.** Every line colour carries white text at 4.5:1 or better. A hue that cannot (a true BTS yellow) does not become a line; it is shifted until it can, which is why the warm line ships as orange.

**The Anki Colour Rule.** Again, Hard, Good, Easy and New, Learning, Due use Anki's colours and only those colours. They never decorate anything that is not a Rating or a count.

**The Amber Belongs To The Board Rule.** LED amber appears only on a board surface: its numerals and its focus ring. It is never a UI accent on the enamel ground.

**The Board Marks Are Not Ratings Rule.** board-good and board-bad mark accepted and rejected on a board surface and nothing else. They are not Ratings, never stand in for Again or Good, and never appear on the enamel ground.

## Typography

**Body Font:** Anuphan (self-hosted, SIL OFL; with Noto Sans Thai, Leelawadee UI, system-ui)
**LED numerals:** not a font; drawn as inline SVG dot-matrix (see The Drawn LED Rule).
**Card CJK:** system stacks chosen by the Card's `lang`: Japanese (Hiragino Sans, Yu Gothic UI, Noto Sans JP, Meiryo) and Chinese (PingFang SC, Microsoft YaHei, Noto Sans SC), both falling back to Anuphan.

**Character:** Anuphan is a loopless Thai sans that sits beside Latin like transit signage, carrying every word of UI in both scripts and every number, including the board's smaller amber counts. The big LED numerals are drawn dot by dot rather than set in a dot-matrix face, so the board reads as a physical display and every digit, zero included, keeps a plain, legible 5×7 shape.

In the Next.js app these fonts move to `next/font` (docs/stack.md); the stacks and roles stay the same.

### Hierarchy
- **LED Display** (drawn, not set: inline SVG, 5×7 dots per digit, height clamp(5.5rem, 26vw, 8.5rem) via `--t-led`): the Due number on the board and the studied count on the end screen.
- **Board Count** (Anuphan 700, 1.75rem, line-height 1, tabular, amber; 1.25rem for following rows): per-Deck counts on the departure list.
- **Card Front** (600, clamp(3rem, 13vw, 5.5rem) for CJK at line-height 1.15; clamp(2.5rem, 10vw, 4.25rem) for Latin and Thai, line-height 1.45 for Thai).
- **Headline** (700, 2.5rem, line-height 1.35): the Card's answer meaning.
- **Title** (700, 1.75rem, line-height 1.2, -0.01em): section signs such as My Decks and the end screen title.
- **Title Small** (700, 1.25rem): route names, the lead departure, the Study button label.
- **Body** (400, 1rem, line-height 1.6): running text; 1.6 leaves room for Thai tone marks and stacked vowels.
- **Label** (600, 0.875rem): buttons, language switch, notice text.
- **Caption** (500, 0.75rem, ink-3): tab labels, ride meta, Subdeck paths, legend, sample label.

### Named Rules
**The Stacked Sign Rule.** On key signs the chosen language is set large (600) and the other language small beneath it (0.72em, 500, ink-3, 2px gap, line-height 1.2), each with its own `lang`. Switching language swaps which is large; both are always present.

**The Drawn LED Rule.** Dot-matrix is drawn, never set in a font: each digit is a 5×7 grid of circles (r 0.4 in a one-unit cell, one empty column between digits), lit dots in amber, unlit dots in the ghost, zero a plain rounded rectangle, with `role="img"` and an aria-label. It is used only for the one or two big numerals on a board surface; below about 5rem dot-matrix is too fine to read, so smaller amber board numbers are set in Anuphan 700, tabular. Never for words, never on the enamel ground.

**The Card Speaks Its Language Rule.** Card text picks its face from the Card's `lang` (Japanese or Chinese stack); the interface around it stays Anuphan.

## Layout

A 4px-base spacing scale (s1–s8) with tight 4–12px groupings inside a sign and 24–32px between signs. Phone first: a sticky top bar (emblem and wordmark, language switch, avatar), content in a single column with 16px gutters, a four-entry tab bar at the bottom (56px targets) and a thumb-reach Study bar fixed 12px above it. At 1024px and wider the top bar, tab bar and Study bar give way to a 248px left rail of station-sign nav items; Home becomes two columns (board and Study at left, sticky, 360–440px; route map at right) inside a 1180px maximum. Home's two columns answer to its own width, not the viewport: `main` is an inline-size container and Home splits only when it is at least 900px wide, so it falls back to one column on narrow laptops and whenever the Assistant panel is docked beside it. The Study Session stacks study bar, ride progress, the Card stage (Card up to 760px wide, at least min(54dvh, 480px) tall) and the answer area; on phones the answer area is sticky to the bottom edge, on laptops it sits inline beneath the Card.

Route lines and progress lines are 6px thick (`--line-w`); station stops are 14–16px with a 3.5px ring.

The Assistant panel is a third column on laptops (rail 248px, main, panel 460px): sticky, full viewport height, separated from main by a 1px rule, with Home still live in the middle. On phones it replaces the top bar and Home, filling the screen above the tab bar. Inside, header, scrolling thread (16px padding, 32px between messages) and composer stack as three rows.

## Elevation & Depth

Mostly flat signage on a tinted ground. Depth comes from the ground/panel contrast and 1px rules; a single soft panel shadow lifts the three main sign objects (the board, the route map, the Card), and the phone Study bar floats with its own stronger drop.

### Shadow Vocabulary
- **Panel** (`box-shadow: 0 1px 2px rgba(20, 23, 28, 0.06), 0 6px 20px -8px rgba(20, 23, 28, 0.14)`; dark: `0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px -10px rgba(0, 0, 0, 0.6)`): the platform board, the route map panel, the Card door, the end-of-line panel.
- **Floating Study bar** (`box-shadow: 0 10px 28px -10px rgba(20, 23, 28, 0.55)`): the phone dock only.
- **Knockout ring** (`box-shadow: 0 0 0 3px <surface>`): separates badges and the train marker from the line they sit on; not elevation.

### Named Rules
**The One Panel Shadow Rule.** A surface is either flat on the ground or lifted by the panel shadow; there is no ladder of elevations.

## Shapes

Square-ish sign corners (4px) on every rectangle: panels, buttons, notice, rating buttons, language switch, rail items. Full circles (999px) belong to the line vocabulary: line badges, go buttons, station stops, the avatar, count pills. The Card door has a 6px frame around a 3px window. Lines are 6px bars with 3px-rounded ends; the train marker is a 26×18px rounded block with a window strip.

**The Circle Means Line Rule.** A circle says "this belongs to a line": badge, stop, go, count. Rectangular controls never go pill-shaped.

## Components

### Buttons
- **Study** (the Home action): full-width forget-me-not line block, 60px tall, stacked sign label at title-small, a dark count pill and an arrow at the right. Hover brightens (1.08), press darkens (0.94) and drops 1px. On laptops it sits inside the board; on phones it floats in the dock.
- **Show answer**: full-width ink block, 64px, stacked sign with `Space` key label.
- **Ghost** (Import .apkg, Create Deck): 1px ink outline, 36px, label weight; hover fills with panel, press fills with ink (the printed-mark press).
- **Go** (start a Deck or Subdeck): 44px circle (40px on stations) in the line colour with a play glyph; disabled becomes sunk panel with a 1px rule ring.
- **Save** (edit bar): ink block, 40px.
- **Plain** (on the board): 1px board-rule outline, 52px; hover to board-2.
- **Focus**: 2px forget-me-not outline at 2px offset, 4px radius; amber on the board's Study button.

### Rating buttons
Four equal columns (8px gap), 72px (84px on laptop), panel ground with a 1px rule. The next interval (caption, 600, tabular) and the Rating name (stacked sign) are set in the Rating's colour; hover washes 8% of it in. Pressed, the whole button fills with the Rating colour and the text turns white. The key label (1–4) sits beneath.

### Language switch
A segmented 1px ink-outlined pair (ไทย / EN), 44×34px segments; the chosen one is filled ink with ground text.

### Line badge
36px circle (28px small) in the line colour, white two-letter code (700, 0.8125rem, 0.02em), with a 3px knockout ring in the surface colour.

### Route map (Decks and Subdecks)
A white panel with one row per Deck separated by 1px rules. The line leaves the badge as a short 6px stub ending in a hollow terminal stop; unfolded (320ms, grid-rows), it runs down through each Subdeck as a hollow station stop with the Subdeck name and its full `Deck::Subdeck` path. Counts sit right in New/Due colours (zero in ink-3), then a go button.

### Platform board (signature)
Board-black panel with the stacked-sign heading and date, the drawn LED Display Due number (lit amber dots over faint unlit ones) and a stacked unit, a New/Due split with square colour keys and a time estimate, then a board-rule divider and the departure list: each Deck's badge, name and amber Board Count in Anuphan bold, the first row large (1.75rem) and the rest smaller (1.25rem) with dimmer names.

### Ride progress (signature)
A 6px rule-coloured track with 10px stops, filled in the line colour as Cards are rated; passed stops fill solid. The train marker (26×18px in the line colour, 3px ground knockout, white window strip) moves one station per Rating (320ms ease-out). Caption meta beneath: Card n of total, and remaining.

### Card (platform-screen door, signature)
Frame in the Deck's line colour (6px radius, 10px sides and bottom), a 44px sign strip in white text (Subdeck name, Note Type, Leech tag as a white chip with Again-red text, Edit with `E`), and a white window (3px radius) centring the front; the answer appears below a 1px rule as reading, meaning (headline) and second meaning. Pressing E (or Edit on the strip) opens the edit panel beside the Card (see "Edit in the Study Session"). A Vocabulary Card shows its meaning first and largest on the back, then Pronunciation, and the Example, Collocations and Mnemonic as a labelled list under a rule, the Mnemonic marked with the forget-me-not; a Production Card shows the blank as the hint letter on a 2px underline.

### Navigation
- **Phone tab bar**: four entries (Home, Browse, Assistant, Settings) with 22px stroke icons and caption labels in ink-3; current is ink, 700, with a 3px ink bar on the top edge.
- **Laptop rail**: 248px panel with emblem and wordmark, station-sign nav items (52px, stacked sign, 4px radius; hover sunk; current filled ink with ground text), language switch and account at the foot.
- Every entry is live (Browse since 2026-10-02). An entry without a page would show as "Coming soon" (ink-3, not a link). Settings holds the language switch and the account with Sign out.
- **Add** is an ink button in the phone top bar and at the top of the laptop rail (key `A`).

### Notice
Notice-cream block, 4px radius, 16px padding, a stroke icon beside a stacked-sign heading, body in label size and a bold action link with an arrow.

### Assistant (full page, two halves)
Redesigned 2026-10-02 (the user: a side panel "feels not very serious"; wanted it like Claude, split in halves like Claude Code). The Assistant is a page of its own beside the rail, no longer a panel over Home.
- **Laptop:** two equal halves, each scrolling on its own. Left, the Chat on the white panel (thread and composer at a 720px measure, replies at 1.0625rem). Right, the Cards pane on the ground.
- **Phone:** one half at a time under a segmented "Chat | Cards" sign (1px ink outline; chosen fills ink), the Cards side carrying its count in an amber count pill. "See cards" in a reply switches to the Cards side.
- **Header:** the Chat's title (700, one line) or, for a new Chat, the stacked sign (Assistant); the Usage left as a visible label ("เหลือ 18/20" / "18/20 left"); the earlier-Chats button; and New Chat as a ghost button with a plus ("แชทใหม่"; icon only below 420px). No close button: it is a page. A 1px rule beneath.
- **Recent Chats in the rail** (laptops, 2026-10-02, as in Claude's sidebar): under the menu, after a 1px rule, "Recent Chats" (caption, 700, ink-3) and every Chat as a 36px row (label size, ink-2, one line with an ellipsis), newest first; the open one is sunk with a 1px rule ring and 700. The list scrolls on its own between the menu and the account. On laptops this replaces the earlier-Chats button below.
- **Earlier Chats** (phones; built 2026-10-02): a 36px outlined history button left of New Chat; pressed (filled ink) it swaps the thread and composer for a ruled list of every Chat, most recent first: title (600, one line; "Untitled Chat" when it has none), when it was last used (caption, ink-3: the time today, else the date) and an arrow; the open Chat says "Open now" in forget-me-not and its title is 700. A row opens that Chat. Esc or the button again returns to the thread.
- **Chat ⋯ menu** (2026-12-20, as in claude.ai and ChatGPT): every Chat in the rail and in Earlier Chats has a ⋯ button with **Rename** and **Delete**. In the rail it shows on hover, focus, the open Chat and while its menu is open, and always on touch screens; in Earlier Chats it is always shown, after the date. Rename turns the row into a text field (Enter saves, Esc cancels). Delete opens a confirm under the row with the same text as the header's Delete Chat (how many deletes can no longer be undone, when any). Deleting the open Chat opens the latest one left. No Delete all or select mode yet: with a handful of Chats a day, one at a time is enough.
- **Thread messages** are signage rows, never bubbles: a speaker label (caption, 700, ink-3; the Assistant's label carries the forget-me-not emblem at 18px) above the text. The User's message sits on a sunk-panel strip with a 1px rule and 4px corners; the Assistant's reply is plain text on the panel.
- **Source chip:** 36px, 1px rule outline, 4px corners, doc icon, name (truncated, label 600) and page count in ink-3. The reuse chip ("use again") is dashed ink-3 at rest and fills ink with ground text when pressed; an attached Source shows filled ink with a remove button.
- **Writing:** a short 72px line at the 6px line weight in rule with a 24px forget-me-not train segment looping along it (1.2s), then the caption; static under reduced motion.
- **New Chat intro:** stacked-sign title (Title size), a short explanation in ink-2 (max 44ch), and starter rows in a 1px-ruled list (56px, 600, arrow in ink-3, sunk on hover).
- **Composer:** a 1px ink-outlined row (`rule-strong`) holding attach (clip icon, 44px, ink-2), an autosizing textarea and send as a 44px forget-me-not square with 4px corners (not a circle: it is a control, not a line thing). Focus puts a 2px forget-me-not outline around the whole row. Chips sit above the row.
- **Usage Limit reached:** the Notice component, square to the panel edge (0 radius, 1px rule on top), replaces the composer; the thread stays readable.
- **Changes line** (replaces the changes board, 2026-10-02): what a request changed is one quiet line under the reply, above a 1px rule: a ✓ in Good green, the kinds in ink-2 600 joined by " · " ("Created English::TOEIC · Added 6 Notes · Deleted 2 Notes"; new Decks are named by their deepest path when one or two, else counted) as a button that folds out the full list (Notes as links to the editor; a deleted Note is plain text until Undo brings it back), and at the right two text buttons: **See cards →** (jumps the Cards pane to that request) and **Undo** (undo icon). After Undo the line reads "Undone ·" with the kinds struck through, and anything Undo kept is listed with its reason.
- **Delete Suggestions** (2026-12-20: only a whole Deck, a delete in a Chat that has had a Source, or Notes past 200 in one request; other deletes are plain changes with Undo, ADR 0007) are the one boxed thing in a reply, because they need an answer: a 1px Again-tinted outline on a 5% Again wash, a bin in Again red, "Delete Deck: Test::Spare (1 Note)?" (700) and the reason in ink-2, then **Keep** (outline) and **Delete** (filled Again red), 36px. Two or more pending get a head line above the boxes: "2 deletes wait for your OK" (600, Again red) with **Keep all** and **Delete all 2** at the right. Decided, the box goes neutral and prints Deleted / Kept / Changed since, or "Deleted, then undone" once the request is undone.
- **Request number:** the User's message head reads "You · Request 2", the number its group carries in the Cards pane.

### Browse
Built 2026-10-02. One row per Note (Anki's Notes mode); Decks and Tags are managed here.
- **Layout:** from 760px of main width, a 272px sidebar panel (sticky, scrolls on its own) beside the results; narrower, the sidebar folds into a "Decks & Tags" disclosure row above the search that shows the current pick.
- **Sidebar:** the Decks drawn as lines, as on the route map: a top-level Deck is its 28px badge, its Subdecks are hollow stops on a 6px line in the Deck's colour (deeper Subdecks indent their name; the stop stays on the line), and the line ends at the last stop. Then the Tags (tag icon). Each row: name, Note count (caption, tabular, Subdecks included) and a 36px ⋯ menu. Picking a row searches for it (`deck:"English::B2"`, `tag:verb`), as Anki's sidebar does; the current one is washed 14% in its line colour, name 700.
- **Options** (built 2026-10-02 as Daily limits; Production added 2026-10-20): in a Deck's ⋯ menu, opening inline like Rename under the title "Options of English": the caption "Daily limits", then "New Cards / day" and "Reviews / day" as two right-aligned number fields side by side, the caption "Used when you study English (its Subdecks included). Anki's defaults are 20 and 200.", then the "Production Cards" checkbox (drawn like the one on Add, 600 label, caption help), and Save, which stays off until something changes. When the checkbox change reaches Notes already in the Deck (since 2026-10-21), Save first asks inline, like Delete: a 600 confirm line saying how many Notes it changes ("…will be deleted with their review history. Their Recognition Cards stay. This can't be undone."), then Back and a focused "Delete 40 Cards" in Again red (turning it on: "Add 40 Cards", ink).
- **⋯ menu:** a small panel popover (1px rule, panel shadow, 44px items, Delete in Again red; arrow keys move, Esc returns to the button). Rename, Move (a select of Decks, "Top level" first) and Delete open **inline under the row** in a sunk panel, never in a dialog. Delete says what goes with it ("…and its 2 Subdecks? Its 142 Notes and their Cards will be deleted. This can't be undone.").
- **Search:** a 52px panel field with a 1px ink edge, search icon and the `/` key label (a clear button once typed). It speaks Anki's syntax: words, `deck:`, `tag:`, `is:new` / `is:due` / `is:suspended`, quotes, a leading `-`. While searching, a 22px forget-me-not line segment breathes at the right. Beneath, quick filters as printed toggles, each with a 10px square colour key (New blue, Due green, Suspended ink-3, Leech Again red); pressed fills ink.
- **List head:** a tick-all box, "Showing 100 of 243" (ink-2, tabular) and the sort select (Newest added, Word A–Z, Next due).
- **Rows:** a ruled panel list. A 48px column holds the printed tick box (22px, 1.5px ink-3 outline; ticked fills ink); the rest of the row links to the Edit Note screen, which returns to the same search. Word (700) over meaning (ink-2, two lines at most) over meta (a 10px line-colour dot, the Deck path 600, `#tags`, a Leech chip outlined in Again red); from 620px the meaning takes its own column. Status at right: Due (Due green), New (New blue), "in 12 days" (ink-2, 500), or Suspended as an outlined mark with a pause glyph, with the word and meaning dimmed. Ticked rows wash 9% forget-me-not. Shift-click ticks a range.
- **Selection board (signature):** once a Note is ticked, a board-black bar sticks to the bottom of the list, above the phone tab bar: the count as an amber Board Count and "selected", then Move, Tags, Suspend/Unsuspend and Delete as plain board buttons (a 4-column grid with stacked icon and caption on phones), and a close. Move and Tags open a panel above the buttons with a dark input suggesting Deck names or Tags; Delete opens a confirmation with a board-bad button. The board rises in from 8px (240ms ease-out). Esc closes the panel, then clears the selection.
- **Feedback:** a done line (check in Good green, gone after 6s) or an error in the Notice colours, above the list.

### Share Links
Built 2026-10-02.
- **In Browse:** a Deck's ⋯ menu has Share, opening inline like Rename: what a copy includes ("the Notes, Subdecks, Tags and pictures, not your study history"), then Create link; once on, the link in a read-only field (selects on focus), **Copy link** (ink, turns to "Copied" with a check), **Send…** where the phone has a share sheet, and **Turn off link** as Again-red text at the left. A shared Deck carries a small share glyph (ink-3) before its count.
- **The share page:** one panel (520px max) on the ground: the Deck as the start of a line (its badge and a 6px stub in its line colour), "Shared by Mint" (caption, 600, ink-3), the Deck name (Title, 700), Notes and Subdecks as two big tabular numbers, a short explanation, and **Add to my Decks** as a 48px button in the Deck's line colour. After adding: a ✓ line ("Added English with 142 Notes") and **Study now** / **See in Browse**. Your own link says so in the Notice colours; a link that is off says "This link is turned off" with Back to Home.

### Pictures in Notes
Built 2026-10-02.
- **Any field:** a picture button joins Bold and Italic on the field being typed in; pasting or dropping a picture works too. It sits inline in the text (max 160px tall, 3px corners); a selected one gets the 2px forget-me-not outline. While it uploads, the field shows "Adding picture…" at its lower right with a 22px forget-me-not line segment breathing.
- **The Vocabulary Image field** is a photo box, not a text field. Empty: a dashed 1.5px ink-3 box (at least 132px tall) with the image icon, "Add picture" (700) and the hint "Tap to choose or take a photo, or paste or drop one here" (caption, ink-3); hover or a dragged picture turns the dash forget-me-not with a 6% wash. Filled: the picture (max 320×200px) with Replace and Remove as 40px outline buttons.
- A picture that can't be added says why under its field in the error style (not a picture, too big, offline, signed out).
- **On the Card:** pictures in any field stay inside the window and below a third of the screen's height; the Vocabulary picture keeps its 180px.

### Cards pane (signature)
The right half of the Assistant: every Note the Chat made or changed, as the Cards they are, so the work is checked where it is made.
- **Head:** a slim board-black strip (56px): "Cards from this Chat" (700) and the number of Cards (Cards, not Notes: a Vocabulary Note with Production counts 2) as an amber Board Count (1.75rem, tabular); "Adding…" in board-ink-2 while the Assistant works. Cards fill in live during a request (refreshed at most about once a second).
- **Groups,** oldest request first, like the Chat (changed 2026-12-20; while the Assistant works the pane scrolls to its request at the bottom). Each Note shows once, under the newest request that touched it and wasn't undone. Each group: an ink number chip ("Request 2", forget-me-not when jumped to by See cards) and the request's text or its Source's file name (one line).
- **Tiles** in a grid (min 240px, a row's doors level and of equal height): marks above the Card in printed chips (New filled ink; Edited, Moved, Tagged outlined; "Delete?" in Again red, which also rings the Card in Again red), the compact Card door at 176px with a smaller headline, and **Flip** (two-arrow flip icon, not Undo's) / **Edit** text buttons under it. Flip shows the answer in the door. A mark every tile of a group shares ("New" on all ten) is left out.
- **Gone:** a Note that was undone or deleted stays as a dashed tile with its label struck through and "Undone" or "Deleted", so the record is whole.
- **Empty:** three small empty platform doors and "Cards the Assistant makes or changes in this Chat appear here".

### Keyboard labels
`kbd` chips (0.6875rem, 700, 1px currentColor outline, 3px radius, 70% opacity) are shown only on hover-capable fine-pointer devices. Keys: Space shows the answer and rates Good, 1–4 rate, Z (or Ctrl/Cmd+Z) undoes the last Rating, E opens the edit panel, Esc closes the panel or else ends the Study Session.

### Edit in the Study Session
Built 2026-10-02 (the user chose a panel over typing on the Card: it reaches every field, including those the Card doesn't show). E or Edit opens it; the session stays where it was.
- **Laptop:** a 460px panel (at most 42% of the width) fixed on the right with the panel shadow, sliding in 24px (320ms ease-out); the Study Session makes room so the Card stays in view.
- **Phone:** a sheet from the bottom (up to 88% of the height, 6px top corners) over a 32% ink backdrop that closes it.
- **Inside:** "Edit Note" (700) with the Deck path under it and a close; every field of the Note in the Edit screen's order with the same field editors (the Vocabulary Image as its photo box); a quiet link to the full Edit screen for Deck, Tags and Production; Cancel and Save (ink) in a footer. Ctrl/Cmd+Enter saves, Esc closes. Save redraws the Card (and its Siblings in the queue) with the Note as saved.

### Undo a Rating
Built 2026-10-02. Once a Card has been rated, an outlined "Undo" sign with the `Z` key label joins the Study bar before the counts (icon only below 420px). It brings the last rated Card straight back, question side up, and the ride steps back one station; the server restores its schedule exactly. Each press goes back one more Rating. The end-of-line screen offers "Undo the last Rating" as a quiet text button under Back to Home.

### Motion
One authored moment: on a Rating the Card departs along the line axis (translateX(-56px) with fade, 200ms ease-in `cubic-bezier(0.55, 0, 1, 0.45)`) and the next arrives from the other side (translateX(72px) with fade, 320ms ease-out `cubic-bezier(0.16, 1, 0.3, 1)`), no overshoot, while the train moves one station. State transitions elsewhere use 160ms ease-out. Reduced motion replaces the ride with 120ms fades, shortens transitions to 1ms and holds the writing train still.

## Do's and Don'ts

### Do:
- **Do** give every Deck a line colour from the line tokens and pass it as `--line` to its badge, route, go button, ride progress and Card door.
- **Do** stack Thai and English on key signs: chosen language large (600), the other at 0.72em, 500, ink-3 beneath, each with its own `lang`.
- **Do** show state as printed marks: 1px outline or hollow stop at rest, solid fill when pressed, 2px line-through with ink-3 text and a filled stop when done.
- **Do** keep Anki's colours for Ratings (Again, Hard, Good, Easy) and counts (New blue, Learning red, Due green).
- **Do** use 4px corners on rectangles and full circles only for line things (badges, stops, go buttons, counts).
- **Do** keep go buttons, route toggles and tabs at 44px or more, and Study, Show answer and Ratings at 52–72px.
- **Do** move the Card along the line axis when it is rated (200ms out, 320ms in, no overshoot) and fall back to fades under reduced motion.
- **Do** ship both themes: enamel-white by default, full dark via `prefers-color-scheme` and `data-theme`.

### Don't:
- **Don't** add a line colour that cannot carry white text at 4.5:1.
- **Don't** set dot-matrix numerals in a font, draw them below LED Display size, or use amber anywhere off a board surface.
- **Don't** use Rating or count colours as decoration or for other meanings.
- **Don't** introduce a second dark board-style surface on a screen that already has one. No exceptions since the Assistant became its own page (2026-10-02).
- **Don't** use board-good or board-bad off a board surface, as Ratings, or in place of Anki's Again and Good colours.
- **Don't** render Chat messages as bubbles; they are signage rows with a speaker label.
- **Don't** add elevation levels beyond the single panel shadow.
- **Don't** show keyboard labels on touch devices.
- **Don't** use terms other than Anki's and FSRS's (CONTEXT.md) on any sign.
- **Don't** fall back to the category default: a white list of rounded deck cards with a green progress ring.
