ALTER TABLE "app_settings" ADD COLUMN "cron_last_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "cron_last_result" text;--> statement-breakpoint
ALTER TABLE "app_settings" ADD COLUMN "cron_rejected_at" timestamp with time zone;