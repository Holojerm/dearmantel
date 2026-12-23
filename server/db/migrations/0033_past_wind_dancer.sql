CREATE TABLE `story_answers` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`family_id` text NOT NULL,
	`question_id` text,
	`question` text,
	`kind` text NOT NULL,
	`how` text NOT NULL,
	`recorded_by` text,
	`device_key` text,
	`code` text,
	`agreed_at` integer,
	`state` text NOT NULL,
	`given_at` integer,
	`told_on` text NOT NULL,
	`seconds` integer DEFAULT 0 NOT NULL,
	`page_key` text,
	`page_width` integer,
	`page_height` integer,
	`away_by` text,
	`away_by_teller` integer DEFAULT false NOT NULL,
	`away_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `story_answers_book_idx` ON `story_answers` (`book_id`,`state`,`told_on`);--> statement-breakpoint
CREATE INDEX `story_answers_state_idx` ON `story_answers` (`state`,`created_at`);--> statement-breakpoint
CREATE INDEX `story_answers_recorded_idx` ON `story_answers` (`recorded_by`);--> statement-breakpoint
CREATE INDEX `story_answers_device_idx` ON `story_answers` (`device_key`);--> statement-breakpoint
CREATE TABLE `story_books` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`teller_id` text NOT NULL,
	`name` text NOT NULL,
	`caretaker_id` text,
	`code` text,
	`care` text NOT NULL,
	`asking` integer DEFAULT true NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`dedication` text DEFAULT '' NOT NULL,
	`plan` text,
	`nobody_since` integer,
	`looked_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `story_books_code_unique` ON `story_books` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `story_books_teller_idx` ON `story_books` (`family_id`,`teller_id`);--> statement-breakpoint
CREATE INDEX `story_books_teller_only_idx` ON `story_books` (`teller_id`);--> statement-breakpoint
CREATE INDEX `story_books_caretaker_idx` ON `story_books` (`caretaker_id`);--> statement-breakpoint
CREATE INDEX `story_books_looked_idx` ON `story_books` (`looked_at`);--> statement-breakpoint
CREATE TABLE `story_editions` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`family_id` text NOT NULL,
	`made_by` text,
	`pages` integer NOT NULL,
	`problems` text NOT NULL,
	`inside_key` text NOT NULL,
	`cover_key` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `story_editions_book_idx` ON `story_editions` (`book_id`);--> statement-breakpoint
CREATE INDEX `story_editions_created_idx` ON `story_editions` (`created_at`);--> statement-breakpoint
CREATE TABLE `story_parts` (
	`id` text PRIMARY KEY NOT NULL,
	`answer_id` text NOT NULL,
	`family_id` text NOT NULL,
	`position` integer NOT NULL,
	`type` text NOT NULL,
	`pieces` integer DEFAULT 0 NOT NULL,
	`bytes` integer DEFAULT 0 NOT NULL,
	`seconds` integer DEFAULT 0 NOT NULL,
	`heard` integer DEFAULT true NOT NULL,
	`storage_key` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `story_parts_answer_idx` ON `story_parts` (`answer_id`,`position`);--> statement-breakpoint
CREATE TABLE `story_questions` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`family_id` text NOT NULL,
	`position` integer NOT NULL,
	`library_id` text,
	`text` text NOT NULL,
	`help` text,
	`asked_by` text,
	`printed_in` text,
	`declined_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `story_questions_book_idx` ON `story_questions` (`book_id`,`position`);--> statement-breakpoint
CREATE INDEX `story_questions_asked_by_idx` ON `story_questions` (`asked_by`);--> statement-breakpoint
CREATE UNIQUE INDEX `story_questions_month_idx` ON `story_questions` (`book_id`,`printed_in`);--> statement-breakpoint
CREATE UNIQUE INDEX `story_questions_library_idx` ON `story_questions` (`book_id`,`library_id`);--> statement-breakpoint
CREATE TABLE `story_words` (
	`id` text PRIMARY KEY NOT NULL,
	`answer_id` text NOT NULL,
	`family_id` text NOT NULL,
	`version` integer NOT NULL,
	`sentences` text NOT NULL,
	`source` text NOT NULL,
	`by_user` text,
	`by_teller` integer DEFAULT false NOT NULL,
	`checked_at` integer,
	`checked_by` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `story_words_version_idx` ON `story_words` (`answer_id`,`version`);--> statement-breakpoint
CREATE INDEX `story_words_by_idx` ON `story_words` (`by_user`);