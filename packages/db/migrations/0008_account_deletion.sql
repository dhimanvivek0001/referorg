ALTER TABLE "people" DROP CONSTRAINT "people_claimed_by_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_claimed_by_user_id_users_id_fk" FOREIGN KEY ("claimed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;