-- Old cached entities have no confirmation status. Rebuild on demand.
DELETE FROM card_entities;
