-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_votes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "drop_id" TEXT NOT NULL,
    "voter_member_id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "slot" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "votes_drop_id_fkey" FOREIGN KEY ("drop_id") REFERENCES "drops" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "votes_voter_member_id_fkey" FOREIGN KEY ("voter_member_id") REFERENCES "members" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "votes_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_votes" ("created_at", "drop_id", "id", "submission_id", "voter_member_id") SELECT "created_at", "drop_id", "id", "submission_id", "voter_member_id" FROM "votes";
DROP TABLE "votes";
ALTER TABLE "new_votes" RENAME TO "votes";
CREATE INDEX "votes_drop_id_idx" ON "votes"("drop_id");
CREATE UNIQUE INDEX "votes_voter_member_id_submission_id_key" ON "votes"("voter_member_id", "submission_id");
CREATE UNIQUE INDEX "votes_drop_id_voter_member_id_slot_key" ON "votes"("drop_id", "voter_member_id", "slot");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
