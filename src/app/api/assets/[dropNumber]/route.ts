import { readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getReferences } from "@/lib/current-drop";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireMemberSession } from "@/lib/session";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ dropNumber: string }> }) {
  if (!isLocalDevMode()) {
    return NextResponse.json({ error: "Local reference storage is not configured in production." }, { status: 503 });
  }
  try {
    const member = await requireMemberSession();
    const { dropNumber } = await params;
    if (!/^\d{1,4}$/.test(dropNumber)) return NextResponse.json({ error: "Drop not found." }, { status: 404 });
    const drop = await db.drop.findUnique({ where: { dropNumber: Number(dropNumber) } });
    if (!drop) return NextResponse.json({ error: "Drop not found." }, { status: 404 });
    if (member.role === "MEMBER" && drop.openAt > new Date()) return NextResponse.json({ error: "References are not open yet." }, { status: 404 });
    const zip = new JSZip();
    for (const [index, reference] of getReferences(drop.refImages, drop.dropNumber).entries()) {
      const sourceName = reference.storageKey ? path.basename(reference.storageKey) : path.basename(reference.url);
      const extension = path.extname(sourceName).slice(1).toLowerCase();
      if (!["png", "jpg", "jpeg", "webp", "svg"].includes(extension)) throw new Error("Reference file type is invalid.");
      const filePath = reference.storageKey
        ? path.join(process.cwd(), ".local-uploads", "reference-assets", reference.storageKey)
        : path.join(process.cwd(), "public", "references", sourceName);
      const contents = await readFile(filePath);
      const safeLabel = reference.label.normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || `REF_0${index + 1}`;
      zip.file(`REF_0${index + 1}_${safeLabel}.${extension}`, contents);
    }
    const contents = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    return new NextResponse(new Uint8Array(contents), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="DROP_${String(drop.dropNumber).padStart(3, "0")}_ASSETS.zip"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Access required." }, { status: 401 });
    }
    console.error("Reference archive failed:", error);
    return NextResponse.json({ error: "Reference archive could not be generated." }, { status: 500 });
  }
}
