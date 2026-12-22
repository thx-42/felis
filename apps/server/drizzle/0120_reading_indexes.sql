CREATE INDEX `card_fact_card` ON `card_fact` (`card_id`);--> statement-breakpoint
CREATE INDEX `document_relation_path` ON `document_relation` (`library_key`,`path`);--> statement-breakpoint
CREATE INDEX `document_relation_fact` ON `document_relation` (`fact_id`);--> statement-breakpoint
CREATE INDEX `follow_up_doc` ON `follow_up` (`library_key`,`doc_path`);--> statement-breakpoint
CREATE INDEX `person_question_card` ON `person_question` (`card_id`);
