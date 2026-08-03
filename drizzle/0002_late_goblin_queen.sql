ALTER TABLE `class_sessions` ADD `google_calendar_event_id` text;--> statement-breakpoint
ALTER TABLE `class_sessions` ADD `google_calendar_html_link` text;--> statement-breakpoint
ALTER TABLE `class_sessions` ADD `meet_url` text;--> statement-breakpoint
ALTER TABLE `class_sessions` ADD `calendar_sync_status` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `class_sessions` ADD `calendar_last_error` text;--> statement-breakpoint
ALTER TABLE `class_sessions` ADD `calendar_synced_at` integer;--> statement-breakpoint
CREATE INDEX `class_sessions_calendar_sync_idx` ON `class_sessions` (`calendar_sync_status`);