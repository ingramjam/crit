import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSameOrigin } from "@/lib/http";
import { requireMemberSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const member = await requireMemberSession();
    const body: unknown = await request.json().catch(() => null);
    const submissionId = body && typeof body === "object" && "submissionId" in body
      ? (body as { submissionId?: unknown }).submissionId
      : null;
    const dropNumber = body && typeof body === "object" && "dropNumber" in body
      ? (body as { dropNumber?: unknown }).dropNumber
      : null;
    if (typeof submissionId !== "string" || submissionId.length > 64 ||
        typeof dropNumber !== "number" || !Number.isInteger(dropNumber) || dropNumber < 1) {
      return NextResponse.json({ error: "Select a valid entry." }, { status: 400 });
    }

    const drop = await db.drop.findUnique({ where: { dropNumber: Number(dropNumber) } });
    const now = new Date();
    if (!drop || now < drop.votingOpenAt || now >= drop.revealAt) {
      return NextResponse.json({ error: "The ballot is sealed." }, { status: 409 });
    }
    const entry = await db.submission.findFirst({
      where: { id: submissionId, dropId: drop.id, isDisqualified: false },
      select: { id: true, memberId: true },
    });
    if (!entry || entry.memberId === member.id) {
      return NextResponse.json({ error: "This entry is not eligible for your ballot." }, { status: 400 });
    }

    const result = await db.$transaction(async (tx) => {
      const currentVotes = await tx.vote.findMany({
        where: { dropId: drop.id, voterMemberId: member.id },
        select: { slot: true, submissionId: true },
      });
      if (currentVotes.some((vote) => vote.submissionId === entry.id)) return "DUPLICATE";
      if (currentVotes.length >= 3) return "FULL";
      const occupied = new Set(currentVotes.map((vote) => vote.slot));
      const slot = [0, 1, 2].find((candidate) => !occupied.has(candidate));
      if (slot === undefined) return "FULL";
      await tx.vote.create({
        data: { dropId: drop.id, voterMemberId: member.id, submissionId: entry.id, slot },
      });
      return "OK";
    });

    if (result === "DUPLICATE") return NextResponse.json({ error: "Your ballot already contains this entry." }, { status: 409 });
    if (result === "FULL") return NextResponse.json({ error: "All three votes are sealed." }, { status: 409 });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Access required." }, { status: 401 });
    }
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "This vote was already recorded. Refresh your ballot." }, { status: 409 });
    }
    console.error("Vote could not be sealed:", error);
    return NextResponse.json({ error: "Vote could not be sealed." }, { status: 500 });
  }
}
