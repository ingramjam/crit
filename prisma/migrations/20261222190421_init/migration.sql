-- CreateTable
CREATE TABLE "members" (
    "member_number" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'INVITED',
    "cohort_tags" JSONB NOT NULL DEFAULT [],
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "suppression_list" (
    "email" TEXT NOT NULL PRIMARY KEY,
    "reason" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "invites" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token_hash" TEXT NOT NULL,
    "member_id" TEXT,
    "max_uses" INTEGER NOT NULL DEFAULT 1,
    "uses_count" INTEGER NOT NULL DEFAULT 0,
    "expires_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invites_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "drops" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "drop_number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "skin_theme" TEXT NOT NULL DEFAULT 'obsidian',
    "ref_images_json" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "open_at" DATETIME NOT NULL,
    "voting_open_at" DATETIME NOT NULL,
    "reveal_at" DATETIME NOT NULL,
    "purge_non_winners" BOOLEAN NOT NULL DEFAULT false,
    "winning_entry_id" TEXT,
    CONSTRAINT "drops_winning_entry_id_fkey" FOREIGN KEY ("winning_entry_id") REFERENCES "submissions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "sprint_sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "member_id" TEXT NOT NULL,
    "drop_id" TEXT NOT NULL,
    "started_at" DATETIME NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "completed_at" DATETIME,
    CONSTRAINT "sprint_sessions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sprint_sessions_drop_id_fkey" FOREIGN KEY ("drop_id") REFERENCES "drops" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "drop_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "file_url" TEXT NOT NULL,
    "reference_note" TEXT NOT NULL,
    "tags" JSONB NOT NULL DEFAULT [],
    "is_disqualified" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "submissions_drop_id_fkey" FOREIGN KEY ("drop_id") REFERENCES "drops" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "submissions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "votes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "drop_id" TEXT NOT NULL,
    "voter_member_id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "votes_drop_id_fkey" FOREIGN KEY ("drop_id") REFERENCES "drops" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "votes_voter_member_id_fkey" FOREIGN KEY ("voter_member_id") REFERENCES "members" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "votes_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actor_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "metadata_json" JSONB NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "members" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "members_id_key" ON "members"("id");

-- CreateIndex
CREATE UNIQUE INDEX "members_email_key" ON "members"("email");

-- CreateIndex
CREATE UNIQUE INDEX "invites_token_hash_key" ON "invites"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "drops_drop_number_key" ON "drops"("drop_number");

-- CreateIndex
CREATE UNIQUE INDEX "drops_winning_entry_id_key" ON "drops"("winning_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "sprint_sessions_member_id_drop_id_key" ON "sprint_sessions"("member_id", "drop_id");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_drop_id_member_id_key" ON "submissions"("drop_id", "member_id");

-- CreateIndex
CREATE INDEX "votes_drop_id_idx" ON "votes"("drop_id");

-- CreateIndex
CREATE UNIQUE INDEX "votes_voter_member_id_submission_id_key" ON "votes"("voter_member_id", "submission_id");
