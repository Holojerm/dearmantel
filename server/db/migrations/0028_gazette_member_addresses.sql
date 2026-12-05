-- The gazette by post goes to a member's own saved address, not to an address
-- typed per household (owner, 2026-12-05). Expand only: the old address
-- columns stay, blank, until norandel, which shares this database, runs the
-- code that stopped reading them.
ALTER TABLE `print_orders` ADD `recipient_id` text;--> statement-breakpoint
CREATE INDEX `print_orders_recipient_idx` ON `print_orders` (`recipient_id`);--> statement-breakpoint
ALTER TABLE `room_gazette_households` ADD `for_user` text;--> statement-breakpoint
CREATE INDEX `room_gazette_households_for_idx` ON `room_gazette_households` (`for_user`);--> statement-breakpoint
-- A household from before was paid for by one person to an address Stripe
-- took: it is taken to be for its payer, and the address, which nobody saved
-- as their own, is not kept.
UPDATE `room_gazette_households` SET `for_user` = `paid_by` WHERE `for_user` IS NULL;--> statement-breakpoint
UPDATE `room_gazette_households` SET `recipient` = '', `line1` = '', `line2` = NULL, `city` = '', `region` = NULL, `postal_code` = '', `country` = '';--> statement-breakpoint
-- Orders pointed at typed household addresses, which go.
UPDATE `print_orders` SET `household_id` = NULL;--> statement-breakpoint
DELETE FROM `print_addresses` WHERE `kind` = 'household';--> statement-breakpoint
-- One address a person. There should be one already; keep the newest if not.
DELETE FROM `print_addresses` WHERE `kind` = 'return' AND EXISTS (SELECT 1 FROM `print_addresses` AS `newer` WHERE `newer`.`kind` = 'return' AND `newer`.`user_id` = `print_addresses`.`user_id` AND (`newer`.`updated_at` > `print_addresses`.`updated_at` OR (`newer`.`updated_at` = `print_addresses`.`updated_at` AND `newer`.`id` > `print_addresses`.`id`)));--> statement-breakpoint
CREATE UNIQUE INDEX `print_addresses_person_idx` ON `print_addresses` (`user_id`) WHERE "print_addresses"."kind" = 'return';
