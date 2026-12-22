import { randomBytes, createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { hashPassphrase } from "@/lib/credentials";
import { validEmail } from "@/lib/csv";
import { requireSameOrigin } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const actor = await requireAdminSession(["OWNER", "CURATOR"]);
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return NextResponse.json({ error: "Invalid invite batch." }, { status: 400 });
    const body = input as Record<string, unknown>;
    if (!Array.isArray(body.emails) || body.emails.length < 1 || body.emails.length > 100 ||
        body.emails.some((email) => typeof email !== "string" || !validEmail(email.trim()))) {
      return NextResponse.json({ error: "Provide 1–100 valid email addresses." }, { status: 400 });
    }
    const emails = [...new Set((body.emails as string[]).map((email) => email.trim().toLowerCase()))];
    if (emails.length !== body.emails.length) return NextResponse.json({ error: "Remove duplicate email addresses before creating invites." }, { status: 400 });
    const expiresAt = typeof body.expiresAt === "string" ? new Date(body.expiresAt) : null;
    if (!expiresAt || Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date() || expiresAt.getTime() > Date.now() + 365 * 86_400_000) {
      return NextResponse.json({ error: "Choose an expiry date within the next year." }, { status: 400 });
    }
    const cohortTags = Array.isArray(body.cohortTags) && body.cohortTags.length <= 20 &&
      body.cohortTags.every((tag) => typeof tag === "string" && tag.length <= 40)
      ? body.cohortTags as string[]
      : [];
    const result = await db.$transaction(async (tx) => {
      const [suppressed, existing] = await Promise.all([
        tx.suppression.findMany({ where: { email: { in: emails } }, select: { email: true } }),
        tx.member.findMany({
          where: { email: { in: emails } },
          select: { email: true, memberNumber: true, status: true, passphraseHash: true },
        }),
      ]);
      if (suppressed.length || existing.some((member) => !["INVITED", "WAITLISTED"].includes(member.status))) {
        throw new Error("INVITE_ADDRESS_CONFLICT");
      }
      const issued = [];
      for (const email of emails) {
        const token = randomBytes(24).toString("base64url");
        const tokenHash = createHash("sha256").update(token).digest("hex");
        const existingMember = existing.find((candidate) => candidate.email === email);
        const passphrase = !isLocalDevMode() && !existingMember?.passphraseHash
          ? randomBytes(24).toString("base64url")
          : null;
        const member = existingMember
          ? await tx.member.update({
              where: { memberNumber: existingMember.memberNumber },
              data: {
                status: "INVITED",
                ...(existingMember.status === "WAITLISTED" ? { cohortTags } : {}),
                ...(passphrase ? { passphraseHash: hashPassphrase(passphrase) } : {}),
              },
              select: { memberNumber: true },
            })
          : await tx.member.create({
              data: {
                email,
                status: "INVITED",
                cohortTags,
                ...(passphrase ? { passphraseHash: hashPassphrase(passphrase) } : {}),
              },
              select: { memberNumber: true },
            });
        await tx.invite.create({ data: { tokenHash, member: { connect: { memberNumber: member.memberNumber } }, maxUses: 1, expiresAt } });
        issued.push({ memberNumber: member.memberNumber, email, token, ...(passphrase ? { passphrase } : {}) });
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "invite_batch_created",
          metadata: { count: issued.length, expiresAt: expiresAt.toISOString() } satisfies Prisma.InputJsonObject,
        },
      });
      return issued;
    });
    return NextResponse.json({ invites: result }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    if (error instanceof Error && error.message === "INVITE_ADDRESS_CONFLICT") return NextResponse.json({ error: "One or more addresses already exist or are suppressed." }, { status: 409 });
    console.error("Invite batch could not be created:", error);
    return NextResponse.json({ error: "Invite batch could not be created." }, { status: 500 });
  }
}
