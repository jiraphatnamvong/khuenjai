ALTER TABLE "notes" ADD COLUMN "first_field_text" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "notes_user_first_field" ON "notes" USING btree ("user_id",lower("first_field_text"));--> statement-breakpoint
-- Backfill existing Notes: the first field (Front, or a Vocabulary Word) with tags removed and spaces collapsed.
UPDATE "notes" SET "first_field_text" = btrim(regexp_replace(regexp_replace(coalesce("fields"->>'front', "fields"->>'word', ''), '<[^>]*>', ' ', 'g'), '\s+', ' ', 'g'));
