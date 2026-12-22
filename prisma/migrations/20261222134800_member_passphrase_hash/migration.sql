ALTER TABLE "members" ADD COLUMN "passphrase_hash" TEXT;

CREATE UNIQUE INDEX "members_passphrase_hash_key" ON "members"("passphrase_hash");
