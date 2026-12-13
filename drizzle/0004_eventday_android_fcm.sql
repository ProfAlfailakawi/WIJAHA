ALTER TABLE "live_activity_eventday" ADD COLUMN "android_token" text;
--> statement-breakpoint
ALTER TABLE "live_activity_eventday" ADD COLUMN "android_device_hash" text;
--> statement-breakpoint
ALTER TABLE "live_activity_eventday" ADD COLUMN "revision" bigint DEFAULT 0 NOT NULL;
