CREATE TABLE `class_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`class_date` text NOT NULL,
	`class_type` text NOT NULL,
	`class_time` text NOT NULL,
	`timezone` text DEFAULT 'Europe/Warsaw' NOT NULL,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`cancellation_note` text,
	`cancelled_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `class_sessions_date_type_unique` ON `class_sessions` (`class_date`,`class_type`);--> statement-breakpoint
CREATE INDEX `class_sessions_date_idx` ON `class_sessions` (`class_date`);--> statement-breakpoint
CREATE INDEX `class_sessions_status_idx` ON `class_sessions` (`status`);--> statement-breakpoint
ALTER TABLE `bookings` ADD `session_id` text REFERENCES class_sessions(id);--> statement-breakpoint
ALTER TABLE `bookings` ADD `cancellation_kind` text;--> statement-breakpoint
ALTER TABLE `bookings` ADD `attendance_status` text DEFAULT 'unmarked' NOT NULL;--> statement-breakpoint
ALTER TABLE `bookings` ADD `attendance_marked_at` integer;--> statement-breakpoint
INSERT OR IGNORE INTO `class_sessions` (
	`id`, `class_date`, `class_type`, `class_time`, `timezone`, `status`,
	`created_at`, `updated_at`
)
SELECT
	`class_date` || '_' || `class_type`, `class_date`, `class_type`, `class_time`,
	`timezone`, 'scheduled', MIN(`created_at`), MAX(`updated_at`)
FROM `bookings`
GROUP BY `class_date`, `class_type`, `class_time`, `timezone`;--> statement-breakpoint
UPDATE `bookings`
SET `session_id` = `class_date` || '_' || `class_type`
WHERE `session_id` IS NULL;--> statement-breakpoint
CREATE INDEX `bookings_session_idx` ON `bookings` (`session_id`);--> statement-breakpoint
CREATE INDEX `bookings_attendance_idx` ON `bookings` (`attendance_status`);
