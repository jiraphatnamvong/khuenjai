# KhuenJai (ขึ้นใจ): first-version requirements

An Anki-style spaced-repetition flashcard web app with an AI **Assistant** that writes and organizes cards. Terms are defined in [CONTEXT.md](../CONTEXT.md). Key decisions are recorded in [docs/adr/](adr/).

Decided in a requirements session on 2026-09-30.

## Who it's for

- A small group: the **Admin** and a few friends or classmates. Each **User** has a private account.
- Sign-up is by **Invite Link** only, and only the **Admin** creates them. Each link works once.
- Login is "Sign in with Google", with an email magic link as a backup. No passwords.

## Content (the Anki model)

- **Notes** generate **Cards** ([ADR 0001](adr/0001-notes-generate-cards.md)).
- **Note Types**: "Basic", "Basic (and reversed card)" and "Vocabulary". Cloze comes later.
- **Vocabulary** (decided 2026-10-02) has the fields Word, Part of speech, Pronunciation, Past tense, Past participle, Meaning (Thai), Meaning, Example, Collocations, Mnemonic and Image. Only Word and one of the two Meanings are required, and empty fields are not shown on the **Card**.
  - It always makes a **Recognition** **Card**: the Word and its Example in front (since 2026-10-11); the meanings first and largest on the back, then Pronunciation, the verb forms, Collocations and Mnemonic.
  - Past tense and Past participle (added 2026-10-11) are filled for irregular verbs and for regular verbs whose spelling changes. Both **Cards** show them after the Pronunciation as one line, "run · ran · run".
  - A "Also make a Production Card" checkbox adds a **Production** **Card**. On Add it starts as the **Deck**'s **Options** say (on unless turned off for that **Deck**, since 2026-10-20; a **Deck** that doesn't exist yet starts on, like a new **Deck**). Changing the option ticks or unticks it on every **Vocabulary** **Note** already in that **Deck** (not its **Subdecks**) after a confirm: off deletes their **Production** **Cards** with their **Review Log**, on adds them as New (since 2026-10-21). The **Production** **Card** shows the meanings and the Example with the word blanked and its first letter shown in front, the full **Note** on the back. The blank covers the **bold** text in the Example, or the Word itself when nothing is bold.
  - A word with several meanings has one **Note** per **Sense** (decided 2026-10-10). **Notes** with the same Word, in any **Deck**, are counted together. When there are two or more:
    - The **Recognition** **Card**'s Example in front says which meaning is asked, and a "3 meanings" label sits beside the Part of speech.
    - Its back ends with "Other meanings": one line per other **Sense**, with the Part of speech and Pronunciation only when they differ.
    - **Production** **Cards** are unchanged, since their question already names the meaning.
    - The editor lists the word's other **Senses** under the Word, and reminds the **User** to add an Example when this **Note** has none.
    - The **Assistant** adds a new meaning of a word the **User** already has, and skips only the same word with the same meaning.
  - Pronunciation is written as respelling with the stressed part in capitals (FAB-yuh-lus) by default; the **User** can type anything, for example kana or pinyin.
  - It exports to Anki as a **Note Type** with the same fields and both **Card** layouts.
- **Decks** with **Subdecks** (`A::B::C`) and **Tags** on **Notes**.
- **Media**: images in **Note** fields. Audio and text-to-speech come later.

## Studying

- Spaced repetition using **FSRS**, with **Ratings** Again / Hard / Good / Easy.
- A **Study Session** shows the **Due** **Cards** of a **Deck** and its **Subdecks**: learning **Cards** first, then reviews and new **Cards** mixed in random order (the same order all study day).
- Per-**Deck** daily limits, using Anki's defaults (20 new, 200 reviews).
- A **Review Log** is kept for every **Card**, and **Leeches** are detected.

## The Assistant

- A **Chat** panel beside the main screen. Follow-up replies refine the result.
- It writes new **Notes** and reorganizes existing **Notes**, **Decks**, **Subdecks** and **Tags**.
- **Sources**: a topic, pasted text, a PDF, or a photo. **Sources** are not stored afterwards. The browser tab keeps an attached file while the **Chat** is open, so a follow-up message can use it again with one tap ("use same PDF"). The server never keeps it, and closing the tab drops it.
- It works like an agent: it creates, edits, moves and tags **Notes**, and creates, renames and moves **Decks**, **Subdecks** and **Tags**, directly, without asking first. Each reply lists what it changed, and one **Undo** reverses everything that request changed ([ADR 0006](adr/0006-assistant-acts-directly-with-undo.md), decided 2026-10-02).
- It deletes **Notes** and **Tags** directly too, under the same **Undo**, which brings deleted **Notes** back with their **Cards**' **Review Log**. A whole **Deck**, any delete in a **Chat** that has had a **Source** attached, and **Notes** past the first 200 in one request are a **Suggestion** the **User** accepts or rejects, with **Keep all** / **Delete all** when there are several ([ADR 0007](adr/0007-assistant-deletes-with-undo.md), decided 2026-12-20).
- It never changes how a **Card** is studied (no suspend, forget or set due date). Editing a **Note** keeps its **Cards**' schedules, as in Anki.
- It can read the **User**'s own **Decks**, **Notes**, **Cards** and **Review Log**, for example to find and fix **Leeches**.
- A daily **Usage Limit** per **User** resets at midnight, and the **Admin** can change it. Only **Assistant** requests count toward it.

## Sharing

- A **Share Link** gives another existing **User** an independent copy of a **Deck** (**Notes** only, no **Review Log**). The link can be turned off.
- **Deck Package** (`.apkg`) import and export are cut from the first version (decided 2026-10-02): few Users are expected to bring Anki study history, and going live comes first. To bring words over from Anki, a **User** exports them from Anki as plain text and pastes them into the **Assistant**, which writes **Vocabulary** **Notes** from them (no **Review Log**). If a friend needs a big Anki deck, a plain text-file import (no study history, about half a day of work) comes before a full `.apkg` import. The earlier import decisions (other **Note Types** become "Basic", Cloze skipped with a warning) stay in docs/stack.md for when it is built.

## Platform

- A website that works well on phones and computers. Online only ([ADR 0002](adr/0002-online-only-first-version.md)).
- Menus in Thai and English, switchable, and built so more languages can be added. The **Assistant** replies in the language the **User** writes in.

## Later (not in the first version)

`.apkg` import and export · Cloze Note Type · audio and text-to-speech · offline study / PWA · web-link and YouTube **Sources** · public sign-up · shared decks that several people edit together · a native mobile app.
