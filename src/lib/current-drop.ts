import "server-only";
import { db } from "@/lib/db";

export async function getCurrentDrop() {
  const now = new Date();
  const active = await db.drop.findFirst({
    where: {
      status: { notIn: ["DRAFT", "ARCHIVED"] },
      openAt: { lte: now },
      votingOpenAt: { gt: now },
    },
    orderBy: { dropNumber: "desc" },
  });
  if (active) return { ...active, status: getEffectiveDropStatus(active, now) };
  const upcoming = await db.drop.findFirst({
    where: { status: { notIn: ["DRAFT", "ARCHIVED"] }, openAt: { gt: now } },
    orderBy: [{ openAt: "asc" }, { dropNumber: "asc" }],
  });
  if (upcoming) return upcoming;
  const latest = await db.drop.findFirst({
    where: { status: { not: "DRAFT" }, openAt: { lte: now } },
    orderBy: { dropNumber: "desc" },
  });
  return latest ? { ...latest, status: getEffectiveDropStatus(latest, now) } : null;
}

export async function getActiveSprintDrop() {
  const now = new Date();
  const drop = await db.drop.findFirst({
    where: {
      status: { notIn: ["DRAFT", "ARCHIVED"] },
      openAt: { lte: now },
      votingOpenAt: { gt: now },
    },
    orderBy: { dropNumber: "desc" },
  });
  return drop ? { ...drop, status: getEffectiveDropStatus(drop, now) } : null;
}

export async function getOpenBallotDrops() {
  const now = new Date();
  return db.drop.findMany({
    where: {
      status: { notIn: ["DRAFT", "ARCHIVED"] },
      votingOpenAt: { lte: now },
      revealAt: { gt: now },
    },
    orderBy: { dropNumber: "desc" },
  });
}

export function getEffectiveDropStatus(drop: { status: string; openAt: Date; votingOpenAt: Date; revealAt: Date }, now = new Date()) {
  if (drop.status === "ARCHIVED") return "ARCHIVED" as const;
  return drop.revealAt <= now
    ? "ARCHIVED"
    : drop.votingOpenAt <= now
      ? "VOTING"
      : drop.openAt <= now
        ? "ACTIVE"
        : "SCHEDULED";
}

export type ReferenceImage = { url: string; label: string; attribution: string; storageKey?: string };

export function getReferences(value: unknown, expectedDropNumber?: number): ReferenceImage[] {
  if (!Array.isArray(value) || value.length !== 3) throw new Error("Drop references are invalid.");
  return value.map((item, index) => {
    if (!item || typeof item !== "object") throw new Error("Drop reference is invalid.");
    const ref = item as Record<string, unknown>;
    if (typeof ref.url !== "string" ||
        (!/^\/references\/[a-z0-9-]+\.svg$/i.test(ref.url) && !/^\/api\/references\/\d{1,4}\/[0-2]$/.test(ref.url)) ||
        (expectedDropNumber !== undefined && ref.url.startsWith("/api/references/") &&
          ref.url !== `/api/references/${expectedDropNumber}/${index}`) ||
        (ref.url.startsWith("/api/references/") && ref.storageKey === undefined) ||
        (ref.storageKey !== undefined && !ref.url.startsWith("/api/references/")) ||
        typeof ref.label !== "string" || typeof ref.attribution !== "string") {
      throw new Error("Drop reference is invalid.");
    }
    const validLegacyKey = typeof ref.storageKey === "string" &&
      /^\d{1,4}\/[\da-f-]{36}\.(png|jpe?g|webp)$/i.test(ref.storageKey);
    const validSlotKey = typeof ref.storageKey === "string" &&
      /^\d{1,4}\/[0-2]\/[\da-f-]{36}\.(png|jpe?g|webp)$/i.test(ref.storageKey);
    const expectedKey = typeof ref.storageKey === "string" &&
      ref.storageKey.startsWith(`${expectedDropNumber}/${index}/`);
    const expectedLegacyKey = typeof ref.storageKey === "string" &&
      ref.storageKey.startsWith(`${expectedDropNumber}/`) &&
      !new RegExp(`^${expectedDropNumber}/[0-2]/`).test(ref.storageKey);
    if (ref.storageKey !== undefined &&
        (typeof ref.storageKey !== "string" || (!validLegacyKey && !validSlotKey) ||
          (expectedDropNumber !== undefined && !expectedKey && !expectedLegacyKey))) {
      throw new Error("Drop reference storage key is invalid.");
    }
    return {
      url: ref.url,
      label: ref.label,
      attribution: ref.attribution,
      ...(typeof ref.storageKey === "string" ? { storageKey: ref.storageKey } : {}),
    };
  });
}
