# KhuenJai (ขึ้นใจ)

A web app for studying with Anki-style spaced-repetition flashcards, where an AI assistant helps write and organize the cards. The name comes from จำขึ้นใจ, "to know by heart". Terms follow Anki and FSRS wherever they have a name for the concept.

## Language

### People

**User**:
A person with their own login who owns **Decks** and talks to the **Assistant**.
_Avoid_: Member, customer

**Admin**:
A **User** who runs the app and can change other **Users**' **Usage Limits**.
_Avoid_: Owner, superuser

**Usage Limit**:
The number of requests a **User** may send to the **Assistant** per day.
_Avoid_: Credits (implies paying)

**Invite Link**:
A link an **Admin** creates that lets one person sign up and become a **User**.
_Avoid_: Referral, access code

### Content (Anki terms)

**Note**:
The piece of content a **User** writes (fields such as Front and Back), from which one or more **Cards** are generated.
_Avoid_: Entry, fact

**Note Type**:
The rule that decides which fields a **Note** has and which **Cards** it generates; the first version has Anki's "Basic" and "Basic (and reversed card)", plus a built-in "Vocabulary" type (added 2026-10-02).
_Avoid_: Model, template, card type

**Vocabulary** (Note Type):
A **Note Type** for learning a word, with the fields Word, Part of speech, Pronunciation, Past tense, Past participle, Meaning (Thai), Meaning, Example, Collocations, Mnemonic and Image. It always generates a **Recognition** **Card**, and a **Production** **Card** only when the **User** ticks it for that **Note**. Each **Deck**'s **Options** say whether its **Notes** have it; changing them ticks or unticks it on the **Notes** already in that **Deck**.
_Avoid_: Word card, vocab card

**Sense**:
One meaning of a word; each **Vocabulary** **Note** holds exactly one **Sense** (e.g. *run* "to move fast" and *run* "to manage" are two **Notes**). On screen it is called a "meaning".
_Avoid_: Meaning (the name of two fields), definition, usage

**Recognition**:
The **Card** that shows the word with its Example and asks for its meaning; the Example also tells the **User** which **Sense** is asked when the word has more than one.
_Avoid_: Forward card, front card

**Production**:
The **Card** that shows the meaning and the Example with the word blanked, and asks for the word.
_Avoid_: Reverse card, recall card

**Past tense** / **Past participle**:
Fields holding a verb's second and third forms (*ran*, *run*); the Word is the base form. Filled for irregular verbs and for regular verbs whose spelling changes (*stopped*, *studied*), and left empty for other words.
_Avoid_: V2 / V3, verb forms 2 and 3

**Mnemonic**:
A field holding a short memory hook for the word (a similar sound, a story, an image).
_Avoid_: Tip, trick, hint

**Card**:
One studiable question-and-answer generated from a **Note**, scheduled on its own.
_Avoid_: Item, question

**Sibling**:
A **Card** generated from the same **Note** as another **Card**.
_Avoid_: Pair, twin

**Media**:
An image placed in a **Note**'s fields (Anki's term for files attached to Notes).
_Avoid_: Attachment, asset, upload

**Deck**:
A named collection of **Notes** and their **Cards**, which can also contain **Subdecks**.
_Avoid_: Set, folder

**Options** (of a Deck):
A **Deck**'s settings, as in Anki's Deck Options: its daily limits (New **Cards** and reviews per day) and whether its **Vocabulary** **Notes** have **Production**: new **Notes** start that way, and changing it adds (as New) or deletes the **Production** **Cards** of the **Notes** already in it, after a confirm. Each **Deck** has its own; a **Subdeck** doesn't take its parent's.
_Avoid_: Deck settings, preferences

**Subdeck**:
A **Deck** that sits inside another **Deck**, written with Anki's `::` separator (e.g. `Japanese::N5::Verbs`).
_Avoid_: Child deck, folder, category

**Tag**:
A label a **User** attaches to a **Note** to group **Notes** across **Decks**.
_Avoid_: Label, category, hashtag

