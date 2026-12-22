-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('ACTIVE', 'INVITED', 'WAITLISTED', 'BOUNCED', 'UNSUBSCRIBED', 'REVOKED');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('MEMBER', 'OWNER', 'CURATOR', 'MODERATOR');

-- CreateEnum
CREATE TYPE "DropStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'ACTIVE', 'VOTING', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SkinTheme" AS ENUM ('obsidian', 'xerox', 'swiss');

-- CreateTable
CREATE TABLE "members" (
    "member_number" SERIAL NOT NULL,
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passphrase_hash" TEXT,
    "name" TEXT,
    "status" "MemberStatus" NOT NULL DEFAULT 'INVITED',
    "cohort_tags" JSONB NOT NULL DEFAULT '[]',
    "role" "Role" NOT NULL DEFAULT 'MEMBER',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "members_pkey" PRIMARY KEY ("member_number")
);

-- CreateTable
CREATE TABLE "suppression_list" (
    "email" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppression_list_pkey" PRIMARY KEY ("email")
);

-- CreateTable
CREATE TABLE "invites" (
    "id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "member_id" TEXT,
    "max_uses" INTEGER NOT NULL DEFAULT 1,
    "uses_count" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drops" (
    "id" TEXT NOT NULL,
    "drop_number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "skin_theme" "SkinTheme" NOT NULL DEFAULT 'obsidian',
    "ref_images_json" JSONB NOT NULL,
    "status" "DropStatus" NOT NULL DEFAULT 'DRAFT',
    "open_at" TIMESTAMP(3) NOT NULL,
    "voting_open_at" TIMESTAMP(3) NOT NULL,
    "reveal_at" TIMESTAMP(3) NOT NULL,
    "purge_non_winners" BOOLEAN NOT NULL DEFAULT false,
    "lockout_paused" BOOLEAN NOT NULL DEFAULT false,
    "winning_entry_id" TEXT,

    CONSTRAINT "drops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sprint_sessions" (
    "id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "drop_id" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "sprint_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" TEXT NOT NULL,
    "drop_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "file_url" TEXT NOT NULL,
    "reference_note" TEXT NOT NULL,
    "tags" JSONB NOT NULL DEFAULT '[]',
    "is_disqualified" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "votes" (
    "id" TEXT NOT NULL,
    "drop_id" TEXT NOT NULL,
    "voter_member_id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "slot" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "votes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "metadata_json" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "members_id_key" ON "members"("id");

-- CreateIndex
CREATE UNIQUE INDEX "members_email_key" ON "members"("email");

-- CreateIndex
CREATE UNIQUE INDEX "members_passphrase_hash_key" ON "members"("passphrase_hash");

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

-- CreateIndex
CREATE UNIQUE INDEX "votes_drop_id_voter_member_id_slot_key" ON "votes"("drop_id", "voter_member_id", "slot");

-- AddForeignKey
ALTER TABLE "invites" ADD CONSTRAINT "invites_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drops" ADD CONSTRAINT "drops_winning_entry_id_fkey" FOREIGN KEY ("winning_entry_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_sessions" ADD CONSTRAINT "sprint_sessions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprint_sessions" ADD CONSTRAINT "sprint_sessions_drop_id_fkey" FOREIGN KEY ("drop_id") REFERENCES "drops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_drop_id_fkey" FOREIGN KEY ("drop_id") REFERENCES "drops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votes" ADD CONSTRAINT "votes_drop_id_fkey" FOREIGN KEY ("drop_id") REFERENCES "drops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votes" ADD CONSTRAINT "votes_voter_member_id_fkey" FOREIGN KEY ("voter_member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "votes" ADD CONSTRAINT "votes_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
