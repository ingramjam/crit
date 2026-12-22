import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireMemberSession } from "@/lib/session";
import { downloadPrivateObject } from "@/lib/storage";

export const runtime = "nodejs";
const CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
  zip: "application/zip",
};

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireMemberSession();
    const { id } = await params;
    if (!/^[\da-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });
    const entry = await db.submission.findUnique({
      where: { id },
      include: { drop: { select: { votingOpenAt: true, revealAt: true, winningEntryId: true, purgeNonWinners: true } } },
    });
    if (!entry || entry.isDisqualified || Date.now() < entry.drop.votingOpenAt.getTime()) return new NextResponse(null, { status: 404 });
    if (entry.drop.purgeNonWinners && Date.now() >= entry.drop.revealAt.getTime() && entry.drop.winningEntryId !== entry.id) {
      return new NextResponse(null, { status: 404 });
    }
    const name = path.basename(entry.fileUrl);
    const extension = path.extname(name).slice(1).toLowerCase();
    const expectedKey = `artwork/${entry.dropId}/${entry.memberId}/${id}.${extension}`;
    if (!/^(png|jpg|jpeg|webp|pdf|zip)$/.test(extension) ||
        (entry.fileUrl !== expectedKey && entry.fileUrl !== `${id}.${extension}`)) {
      return new NextResponse(null, { status: 404 });
    }
    const bytes = await downloadPrivateObject(entry.fileUrl);
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": CONTENT_TYPES[extension],
        "Content-Disposition": extension === "pdf" || extension === "zip" ? "attachment" : "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Access required." }, { status: 401 });
    }
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return new NextResponse(null, { status: 404 });
    }
    console.error("Artwork could not be retrieved:", error);
    return NextResponse.json({ error: "Artwork could not be retrieved." }, { status: 500 });
  }
}