### Sharing

**Share Link**:
A link a **User** creates for one of their **Decks** that lets another **User** make their own copy of it.
_Avoid_: Deck invite

**Deck Package**:
An Anki `.apkg` file holding one or more **Decks** with their **Subdecks**, **Notes**, **Tags** and **Review Log**, used to import from and export to Anki. Not in the first version (cut 2026-10-02); the relationships below describe it for when it is built.
_Avoid_: Backup, archive, Anki file

### Studying (Anki / FSRS terms)

**Review**:
One instance of a **User** seeing a **Card**, revealing the answer, and giving a **Rating**.
_Avoid_: Attempt, quiz

**Rating**:
The **User**'s answer to how well they recalled a **Card** in a **Review**: Again, Hard, Good, or Easy.
_Avoid_: Score, grade

**Due**:
The state of a **Card** whose scheduled next **Review** date has arrived.
_Avoid_: Pending

**Review Log**:
The recorded history of every **Review** of a **Card**.
_Avoid_: Study history, stats

**Leech**:
A **Card** the **User** keeps failing (rated Again many times).
_Avoid_: Problem card, weak card

**Study Session**:
A sitting in which a **User** works through the **Due** **Cards** of a **Deck** and its **Subdecks**.
_Avoid_: Quiz, lesson

### Assistant

**Assistant**:
The AI that writes new **Notes** and reorganizes existing **Notes** and **Decks** on the **User**'s request, in the app or through Claude Code on the owner's own computer.
_Avoid_: Bot, agent

**Chat**:
A back-and-forth exchange of messages between a **User** and the **Assistant**.
_Avoid_: Thread, session

**Source**:
Material a **User** gives the **Assistant** to write **Notes** from: a topic, pasted text, a PDF, or a photo.
_Avoid_: Input, attachment

**Suggestion**:
A deletion of a **Note**, **Deck** or **Tag** that the **Assistant** offers and the **User** accepts or rejects. All other changes the **Assistant** makes directly.
_Avoid_: Proposal, action, operation

**Undo**:
Reversing everything one **Assistant** request changed, in one step.
_Avoid_: Rollback, revert

## Relationships

