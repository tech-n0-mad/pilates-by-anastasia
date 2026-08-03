CREATE TABLE `bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`identity_key` text NOT NULL,
	`source` text NOT NULL,
	`attendee_name` text NOT NULL,
	`attendee_email` text,
	`telegram_user_id` text,
	`telegram_chat_id` text,
	`class_date` text NOT NULL,
	`class_type` text NOT NULL,
	`class_time` text NOT NULL,
	`timezone` text DEFAULT 'Europe/Warsaw' NOT NULL,
	`status` text DEFAULT 'booked' NOT NULL,
	`cancellation_nonce_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`cancelled_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_identity_class_unique` ON `bookings` (`identity_key`,`class_date`,`class_type`);--> statement-breakpoint
CREATE INDEX `bookings_class_date_idx` ON `bookings` (`class_date`);--> statement-breakpoint
CREATE INDEX `bookings_status_idx` ON `bookings` (`status`);--> statement-breakpoint
CREATE TABLE `notification_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_id` text,
	`channel` text NOT NULL,
	`recipient` text NOT NULL,
	`template` text NOT NULL,
	`payload` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer NOT NULL,
	`last_error` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`sent_at` integer,
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notification_outbox_dispatch_idx` ON `notification_outbox` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE INDEX `notification_outbox_booking_idx` ON `notification_outbox` (`booking_id`);