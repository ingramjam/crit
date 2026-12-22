import { DropStatus, Prisma, SkinTheme } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getReferences } from "@/lib/current-drop";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ dropNumber: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    const actor = await requireAdminSession(["OWNER", "CURATOR"]);
    const { dropNumber: rawNumber } = await params;
    if (!/^\d{1,4}$/.test(rawNumber)) return NextResponse.json({ error: "Drop not found." }, { status: 404 });
    const dropNumber = Number(rawNumber);
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return NextResponse.json({ error: "Invalid drop edit." }, { status: 400 });
    const body = input as Record<string, unknown>;
    const title = body.title;
    const skinTheme = body.skinTheme;
    const dates = [body.openAt, body.votingOpenAt, body.revealAt].map((value) => typeof value === "string" ? new Date(value) : new Date(Number.NaN));
    let refs;
    try { refs = getReferences(body.refs, dropNumber); } catch { refs = null; }
    if (typeof title !== "string" || !title.trim() || title.trim().length > 120 ||
        !Object.values(SkinTheme).includes(skinTheme as SkinTheme) ||
        !refs || refs.some((ref) => ref.label.length > 50 || ref.attribution.length > 100) ||
        dates.some((date) => Number.isNaN(date.getTime())) || dates[0] >= dates[1] || dates[1] >= dates[2] ||
        (body.purgeNonWinners !== undefined && typeof body.purgeNonWinners !== "boolean")) {
      return NextResponse.json({ error: "Drop fields, three local references, skin, or timestamp ordering are invalid." }, { status: 400 });
    }

    const updated = await db.$transaction(async (tx) => {
      const current = await tx.drop.findUnique({ where: { dropNumber } });
      if (!current) return null;
      if (await tx.sprintSession.count({ where: { dropId: current.id } })) throw new Error("DROP_ALREADY_STARTED");
      const overlap = await tx.drop.findFirst({
        where: {
          id: { not: current.id },
          status: { not: "DRAFT" },
          openAt: { lt: dates[1] },
          votingOpenAt: { gt: dates[0] },
        },
        select: { dropNumber: true },
      });
      if (overlap) throw new Error("DROP_WINDOW_OVERLAP");
      const status: DropStatus = dates[2] <= new Date() ? "ARCHIVED" : dates[1] <= new Date() ? "VOTING" : dates[0] <= new Date() ? "ACTIVE" : "SCHEDULED";
      const result = await tx.drop.update({
        where: { id: current.id },
        data: {
          title: title.trim(),
          skinTheme: skinTheme as SkinTheme,
          refImages: refs satisfies Prisma.InputJsonArray,
          openAt: dates[0],
          votingOpenAt: dates[1],
          revealAt: dates[2],
          purgeNonWinners: body.purgeNonWinners === true,
          status,
        },
      });
      await tx.auditLog.create({
        data: { actorId: actor.id, action: "drop_updated", metadata: { dropNumber, status } satisfies Prisma.InputJsonObject },
      });
      return result;
    });
    if (!updated) return NextResponse.json({ error: "Drop not found." }, { status: 404 });
    return NextResponse.json({ drop: updated });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    if (error instanceof Error && error.message === "DROP_ALREADY_STARTED") return NextResponse.json({ error: "Drop cannot be edited after a sprint begins." }, { status: 409 });
    if (error instanceof Error && error.message === "DROP_WINDOW_OVERLAP") return NextResponse.json({ error: "Drop submission windows cannot overlap." }, { status: 409 });
    console.error("Drop update failed:", error);
    return NextResponse.json({ error: "Drop could not be updated." }, { status: 500 });
  }
}
