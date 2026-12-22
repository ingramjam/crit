import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { validEmail } from "@/lib/csv";
import { requireAdminSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    const actor = await requireAdminSession(["OWNER"]);
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return NextResponse.json({ error: "Invalid suppression entry." }, { status: 400 });
    const body = input as Record<string, unknown>;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const reason = body.reason;
    if (!validEmail(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    if (!["BOUNCED", "UNSUBSCRIBED", "MANUAL"].includes(String(reason))) return NextResponse.json({ error: "Select a valid suppression reason." }, { status: 400 });
    await db.$transaction(async (tx) => {
      const member = await tx.member.findUnique({ where: { email }, select: { id: true, memberNumber: true, role: true } });
      if (member?.role === "OWNER") throw new Error("OWNER_SUPPRESSION");
      await tx.suppression.upsert({
        where: { email },
        update: { reason: String(reason) },
        create: { email, reason: String(reason) },
      });
      if (member) {
        await tx.member.update({
          where: { id: member.id },
          data: { status: reason === "BOUNCED" ? "BOUNCED" : "UNSUBSCRIBED" },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "suppression_added",
          metadata: { email, reason: String(reason) } satisfies Prisma.InputJsonObject,
        },
      });
    });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    if (error instanceof Error && error.message === "OWNER_SUPPRESSION") return NextResponse.json({ error: "Owner addresses require a separate access change." }, { status: 409 });
    console.error("Suppression entry could not be saved:", error);
    return NextResponse.json({ error: "Suppression entry could not be saved." }, { status: 500 });
  }
}
