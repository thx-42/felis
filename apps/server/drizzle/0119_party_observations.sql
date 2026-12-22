ALTER TABLE `card_fact` ADD COLUMN `human_review` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE `party_observation` (
	`library_key` text NOT NULL,
	`path` text NOT NULL,
	`fact_id` text NOT NULL REFERENCES `card_fact`(`id`) ON DELETE CASCADE,
	`location` text NOT NULL,
	`label` text NOT NULL,
	`confidence` integer NOT NULL,
	`verified` integer NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`library_key`, `path`, `fact_id`),
	FOREIGN KEY(`library_key`, `path`) REFERENCES `document_text`(`library_key`, `path`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `observation_fact` ON `party_observation` (`fact_id`);
--> statement-breakpoint
CREATE TRIGGER `retire_observation` AFTER DELETE ON `party_observation` BEGIN
	DELETE FROM `card_fact`
	WHERE `id` = OLD.`fact_id`
		AND `human_review` = 0
		AND NOT EXISTS (SELECT 1 FROM `party_observation` WHERE `fact_id` = OLD.`fact_id`);
	UPDATE `card_fact`
	SET (`source_doc_path`, `source`, `confidence`, `confirmed`) = (
		SELECT `path`, `label`, `confidence`, `verified`
		FROM `party_observation`
		WHERE `fact_id` = OLD.`fact_id`
		ORDER BY `verified` DESC, `confidence` DESC, `path`
		LIMIT 1
	)
	WHERE `id` = OLD.`fact_id`
		AND `human_review` = 0
		AND `source_doc_path` = OLD.`path`
		AND EXISTS (SELECT 1 FROM `party_observation` WHERE `fact_id` = OLD.`fact_id`);
END;
