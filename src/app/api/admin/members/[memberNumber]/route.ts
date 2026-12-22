import { MemberStatus, Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ memberNumber: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    const actor = await requireAdminSession();
    const { memberNumber: rawNumber } = await params;
    if (!/^\d{1,8}$/.test(rawNumber)) return NextResponse.json({ error: "Member not found." }, { status: 404 });
    const memberNumber = Number(rawNumber);
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return NextResponse.json({ error: "Invalid member update." }, { status: 400 });
    const body = input as Record<string, unknown>;
    const statuses = Object.values(MemberStatus);
    if (body.status !== undefined && !statuses.includes(body.status as MemberStatus)) {
      return NextResponse.json({ error: "Invalid member status." }, { status: 400 });
    }
    if (body.status === "REVOKED" && actor.role !== "OWNER") {
      return NextResponse.json({ error: "Only an owner can revoke member access." }, { status: 403 });
    }
    if (body.cohortTags !== undefined && (!Array.isArray(body.cohortTags) || body.cohortTags.length > 20 || body.cohortTags.some((tag) => typeof tag !== "string" || tag.length > 40))) {
      return NextResponse.json({ error: "Cohort tags must contain at most 20 labels of 40 characters each." }, { status: 400 });
    }
    const result = await db.$transaction(async (tx) => {
      const current = await tx.member.findUnique({ where: { memberNumber } });
      if (!current) return null;
      if (current.id === actor.id && body.status !== undefined && body.status !== "ACTIVE") throw new Error("SELF_REVOKE");
      if (current.role === "OWNER" && current.status === "ACTIVE" && body.status !== undefined && body.status !== "ACTIVE") {
        const activeOwners = await tx.member.count({ where: { role: "OWNER", status: "ACTIVE" } });
        if (activeOwners <= 1) throw new Error("LAST_OWNER");
      }
      const updated = await tx.member.update({
        where: { memberNumber },
        data: {
          ...(body.status !== undefined ? { status: body.status as MemberStatus } : {}),
          ...(Array.isArray(body.cohortTags) ? { cohortTags: body.cohortTags as Prisma.InputJsonArray } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: body.status === "REVOKED" ? "member_revoked" : "member_updated",
          metadata: { memberNumber, status: updated.status } satisfies Prisma.InputJsonObject,
        },
      });
      return updated;
    });
    if (!result) return NextResponse.json({ error: "Member not found." }, { status: 404 });
    return NextResponse.json({ ok: true, status: result.status, cohortTags: result.cohortTags });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    if (error instanceof Error && error.message === "LAST_OWNER") return NextResponse.json({ error: "The last active owner cannot be revoked." }, { status: 409 });
    if (error instanceof Error && error.message === "SELF_REVOKE") return NextResponse.json({ error: "You cannot revoke your own access." }, { status: 409 });
    console.error("Member update failed:", error);
    return NextResponse.json({ error: "Member could not be updated." }, { status: 500 });
  }
}
