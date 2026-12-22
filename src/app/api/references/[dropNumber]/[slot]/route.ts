import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getReferences } from "@/lib/current-drop";
import { requireMemberSession } from "@/lib/session";

export const runtime = "nodejs";
const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

export async function GET(_request: NextRequest, { params }: { params: Promise<{ dropNumber: string; slot: string }> }) {
  try {
    const member = await requireMemberSession();
    const { dropNumber: rawNumber, slot: rawSlot } = await params;
    if (!/^\d{1,4}$/.test(rawNumber) || !/^[0-2]$/.test(rawSlot)) return new NextResponse(null, { status: 404 });
    const drop = await db.drop.findUnique({ where: { dropNumber: Number(rawNumber) } });
    if (!drop || (member.role === "MEMBER" && drop.openAt > new Date())) return new NextResponse(null, { status: 404 });
    const reference = getReferences(drop.refImages, drop.dropNumber)[Number(rawSlot)];
    if (!reference.storageKey) return new NextResponse(null, { status: 404 });
    const filename = path.basename(reference.storageKey);
    const extension = path.extname(filename).slice(1).toLowerCase();
    if (!TYPES[extension]) return new NextResponse(null, { status: 404 });
    const filePath = path.join(process.cwd(), ".local-uploads", "reference-assets", reference.storageKey);
    const bytes = await readFile(filePath);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": TYPES[extension],
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return new NextResponse(null, { status: 404 });
    console.error("Reference image could not be retrieved:", error);
    return NextResponse.json({ error: "Reference image could not be retrieved." }, { status: 500 });
  }
}
