UPDATE `memory`
SET `travels` = 1
WHERE `travels` = 0
	AND `room_id` IS NULL
	AND `owner_member_id` IN (
		SELECT `member`.`id`
		FROM `member`
		INNER JOIN `agent` ON `agent`.`id` = `member`.`agent_id`
		WHERE `agent`.`owner_user_id` IS NOT NULL
			AND `member`.`workspace_id` = `agent`.`workspace_id`
	)
	AND EXISTS (
		SELECT 1
		FROM `thread`
		INNER JOIN `channel` ON `channel`.`id` = `thread`.`channel_id`
		WHERE `thread`.`id` = `memory`.`source_thread_id`
			AND `channel`.`kind` = 'dm'
			AND `channel`.`principal_agent_member_id` = `memory`.`owner_member_id`
			AND `thread`.`workflow_run_id` IS NULL
	);
