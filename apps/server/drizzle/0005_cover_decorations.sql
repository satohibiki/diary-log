CREATE TABLE "cover_decorations" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"content_enc" "bytea" NOT NULL,
	"key_version" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cover_decorations" ADD CONSTRAINT "cover_decorations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;