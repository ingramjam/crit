import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getActiveSprintDrop } from "@/lib/current-drop";
import { requireSameOrigin } from "@/lib/http";
import { requireMemberSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const member = await requireMemberSession();
    const now = new Date();
    const drop = await getActiveSprintDrop();
    if (!drop || drop.status !== "ACTIVE" || drop.votingOpenAt.getTime() <= now.getTime() + 15 * 60_000) {
      return NextResponse.json({ error: "No sprint window is open." }, { status: 409 });
    }

    const existing = await db.sprintSession.findUnique({
      where: { memberId_dropId: { memberId: member.id, dropId: drop.id } },
    });
    if (existing) return NextResponse.json({ expiresAt: existing.expiresAt.toISOString() });

    let session;
    try {
      session = await db.sprintSession.create({
        data: {
          memberId: member.id,
          dropId: drop.id,
          startedAt: now,
          expiresAt: new Date(now.getTime() + 15 * 60_000),
        },
      });
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === "P2002")) throw error;
      session = await db.sprintSession.findUniqueOrThrow({
        where: { memberId_dropId: { memberId: member.id, dropId: drop.id } },
      });
    }
    return NextResponse.json({ expiresAt: session.expiresAt.toISOString() });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Access required." }, { status: 401 });
    }
    console.error("Could not start sprint:", error);
    return NextResponse.json({ error: "Sprint could not be started." }, { status: 500 });
  }
}
