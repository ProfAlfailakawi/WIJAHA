CREATE TABLE "live_activity_eventday" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"template_id" text NOT NULL,
	"schedule" text NOT NULL,
	"delay_min" integer NOT NULL,
	"emergency" boolean NOT NULL,
	"arabic" boolean NOT NULL,
	"others" integer DEFAULT 0 NOT NULL,
	"alert_ok" boolean NOT NULL,
	"alerted" boolean DEFAULT false NOT NULL,
	"next_at" bigint NOT NULL,
	"created_at" bigint NOT NULL,
	"used_at" bigint NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claim_until" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX "live_activity_eventday_next_idx" ON "live_activity_eventday" USING btree ("next_at");