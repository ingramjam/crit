import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getActiveSprintDrop } from "@/lib/current-drop";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { requireMemberSession } from "@/lib/session";

export const runtime = "nodejs";
export const maxDuration = 20;

const MIME_BY_EXTENSION: Record<string, string[]> = {
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  pdf: ["application/pdf"],
  zip: ["application/zip", "application/x-zip-compressed"],
};
const ALLOWED_TAGS = new Set(["Literal", "Abstract", "Collage", "Typography", "3D", "Print"]);

function matchesFileSignature(extension: string, bytes: Buffer) {
  if (extension === "png") return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (extension === "jpg" || extension === "jpeg") return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (extension === "webp") return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (extension === "pdf") return bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  if (extension === "zip") return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && [0x03, 0x05, 0x07].includes(bytes[2]) && [0x04, 0x06, 0x08].includes(bytes[3]);
  return false;
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const member = await requireMemberSession();
    if (!isLocalDevMode()) {
      return NextResponse.json({ error: "Local file storage is disabled in production." }, { status: 503 });
    }
    const form = await request.formData();
    const file = form.get("file");
    const note = form.get("referenceNote");
    const rawTags = form.getAll("tags");
    if (!(file instanceof File) || typeof note !== "string" || !note.trim() || note.trim().length > 200) {
      return NextResponse.json({ error: "Choose an artwork file and enter a reference note of 1–200 characters." }, { status: 400 });
    }
    if (file.size < 1 || file.size > 25 * 1024 * 1024) {
      return NextResponse.json({ error: "Artwork must be no larger than 25 MB." }, { status: 413 });
    }
    if (rawTags.length > 6 || rawTags.some((tag) => typeof tag !== "string" || !ALLOWED_TAGS.has(tag))) {
      return NextResponse.json({ error: "One or more tags are invalid." }, { status: 400 });
    }
    const tags = rawTags.filter((tag): tag is string => typeof tag === "string");
    const extension = path.extname(file.name).slice(1).toLowerCase();
    const allowedMimeTypes = MIME_BY_EXTENSION[extension];
    if (!allowedMimeTypes || !allowedMimeTypes.includes(file.type)) {
      return NextResponse.json({ error: "File must be a PNG, JPG, WEBP, PDF, or ZIP." }, { status: 415 });
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!matchesFileSignature(extension, bytes)) {
      return NextResponse.json({ error: "The file contents do not match the selected file type." }, { status: 415 });
    }

    const drop = await getActiveSprintDrop();
    const now = new Date();
    const sprint = drop ? await db.sprintSession.findUnique({
      where: { memberId_dropId: { memberId: member.id, dropId: drop.id } },
    }) : null;
    if (!drop || !sprint || sprint.completedAt || (!drop.lockoutPaused && sprint.expiresAt <= now) || drop.votingOpenAt <= now) {
      return NextResponse.json({ error: "The submission window has closed." }, { status: 409 });
    }

    const submissionId = randomUUID();
    const uploadDirectory = path.join(process.cwd(), ".local-uploads");
    const filePath = path.join(uploadDirectory, `${submissionId}.${extension}`);
    await mkdir(uploadDirectory, { recursive: true, mode: 0o700 });
    await writeFile(filePath, bytes, { flag: "wx", mode: 0o600 });
    try {
      await db.$transaction(async (tx) => {
        const validSprint = await tx.sprintSession.findFirst({
          where: {
            id: sprint.id,
            completedAt: null,
            ...(drop.lockoutPaused ? {} : { expiresAt: { gt: now } }),
          },
        });
        if (!validSprint) throw new Error("WINDOW_CLOSED");
        await tx.submission.create({
          data: {
            id: submissionId,
            dropId: drop.id,
            memberId: member.id,
            fileUrl: `${submissionId}.${extension}`,
            referenceNote: note.trim(),
            tags,
          },
        });
        await tx.sprintSession.update({ where: { id: sprint.id }, data: { completedAt: now } });
      });
    } catch (error) {
      await unlink(filePath).catch((cleanupError: unknown) => console.error("Failed to clean up rejected upload:", cleanupError));
      if (error instanceof Error && error.message === "WINDOW_CLOSED") {
        return NextResponse.json({ error: "The submission window has closed." }, { status: 409 });
      }
      if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
        return NextResponse.json({ error: "An entry has already been submitted for this drop." }, { status: 409 });
      }
      throw error;
    }
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Access required." }, { status: 401 });
    }
    console.error("Artwork upload failed:", error);
    return NextResponse.json({ error: "Artwork could not be submitted." }, { status: 500 });
  }
}
