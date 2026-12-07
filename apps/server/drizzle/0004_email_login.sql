ALTER TABLE "users" ADD COLUMN "email_lookup" "bytea";--> statement-breakpoint
CREATE INDEX "users_email_lookup_idx" ON "users" USING btree ("email_lookup");