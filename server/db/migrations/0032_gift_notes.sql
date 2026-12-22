CREATE TABLE `gift_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`giver_id` text,
	`recipient_id` text,
	`household_id` text,
	`greeting` text DEFAULT '' NOT NULL,
	`words` text DEFAULT '' NOT NULL,
	`signed` text DEFAULT '' NOT NULL,
	`photo_id` text,
	`arrive_by` text,
	`post_on` text,
	`status` text NOT NULL,
	`proof_key` text,
	`read_at` integer,
	`address_key` text,
	`provider` text NOT NULL,
	`provider_id` text,
	`live` integer DEFAULT false NOT NULL,
	`first_tried_at` integer,
	`sent_at` integer,
	`stoppable_until` integer,
	`expected_on` text,
	`posted_at` integer,
	`checked_at` integer,
	`trouble` text,
	`told_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gift_notes_one_idx` ON `gift_notes` (`family_id`,`giver_id`,`recipient_id`);--> statement-breakpoint
CREATE INDEX `gift_notes_place_idx` ON `gift_notes` (`address_key`);--> statement-breakpoint
CREATE INDEX `gift_notes_status_idx` ON `gift_notes` (`status`,`post_on`);--> statement-breakpoint
CREATE INDEX `gift_notes_giver_idx` ON `gift_notes` (`giver_id`);--> statement-breakpoint
CREATE INDEX `gift_notes_recipient_idx` ON `gift_notes` (`recipient_id`);--> statement-breakpoint
CREATE TABLE `post_refusals` (
	`address_key` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `room_post_people` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`name` text NOT NULL,
	`added_by` text,
	`checkout_at` integer,
	`joined_as` text,
	`joined_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `room_post_people_family_idx` ON `room_post_people` (`family_id`);--> statement-breakpoint
CREATE INDEX `room_post_people_added_idx` ON `room_post_people` (`added_by`);