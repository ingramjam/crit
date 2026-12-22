import { createClient } from "@supabase/supabase-js";
import { PrismaClient } from "@prisma/client";
import { hashPassphrase } from "../src/lib/credentials";

const STORAGE_BUCKET = "crit-vault-assets";
const FILE_LIMIT = 25 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf", "application/zip", "application/x-zip-compressed"];

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be configured for the staging deployment.`);
  return value;
}

async function configureStorage() {
  const url = required("SUPABASE_URL");
  const serviceKey = required("SUPABASE_SERVICE_ROLE_KEY");
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== url) {
    throw new Error("SUPABASE_URL and NEXT_PUBLIC_SUPABASE_URL must identify the same project.");
  }
  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: buckets, error: listError } = await supabase.storage.listBuckets();
  if (listError) throw listError;
  const bucket = buckets.find((item) => item.name === STORAGE_BUCKET);
  if (!bucket) {
    const { error } = await supabase.storage.createBucket(STORAGE_BUCKET, {
      public: false,
      fileSizeLimit: FILE_LIMIT,
      allowedMimeTypes: ALLOWED_MIME_TYPES,
    });
    if (error) throw error;
    return;
  }
  const allowedTypesMatch = bucket.allowed_mime_types?.length === ALLOWED_MIME_TYPES.length &&
    ALLOWED_MIME_TYPES.every((type) => bucket.allowed_mime_types?.includes(type));
  if (bucket.public || bucket.file_size_limit !== FILE_LIMIT || !allowedTypesMatch) {
    const { error } = await supabase.storage.updateBucket(STORAGE_BUCKET, {
      public: false,
      fileSizeLimit: FILE_LIMIT,
      allowedMimeTypes: ALLOWED_MIME_TYPES,
    });
    if (error) throw error;
  }
}

async function main() {
  const directUrl = required("DIRECT_URL");
  const directHost = new URL(directUrl).hostname;
  if (!directHost.endsWith(".supabase.com") && !directHost.endsWith(".supabase.co")) {
    throw new Error("Staging bootstrap is restricted to a Supabase PostgreSQL database.");
  }
  await configureStorage();

  const db = new PrismaClient();
  try {
    let createdOwner = false;
    let initialDropCreated = false;
    await db.$transaction(async (tx) => {
      let owner = await tx.member.findFirst({ where: { role: "OWNER" }, select: { id: true } });
      if (!owner) {
        const email = required("BOOTSTRAP_ADMIN_EMAIL").toLowerCase();
        const passphrase = required("BOOTSTRAP_ADMIN_PASSPHRASE");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || passphrase.length < 24) {
          throw new Error("Use a valid bootstrap email and a passphrase of at least 24 characters.");
        }
        const existingMember = await tx.member.findUnique({ where: { email } });
        if (existingMember && existingMember.status !== "INVITED") {
          throw new Error("Bootstrap email already belongs to a non-invited member.");
        }
        owner = existingMember
          ? await tx.member.update({
              where: { email },
              data: { status: "ACTIVE", role: "OWNER", passphraseHash: hashPassphrase(passphrase) },
              select: { id: true },
            })
          : await tx.member.create({
              data: { email, status: "ACTIVE", role: "OWNER", passphraseHash: hashPassphrase(passphrase) },
              select: { id: true },
            });
        createdOwner = true;
      }
      const dropCount = await tx.drop.count();
      if (dropCount === 0) {
        initialDropCreated = true;
        const now = new Date();
        await tx.drop.create({
          data: {
            dropNumber: 1,
            title: "The First Signal",
            skinTheme: "obsidian",
            refImages: [
              { url: "/references/object.svg", label: "OBJECT", attribution: "CRIT placeholder" },
              { url: "/references/texture.svg", label: "TEXTURE", attribution: "CRIT placeholder" },
              { url: "/references/form.svg", label: "FORM", attribution: "CRIT placeholder" },
            ],
            status: "ACTIVE",
            openAt: new Date(now.getTime() - 60_000),
            votingOpenAt: new Date(now.getTime() + 24 * 60 * 60_000),
            revealAt: new Date(now.getTime() + 8 * 24 * 60 * 60_000),
          },
        });
      }
      if (createdOwner) {
        await tx.auditLog.create({
          data: {
            actorId: owner.id,
            action: "staging_bootstrap",
            metadata: { initialDropCreated },
          },
        });
      }
    });
    console.info("Staging bootstrap checks completed.");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Staging bootstrap failed:", error);
  process.exitCode = 1;
});
