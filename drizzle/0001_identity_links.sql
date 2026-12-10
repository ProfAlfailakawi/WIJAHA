CREATE TABLE "identity_links" (
	"id" text PRIMARY KEY NOT NULL,
	"user_uid" text NOT NULL,
	"provider" text NOT NULL,
	"sub_hash" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"linked_at" timestamp DEFAULT now() NOT NULL,
	"last_used_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "identity_links" ADD CONSTRAINT "identity_links_user_uid_users_uid_fk" FOREIGN KEY ("user_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "identity_links_user_provider_idx" ON "identity_links" USING btree ("user_uid","provider");