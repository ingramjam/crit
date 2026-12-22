import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";

if (process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_DEV_MODE !== "true") {
  throw new Error("Seeding is only available in local development mode.");
}

const db = new PrismaClient();
const refs = [
  { url: "/references/object.svg", label: "OBJECT", attribution: "CRIT placeholder" },
  { url: "/references/texture.svg", label: "TEXTURE", attribution: "CRIT placeholder" },
  { url: "/references/form.svg", label: "FORM", attribution: "CRIT placeholder" },
];

async function main() {
  const members = [];
  for (let index = 0; index < 6; index += 1) {
    members.push(await db.member.upsert({
      where: { email: index === 0 ? "owner@example.test" : `member${index}@example.test` },
      update: {},
      create: {
        email: index === 0 ? "owner@example.test" : `member${index}@example.test`,
        role: index === 0 ? "OWNER" : "MEMBER",
        status: "ACTIVE",
        cohortTags: ["Founders"],
      },
    }));
  }
  const demoTokenHash = createHash("sha256").update("DEMO-INVITE-002").digest("hex");
  await db.invite.upsert({
    where: { tokenHash: demoTokenHash },
    update: {},
    create: {
      tokenHash: demoTokenHash,
      memberId: members[1].id,
      maxUses: 1,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
  });
  const now = Date.now();
  await db.drop.upsert({
    where: { dropNumber: 1 },
    update: {},
    create: {
      dropNumber: 1,
      title: "The First Signal",
      skinTheme: "obsidian",
      refImages: refs,
      status: "ACTIVE",
      openAt: new Date(now - 60_000),
      votingOpenAt: new Date(now + 7 * 86_400_000),
      revealAt: new Date(now + 14 * 86_400_000),
    },
  });
  const archive = await db.drop.upsert({
    where: { dropNumber: 0 },
    update: {},
    create: {
      dropNumber: 0,
      title: "The Prologue",
      skinTheme: "swiss",
      refImages: refs,
      status: "ARCHIVED",
      openAt: new Date(now - 21 * 86_400_000),
      votingOpenAt: new Date(now - 14 * 86_400_000),
      revealAt: new Date(now - 7 * 86_400_000),
    },
  });
  const winner = await db.submission.upsert({
    where: { dropId_memberId: { dropId: archive.id, memberId: members[1].id } },
    update: {},
    create: {
      dropId: archive.id,
      memberId: members[1].id,
      fileUrl: "/references/form.svg",
      referenceNote: "A study in object, texture, and form.",
      tags: ["Abstract"],
    },
  });
  await db.drop.update({ where: { id: archive.id }, data: { winningEntryId: winner.id } });
  console.log("Seed complete: 1 owner, 5 members, 1 active drop, 1 archived drop.");
}

main()
  .catch((error: unknown) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => db.$disconnect());
