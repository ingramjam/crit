import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireAdminSession } from "@/lib/session";

export async function GET() {
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    await requireAdminSession();
    const logs = await db.auditLog.findMany({
      take: 200,
      orderBy: { createdAt: "desc" },
      include: { actor: { select: { memberNumber: true } } },
    });
    return NextResponse.json({
      logs: logs.map(({ id, action, metadata, createdAt, actor }) => ({
        id,
        action,
        metadata,
        createdAt: createdAt.toISOString(),
        actorNumber: actor.memberNumber,
      })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    console.error("Audit log could not be loaded:", error);
    return NextResponse.json({ error: "Audit log could not be loaded." }, { status: 500 });
  }
}
