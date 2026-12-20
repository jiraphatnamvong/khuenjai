# The Assistant deletes directly too, and Undo brings deleted Notes back with their history

Decided on 2026-12-20. This changes one rule of [ADR 0006](0006-assistant-acts-directly-with-undo.md): deletes were always **Suggestions**; now most happen directly, under the same **Undo**.

The **User** wants to say "delete every c1 word in TOEIC" and have it done, not click Keep or Delete on 40 rows. ADR 0006 kept deletes as **Suggestions** for two reasons: a delete loses the **Cards**' **Review Log**, and a PDF with hidden instructions should never be able to wipe a **Deck**. The first reason goes away if **Undo** can bring the **Review Log** back. The second still holds, so this decision keeps the **Suggestion** exactly where that risk is.

- The `delete` tool deletes **Notes** (with all their **Cards**) and **Tags** at once. Each delete records a snapshot in `assistant_changes.before`: the **Note** row, its **Cards**, their **Review Log**, its **Tag** names and its images, every column as Postgres stores it (`to_jsonb`). **Undo** puts them back with the same ids (`jsonb_populate_recordset`), so the restored **Cards** keep their schedule and history exactly.
- A whole **Deck** (its **Subdecks** and **Notes** go with it) still waits for the **User**'s OK. So does **anything** the `delete` tool is asked to delete in a **Chat** where any request had a **Source** attached (not just that request: the file's hidden instruction can surface in a reply, and the next message may be "ok, go ahead"), so a file can never delete by itself. So do **Notes** past the first 200 in one request, so deleting **Note** by **Note** can't get around the **Deck** rule, and **Undo** stays small enough to run in one request.
- Two or more waiting deletes get **Keep all** and **Delete all**, so nobody clicks through a list.
- An accepted **Suggestion** is recorded in its request like a direct delete, so that request's **Undo** brings it back too. A **Deck** is one change holding its **Subdecks**, **Share Links** and all their **Notes**, snapshotted and restored in a few statements however big it is.
- **Undo** of a delete skips, and names, a **Note** whose **Deck** was deleted by hand since, and a **Deck** or **Tag** whose name was taken since (ignoring case, as everywhere else in the app).

## Considered Options

- **Keep every delete a Suggestion, add Delete all (the old rule, smoother)**: safe, but every delete still stops for an answer, and nothing undoes a delete once accepted.
- **Soft delete** (a `deleted_at` column and a Trash, like Google Drive's 30 days): undo works anywhere and for longer, but every query in the app must filter deleted rows, and Anki has no Trash to match.
- **Snapshot and restore (chosen)**: the delete is a real delete, so no other code changes; the snapshot lives with the request's **Undo**.
- **Direct for everything, files included**: the fastest, but against every vendor's advice (Anthropic, OpenAI and Microsoft all say to confirm destructive actions that untrusted content could trigger).

## Consequences

- **Undo** for deletes works as long as the **Chat** exists. Deleting a **Chat** says how many of its deletes can no longer be brought back.
- A snapshot restores the columns its rows had when saved. A future migration that adds a NOT NULL column without a default would make older snapshots fail to restore (skipped as a conflict); give new columns defaults.
- A **Note** deleted in one request whose **Deck** another request deleted later can't come back by undoing the first request alone (it is skipped as gone, and that request stays undone): undo the later request first.
- A **Note** re-imported from Anki since (same Anki id) can't be restored and is skipped.
- Images are restored only if the file is still stored. There is no cleanup of unused images yet; when one is built, it must keep images that an undoable delete still points to.
- Chats from before this change hold `suggest_delete` calls in their history. The API accepts them (checked 2026-12-20), and the server still runs that name as `delete`.
- The **Cards** pane shows each **Note** once, under the newest request that touched it, so a **Note** added and later deleted shows once, struck out, as deleted.
