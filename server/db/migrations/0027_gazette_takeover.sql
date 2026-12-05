CREATE TABLE `room_gazette_takeovers` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`family_id` text NOT NULL,
	`from_user` text NOT NULL,
	`from_ref` text NOT NULL,
	`to_user` text NOT NULL,
	`billing_ref` text NOT NULL,
	`plan` text NOT NULL,
	`price_id` text NOT NULL,
	`starts_at` integer NOT NULL,
	`restore_renewal` integer NOT NULL,
	`state` text DEFAULT 'scheduled' NOT NULL,
	`created_at` integer NOT NULL,
	`settled_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `room_gazette_takeovers_billing_ref_unique` ON `room_gazette_takeovers` (`billing_ref`);--> statement-breakpoint
CREATE UNIQUE INDEX `room_gazette_takeovers_waiting_idx` ON `room_gazette_takeovers` (`household_id`) WHERE "room_gazette_takeovers"."state" = 'scheduled';--> statement-breakpoint
CREATE INDEX `room_gazette_takeovers_family_idx` ON `room_gazette_takeovers` (`family_id`,`state`);--> statement-breakpoint
CREATE INDEX `room_gazette_takeovers_from_ref_idx` ON `room_gazette_takeovers` (`from_ref`);