- A **User** owns zero or more **Decks**; each **Deck** belongs to exactly one **User**
- Nobody can sign up without an **Invite Link**; each **Invite Link** works once
- A **Share Link** only works for someone who is already a **User**; it never lets a new person sign up
- Every **User** has a daily **Usage Limit** for the **Assistant**, reset at midnight; an **Admin** can change it
- Studying, editing and **Deck Package** import/export never count toward the **Usage Limit**; only **Assistant** requests do
- A **Deck** contains zero or more **Notes** and zero or more **Subdecks**; a **Subdeck** has exactly one parent **Deck**
- Studying a **Deck** includes the **Due** **Cards** of all its **Subdecks**
- A **Note** has zero or more **Tags**; **Tags** belong to the **User** and work across all their **Decks**
- A **Note** belongs to exactly one **Deck** and has exactly one **Note Type**
- A **Note** generates one or more **Cards**; its **Cards** always live in the same **Deck** as the **Note**
- Editing a **Note** updates all its **Siblings**; deleting a **Note** deletes them
- A **Deck** can have a **Share Link**; each use of it makes a separate copy, which contains the **Notes** only (no **Review Log**) and has no connection to the original **Deck**
- **Decks** are never edited by more than one **User**
- Importing a **Deck Package** creates new **Decks** owned by the importing **User**, keeping each **Card**'s **Review Log** so its schedule continues
- Exporting a **Deck** produces a **Deck Package** that opens in Anki
- **Vocabulary** **Notes** of one **User** with the same Word (ignoring capitals), in any **Deck**, are the **Senses** of one word; nothing links them by hand
- A word's number of **Senses** is how many such **Notes** the **User** has, not how many meanings a dictionary lists
- A new **Vocabulary** **Note** is a duplicate only if it has the same Word and the same **Sense** as an existing one; a new **Sense** of an existing word is added, never skipped
- Each **Sense**'s **Cards** are scheduled on their own, and a **Study Session** does not keep two **Senses** of one word apart the way it keeps **Siblings** apart
- When the **Assistant** adds a word, it names the word's other common **Senses** and adds them only if the **User** asks
- A **Note** can contain zero or more **Media**; in the first version **Media** is images only, and audio in an imported **Deck Package** is skipped with a warning
- Each **Card** has its own schedule: a **Review**'s **Rating** decides when that **Card** is next **Due**, using the FSRS algorithm as in Anki
- Each **Deck** limits new **Cards** and **Reviews** per day (Anki defaults: 20 new, 200 reviews)
- A **Study Session** shows only **Due** **Cards**, in random order apart from learning **Cards**
- A **Chat** belongs to one **User**; each **Assistant** reply lists the changes it made and can contain zero or more **Suggestions**
- The **Assistant** creates, edits, moves and tags **Notes**, **Decks**, **Subdecks** and **Tags** directly; it deletes only through **Suggestions** the **User** accepts
- The **User** accepts or rejects each **Suggestion** individually
- Each **Assistant** reply has one **Undo** for all the changes it made; a change the **User** has since edited by hand, or a new **Note** whose **Cards** have since been reviewed, is skipped and named
- The **Assistant** never suspends, forgets or reschedules a **Card**, and editing a **Note** keeps its **Cards**' schedules
- A **Source** is used to write **Notes** and is not kept afterwards
- The **Assistant** can read the **User**'s own **Decks**, **Notes**, **Cards** and **Review Log**, and nobody else's
- Each request made through Claude Code becomes a new **Chat** with one **Undo**, follows the same rules as in the app, and does not count toward the **Usage Limit**

## Example dialogue

> **Dev:** "When the **User** asks the **Assistant** for vocabulary from a PDF, what does it create?"
> **Domain expert:** "Say 20 new **Notes** of **Note Type** 'Basic (and reversed card)'. They are saved straight away, and the reply lists them with one **Undo** in case the **User** doesn't want them."
> **Dev:** "So that's 40 **Cards**?"
> **Domain expert:** "Yes — each **Note** makes two **Siblings**, like 'cat → แมว' and 'แมว → cat', each with its own schedule."
> **Dev:** "What if one of them becomes a **Leech**?"
> **Domain expert:** "The **Assistant** sees it in the **Review Log** and can rewrite or split that **Note**. Removing the old **Note** after a split is a delete, so that part is a **Suggestion**."

## Flagged ambiguities

- "organize" was used to mean both reorganizing existing content and writing new content — resolved: the **Assistant** does both, directly, with **Undo**; only deletions go through **Suggestions** (changed 2026-10-02, [ADR 0006](docs/adr/0006-assistant-acts-directly-with-undo.md)).
- Making Notes "through Claude Code instead of the API" could have been a separate tool — resolved: it is the same **Assistant** with the same rules, so its changes show as a **Chat** with **Undo** (2026-10-03).
- "meaning" was used both for the Meaning fields and for one of a word's meanings — resolved: one meaning of a word is a **Sense**; "Meaning" stays the field name (2026-10-10).
- "card" was used for both what you write and what you study — resolved: you write a **Note**; you study **Cards** (Anki's distinction).
- "session" could mean a **Study Session** or talking to the **Assistant** — resolved: talking to the **Assistant** is a **Chat**.
- "invite" could mean sharing a **Deck** or letting someone sign up — resolved: sharing a **Deck** uses a **Share Link**; signing up uses an **Invite Link**.
- Earlier drafts coined "Proposal", "Change", "Due Card" and "Sibling Cards" — replaced with established terms (**Suggestion** as in Google Docs, **Due** and **Sibling** as in Anki).
- Anki's **Cloze** (fill-in-the-blank) is a planned future **Note Type**, not part of the first version.
