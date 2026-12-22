import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getActiveSprintDrop } from "@/lib/current-drop";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";

export async function GET() {
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    await requireAdminSession();
    const drop = await getActiveSprintDrop();
    if (!drop) return NextResponse.json({ drop: null, activeSessions: 0, voteVelocity: [] });
    const now = new Date();
    const recentVotes = await db.vote.findMany({
      where: { dropId: drop.id, createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) } },
      select: { createdAt: true },
    });
    const hourly = new Map<number, number>();
    for (const vote of recentVotes) {
      const bucket = Math.floor(vote.createdAt.getTime() / 3_600_000) * 3_600_000;
      hourly.set(bucket, (hourly.get(bucket) ?? 0) + 1);
    }
    const activeSessions = await db.sprintSession.count({
      where: { dropId: drop.id, completedAt: null, expiresAt: { gt: now } },
    });
    return NextResponse.json({
      dropNumber: drop.dropNumber,
      lockoutPaused: drop.lockoutPaused,
      activeSessions,
      voteVelocity: [...hourly.entries()].sort(([left], [right]) => left - right).map(([time, count]) => ({ time: new Date(time).toISOString(), count })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    console.error("Emergency monitor failed:", error);
    return NextResponse.json({ error: "Emergency monitor could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    const actor = await requireAdminSession();
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return NextResponse.json({ error: "Invalid emergency action." }, { status: 400 });
    const body = input as Record<string, unknown>;

    if (body.action === "pause-lockout") {
      if (!["OWNER", "CURATOR"].includes(actor.role)) return NextResponse.json({ error: "Only an owner or curator can pause lockout." }, { status: 403 });
      if (typeof body.paused !== "boolean") return NextResponse.json({ error: "Specify whether lockout should be paused." }, { status: 400 });
      const drop = await getActiveSprintDrop();
      if (!drop || drop.status !== "ACTIVE") return NextResponse.json({ error: "No active submission drop." }, { status: 409 });
      await db.$transaction(async (tx) => {
        await tx.drop.update({ where: { id: drop.id }, data: { lockoutPaused: body.paused as boolean } });
        await tx.auditLog.create({
          data: { actorId: actor.id, action: "emergency_lockout_pause", metadata: { dropNumber: drop.dropNumber, paused: body.paused as boolean } satisfies Prisma.InputJsonObject },
        });
      });
      return NextResponse.json({ ok: true, paused: body.paused });
    }

    if (body.action === "extend") {
      if (!["OWNER", "CURATOR"].includes(actor.role)) return NextResponse.json({ error: "Only an owner or curator can extend a sprint." }, { status: 403 });
      if (!Number.isInteger(body.minutes) || Number(body.minutes) < 1 || Number(body.minutes) > 30) {
        return NextResponse.json({ error: "Extension must be between 1 and 30 minutes." }, { status: 400 });
      }
      const drop = await getActiveSprintDrop();
      if (!drop || drop.status !== "ACTIVE" || drop.votingOpenAt <= new Date()) return NextResponse.json({ error: "No active submission window." }, { status: 409 });
      const extension = Number(body.minutes) * 60_000;
      const updated = await db.$transaction(async (tx) => {
        const sessions = await tx.sprintSession.findMany({
          where: { dropId: drop.id, completedAt: null },
          select: { id: true, expiresAt: true },
        });
        for (const session of sessions) {
          await tx.sprintSession.update({ where: { id: session.id }, data: { expiresAt: new Date(session.expiresAt.getTime() + extension) } });
        }
        await tx.auditLog.create({
          data: { actorId: actor.id, action: "emergency_sprint_extension", metadata: { dropNumber: drop.dropNumber, minutes: Number(body.minutes), sessions: sessions.length } satisfies Prisma.InputJsonObject },
        });
        return sessions.length;
      });
      return NextResponse.json({ ok: true, extendedSessions: updated });
    }

    if (body.action === "disqualify") {
      if (typeof body.submissionId !== "string" || !/^[\da-f-]{36}$/i.test(body.submissionId) ||
          typeof body.reason !== "string" || !body.reason.trim() || body.reason.trim().length > 300) {
        return NextResponse.json({ error: "Choose an entry and provide a reason of 1–300 characters." }, { status: 400 });
      }
      const submissionId = body.submissionId;
      const reason = body.reason.trim();
      const entry = await db.submission.findUnique({
        where: { id: submissionId },
        select: { id: true, dropId: true, isDisqualified: true, drop: { select: { dropNumber: true, revealAt: true } } },
      });
      if (!entry || entry.drop.revealAt <= new Date()) return NextResponse.json({ error: "Entry is not eligible for disqualification." }, { status: 409 });
      if (entry.isDisqualified) return NextResponse.json({ error: "Entry is already disqualified." }, { status: 409 });
      await db.$transaction(async (tx) => {
        await tx.submission.update({ where: { id: entry.id }, data: { isDisqualified: true } });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "submission_disqualified",
            metadata: { dropNumber: entry.drop.dropNumber, submissionId: entry.id, reason } satisfies Prisma.InputJsonObject,
          },
        });
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown emergency action." }, { status: 400 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    console.error("Emergency action failed:", error);
    return NextResponse.json({ error: "Emergency action could not be completed." }, { status: 500 });
  }
}
