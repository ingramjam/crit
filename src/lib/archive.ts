import "server-only";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { removePrivateObject } from "@/lib/storage";

export async function finalizeDrop(dropId: string, now = new Date()) {
  const result = await db.$transaction(async (tx) => {
    const drop = await tx.drop.findUnique({ where: { id: dropId } });
    if (!drop) throw new Error("DROP_NOT_FOUND");
    if (drop.revealAt > now) throw new Error("REVEAL_NOT_OPEN");
    let winnerId = drop.winningEntryId;

    if (!winnerId) {
      const entries = await tx.submission.findMany({
        where: { dropId, isDisqualified: false },
        select: { id: true, createdAt: true },
      });
      const tally = await tx.vote.groupBy({
        by: ["submissionId"],
        where: { dropId, submission: { isDisqualified: false } },
        _count: { _all: true },
      });
      const voteCounts = new Map(tally.map((row) => [row.submissionId, row._count._all]));
      entries.sort((left, right) =>
        (voteCounts.get(right.id) ?? 0) - (voteCounts.get(left.id) ?? 0) ||
        left.createdAt.getTime() - right.createdAt.getTime() ||
        left.id.localeCompare(right.id),
      );
      winnerId = entries[0]?.id ?? null;
    }

    await tx.drop.update({
      where: { id: dropId },
      data: { status: "ARCHIVED", winningEntryId: winnerId },
    });

    let filesToPurge: string[] = [];
    if (drop.purgeNonWinners) {
      const nonWinners = await tx.submission.findMany({
        where: winnerId ? { dropId, id: { not: winnerId } } : { dropId },
        select: { fileUrl: true },
      });
      filesToPurge = nonWinners.map(({ fileUrl }) => fileUrl);
      for (const fileUrl of filesToPurge) {
        const validKey = /^artwork\/[\da-f-]{36}\/[\da-f-]{36}\/[\da-f-]{36}\.(png|jpe?g|webp|pdf|zip)$/i.test(fileUrl);
        const legacyLocalKey = isLocalDevMode() && /^[\da-f-]{36}\.(png|jpe?g|webp|pdf|zip)$/i.test(fileUrl);
        if (!validKey && !legacyLocalKey) {
          throw new Error("Stored artwork path is invalid.");
        }
      }
      if (winnerId) {
        await tx.vote.deleteMany({ where: { dropId, submissionId: { not: winnerId } } });
        await tx.submission.deleteMany({ where: { dropId, id: { not: winnerId } } });
      } else {
        await tx.vote.deleteMany({ where: { dropId } });
        await tx.submission.deleteMany({ where: { dropId } });
      }
    }
    return { winnerId, filesToPurge };
  });
  for (const fileUrl of result.filesToPurge) await removePrivateObject(fileUrl);
  return result.winnerId;
}
