-- Goals live on their own page (D-233). The cards they had made go, unless
-- someone wrote on them; the cards they were made from leave the board.
UPDATE `board_card` SET `archived_at` = -1 WHERE `id` IN (SELECT `card_id` FROM `goal` WHERE `made_card` = true AND `card_id` IS NOT NULL) AND `id` NOT IN (SELECT `card_id` FROM `card_activity` WHERE `kind` = 'comment');--> statement-breakpoint
UPDATE `goal` SET `card_id` = NULL WHERE `card_id` IN (SELECT `id` FROM `board_card` WHERE `archived_at` = -1);--> statement-breakpoint
DELETE FROM `board_card` WHERE `archived_at` = -1;--> statement-breakpoint
UPDATE `board_card` SET `archived_at` = CAST(unixepoch() AS INTEGER) * 1000 WHERE `archived_at` IS NULL AND `id` IN (SELECT `card_id` FROM `goal` WHERE `card_id` IS NOT NULL AND `parent_id` IS NULL AND `status` NOT IN ('refused', 'stopped'));--> statement-breakpoint
ALTER TABLE `goal` DROP COLUMN `made_card`;
