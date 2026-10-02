# The Assistant changes things directly, with Undo; only deletes are Suggestions

Decided on 2026-10-02. This replaces the earlier rule (2026-09-30) that the **Assistant** never changes anything directly and every change is a **Suggestion** accepted one by one.

The **User** wants the **Assistant** to work like an agent: "organize my Japanese deck by level" should simply happen, even when it means hundreds of moves and edits. Accepting 300 rows one at a time defeats that. So the **Assistant**'s write tools now create, edit, move and tag **Notes**, and create, rename and move **Decks**, **Subdecks** and **Tags**, directly. Each change is recorded with what it looked like before, and each reply has one **Undo** that reverses everything that request changed. Deleting a **Note**, **Deck** or **Tag** is the exception: it stays a **Suggestion** the **User** accepts or rejects, because a delete also loses **Cards**' **Review Log**, and because a PDF with hidden instructions should never be able to wipe a **Deck**. The **Assistant** has no tools for a **Card**'s schedule (suspend, forget, set due date).

**Undo** skips anything the **User** has since edited by hand, and any new **Note** whose **Cards** have since been reviewed, and says which, so it never throws away the **User**'s own work or study history.

## Considered Options

- **Every change is a Suggestion (the old rule)**: the safest, but tiring for big reorganizations, and not what the **User** asked for.
- **One plan with "Accept all"**: nothing changes until the **User** accepts the whole plan, with lines they can untick. Safe, but still a stop on every request, and the plan can go stale while the **Assistant** works through many tool steps.
- **Direct changes including deletes**: the fastest, but a mistake or a hidden instruction could delete **Notes** and their **Review Log**, and an **Undo** of a delete would have to restore study history too.

## Consequences

- New table `assistant_changes` (one row per change, with a `before` snapshot) and write tools that take lists, so a reorganization fits within the step limit (raised from 8 to 20).
- The Suggestion board design needs a redesign: a done list plus **Undo**, with accept/reject only on delete **Suggestions**.
- Every write tool must call the same server functions as hand edits, so HTML cleaning and **User** checks cannot be skipped.
- **Undo** spots hand edits by `updated_at`, so every edit, move and rename (by hand or by the **Assistant**) must set it. `tags` has no `updated_at` yet; it gets one in milestone 2.
