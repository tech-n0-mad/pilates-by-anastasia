CREATE TABLE `booking_rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`window_started_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `booking_rate_limits_updated_idx` ON `booking_rate_limits` (`updated_at`);--> statement-breakpoint
CREATE TABLE `system_jobs` (
	`name` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`last_run_at` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`summary` text,
	`last_error` text
);
