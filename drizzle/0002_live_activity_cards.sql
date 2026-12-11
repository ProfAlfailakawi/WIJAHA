CREATE TABLE "live_activity_cards" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"position" integer NOT NULL,
	"total" integer NOT NULL,
	"started_at_ms" bigint NOT NULL,
	"arabic" boolean NOT NULL,
	"created_at" bigint NOT NULL,
	"used_at" bigint NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claim_until" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX "live_activity_cards_used_idx" ON "live_activity_cards" USING btree ("used_at");