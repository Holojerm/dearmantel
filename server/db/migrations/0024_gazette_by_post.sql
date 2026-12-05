CREATE TABLE `billing_events` (
	`event_id` text PRIMARY KEY NOT NULL,
	`event_type` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`received_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `billing_events_received_at_idx` ON `billing_events` (`received_at`);--> statement-breakpoint
CREATE TABLE `entitlements` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider_customer_id` text,
	`billing_ref` text NOT NULL,
	`product_key` text DEFAULT 'default' NOT NULL,
	`status` text NOT NULL,
	`current_period_end` integer,
	`period_start` integer,
	`scheduled_change_action` text,
	`scheduled_change_at` integer,
	`earned_from_ref` text,
	`restore_period_end` integer,
	`first_transaction_id` text,
	`last_event_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entitlements_billing_ref_unique` ON `entitlements` (`billing_ref`);--> statement-breakpoint
CREATE INDEX `entitlements_user_id_idx` ON `entitlements` (`user_id`);--> statement-breakpoint
CREATE TABLE `room_gazette_households` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`paid_by` text NOT NULL,
	`billing_ref` text NOT NULL,
	`recipient` text NOT NULL,
	`line1` text NOT NULL,
	`line2` text,
	`city` text NOT NULL,
	`region` text,
	`postal_code` text NOT NULL,
	`country` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `room_gazette_households_billing_ref_unique` ON `room_gazette_households` (`billing_ref`);--> statement-breakpoint
CREATE INDEX `room_gazette_households_family_idx` ON `room_gazette_households` (`family_id`);--> statement-breakpoint
CREATE INDEX `room_gazette_households_payer_idx` ON `room_gazette_households` (`paid_by`);