# Notes generate Cards (Anki model) from day one

We separate what the User writes (a **Note**) from what they study (a **Card**), and one Note can generate several Cards, even though the first version only ships Anki's "Basic" and "Basic (and reversed card)" Note Types. A single "Card only" model would have been simpler to start with. But adding reversed cards or Cloze to it later would mean migrating every Card and its Review Log, while adding a new Note Type to this model is a small change.

## Considered Options

- **Card only (no Notes)**: simplest, but reversed cards become two unrelated Cards that drift apart when one is edited.
- **Notes → Cards with Basic, reversed and Cloze all at once**: the complete Anki set, but more scope than the first version needs.
