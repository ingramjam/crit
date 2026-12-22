import { DropStatus, Prisma, SkinTheme } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getReferences } from "@/lib/current-drop";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";

type DropInput = {
  dropNumber: number;
  title: string;
  skinTheme: SkinTheme;
  refs: Array<{ url: string; label: string; attribution: string }>;
  openAt: Date;
  votingOpenAt: Date;
  revealAt: Date;
  purgeNonWinners: boolean;
};

function parseDrop(input: unknown): DropInput | null {
  if (!input || typeof input !== "object") return null;
  const body = input as Record<string, unknown>;
  if (!Number.isInteger(body.dropNumber) || Number(body.dropNumber) < 1 || Number(body.dropNumber) > 9999 ||
      typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 120 ||
      !Object.values(SkinTheme).includes(body.skinTheme as SkinTheme) ||
      !Array.isArray(body.refs) || body.refs.length !== 3 ||
      (body.purgeNonWinners !== undefined && typeof body.purgeNonWinners !== "boolean")) return null;
  const dates = [body.openAt, body.votingOpenAt, body.revealAt].map((value) => typeof value === "string" ? new Date(value) : new Date(Number.NaN));
  if (dates.some((date) => Number.isNaN(date.getTime())) || dates[0] >= dates[1] || dates[1] >= dates[2]) return null;
  let refs: DropInput["refs"];
  try {
    refs = getReferences(body.refs, Number(body.dropNumber));
  } catch {
    return null;
  }
  if (refs.some((ref) => ref.label.length > 50 || ref.attribution.length > 100)) return null;
  return {
    dropNumber: Number(body.dropNumber),
    title: body.title.trim(),
    skinTheme: body.skinTheme as SkinTheme,
    refs,
    openAt: dates[0],
    votingOpenAt: dates[1],
    revealAt: dates[2],
    purgeNonWinners: body.purgeNonWinners === true,
  };
}

function statusForSchedule(drop: DropInput, now = new Date()): DropStatus {
  if (drop.revealAt <= now) return "ARCHIVED";
  if (drop.votingOpenAt <= now) return "VOTING";
  if (drop.openAt <= now) return "ACTIVE";
  return "SCHEDULED";
}

export async function GET() {
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    await requireAdminSession();
    const drops = await db.drop.findMany({
      orderBy: { dropNumber: "desc" },
      include: { _count: { select: { sessions: true, submissions: true, votes: true } } },
    });
    return NextResponse.json({ drops });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    console.error("Drop list could not be loaded:", error);
    return NextResponse.json({ error: "Drop list could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    const actor = await requireAdminSession(["OWNER", "CURATOR"]);
    const input: unknown = await request.json().catch(() => null);
    const data = parseDrop(input);
    if (!data) return NextResponse.json({ error: "Drop fields, three local references, skin, or timestamp ordering are invalid." }, { status: 400 });
    const status = statusForSchedule(data);
    const drop = await db.$transaction(async (tx) => {
      const overlap = await tx.drop.findFirst({
        where: {
          status: { not: "DRAFT" },
          openAt: { lt: data.votingOpenAt },
          votingOpenAt: { gt: data.openAt },
        },
        select: { dropNumber: true },
      });
      if (overlap) throw new Error("DROP_WINDOW_OVERLAP");
      const created = await tx.drop.create({
        data: {
          dropNumber: data.dropNumber,
          title: data.title,
          skinTheme: data.skinTheme,
          refImages: data.refs satisfies Prisma.InputJsonArray,
          status,
          openAt: data.openAt,
          votingOpenAt: data.votingOpenAt,
          revealAt: data.revealAt,
          purgeNonWinners: data.purgeNonWinners,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "drop_created",
          metadata: { dropNumber: data.dropNumber, skinTheme: data.skinTheme, status } satisfies Prisma.InputJsonObject,
        },
      });
      return created;
    });
    return NextResponse.json({ drop }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    if (error instanceof Error && error.message === "DROP_WINDOW_OVERLAP") return NextResponse.json({ error: "Drop submission windows cannot overlap. Schedule this drop after the previous submission window." }, { status: 409 });
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") return NextResponse.json({ error: "That drop number already exists." }, { status: 409 });
    console.error("Drop could not be created:", error);
    return NextResponse.json({ error: "Drop could not be created." }, { status: 500 });
  }
}
