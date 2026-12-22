import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { hashPassphrase } from "@/lib/credentials";
import { requireSameOrigin } from "@/lib/http";
import { createMemberSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const body: unknown = await request.json().catch(() => null);
  const credential = body && typeof body === "object" && "credential" in body
    ? (body as { credential?: unknown }).credential
    : null;
  if (typeof credential !== "string" || credential.length < 3 || credential.length > 200) {
    return NextResponse.json({ error: "Enter a valid passphrase or invite token." }, { status: 400 });
  }

  try {
    let member;
    const match = isLocalDevMode() ? /^CRIT-(\d{3})-VAULT$/i.exec(credential.trim()) : null;
    if (match) {
      member = await db.member.findFirst({
        where: { memberNumber: Number(match[1]), status: "ACTIVE" },
        select: { id: true, status: true },
      });
    } else {
      if (!isLocalDevMode()) {
        member = await db.member.findFirst({
          where: { passphraseHash: hashPassphrase(credential), status: "ACTIVE" },
          select: { id: true, status: true },
        });
      }
      if (!member) {
        const tokenHash = createHash("sha256").update(credential.trim()).digest("hex");
        const now = new Date();
        member = await db.$transaction(async (tx) => {
          const invite = await tx.invite.findUnique({ where: { tokenHash } });
          if (!invite || invite.expiresAt <= now || invite.usesCount >= invite.maxUses || !invite.memberId) return null;
          const activeMember = await tx.member.findFirst({
            where: { id: invite.memberId, status: { in: ["ACTIVE", "INVITED"] } },
            select: { id: true, status: true },
          });
          if (!activeMember) return null;
          const updated = await tx.invite.updateMany({
            where: { id: invite.id, usesCount: invite.usesCount, expiresAt: { gt: now } },
            data: { usesCount: { increment: 1 } },
          });
          if (updated.count !== 1) return null;
          if (activeMember.status === "INVITED") {
            await tx.member.update({ where: { id: activeMember.id }, data: { status: "ACTIVE" } });
          }
          return activeMember;
        });
      }
    }

    if (!member) return NextResponse.json({ error: "Passphrase or invite is invalid, expired, or already used." }, { status: 401 });
    await createMemberSession(member.id);
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("Access could not be verified:", error);
    return NextResponse.json({ error: "Access could not be verified. Check server configuration." }, { status: 500 });
  }
}
