import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { requireMemberSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (process.env.NODE_ENV !== "development" || !isLocalDevMode()) {
    return NextResponse.json({ error: "Timer controls are unavailable." }, { status: 404 });
  }
  try {
    const member = await requireMemberSession();
    const body: unknown = await request.json().catch(() => null);
    const remaining = body && typeof body === "object" && "remaining" in body
      ? (body as { remaining?: unknown }).remaining
      : null;
    if (typeof remaining !== "number" || ![175, 10, 0].includes(remaining)) {
      return NextResponse.json({ error: "Invalid timer value." }, { status: 400 });
    }
    const session = await db.sprintSession.findFirst({
      where: { memberId: member.id },
      orderBy: { startedAt: "desc" },
    });
    if (!session) return NextResponse.json({ error: "No sprint session exists." }, { status: 404 });
    const updated = await db.sprintSession.updateMany({
      where: { id: session.id, completedAt: null },
      data: { expiresAt: new Date(Date.now() + remaining * 1000) },
    });
    if (updated.count !== 1) return NextResponse.json({ error: "Sprint has already ended." }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Access required." }, { status: 401 });
    }
    console.error("Timer control failed:", error);
    return NextResponse.json({ error: "Timer could not be changed." }, { status: 500 });
  }
}
