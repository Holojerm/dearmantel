CREATE TABLE `print_addresses` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`family_id` text,
	`name` text NOT NULL,
	`line1` text NOT NULL,
	`line2` text,
	`city` text NOT NULL,
	`state` text NOT NULL,
	`zip` text NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `print_addresses_user_idx` ON `print_addresses` (`user_id`,`kind`);--> statement-breakpoint
CREATE TABLE `print_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`issue_id` text NOT NULL,
	`user_id` text,
	`household_id` text,
	`address_key` text,
	`proof_key` text,
	`page_count` integer NOT NULL,
	`status` text NOT NULL,
	`provider` text NOT NULL,
	`provider_id` text,
	`live` integer DEFAULT false NOT NULL,
	`sent_at` integer,
	`stoppable_until` integer,
	`expected_on` text,
	`posted_at` integer,
	`checked_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `print_orders_family_idx` ON `print_orders` (`family_id`,`issue_id`);--> statement-breakpoint
CREATE INDEX `print_orders_user_idx` ON `print_orders` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `print_orders_once_idx` ON `print_orders` (`family_id`,`issue_id`,`address_key`);