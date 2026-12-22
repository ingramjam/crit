ALTER TABLE votes ADD COLUMN slot integer NOT NULL DEFAULT 0;

WITH ranked_votes AS (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY drop_id, voter_member_id
    ORDER BY created_at, id
  ) - 1 AS slot
  FROM votes
)
UPDATE votes AS target
SET slot = ranked_votes.slot
FROM ranked_votes
WHERE target.id = ranked_votes.id;

CREATE UNIQUE INDEX votes_drop_id_voter_member_id_slot_key
  ON votes (drop_id, voter_member_id, slot);
