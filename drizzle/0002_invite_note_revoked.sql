ALTER TABLE "invite_links" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "invite_links" ADD COLUMN "revoked_at" timestamp with time zone;