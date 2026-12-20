CREATE TYPE "public"."cover_side" AS ENUM('front', 'back');--> statement-breakpoint
-- 既存の行はすべて表紙。暗号文(AAD は cover.decorations:<user_id>)は変えない
ALTER TABLE "cover_decorations" ADD COLUMN "side" "cover_side" DEFAULT 'front' NOT NULL;--> statement-breakpoint
-- 以後の書き込みは面を必ず指定する
ALTER TABLE "cover_decorations" ALTER COLUMN "side" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "cover_decorations" DROP CONSTRAINT "cover_decorations_pkey";--> statement-breakpoint
ALTER TABLE "cover_decorations" ADD CONSTRAINT "cover_decorations_user_id_side_pk" PRIMARY KEY("user_id","side");
