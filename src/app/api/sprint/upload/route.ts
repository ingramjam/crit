import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getActiveSprintDrop } from "@/lib/current-drop";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { requireMemberSession } from "@/lib/session";
import { createArtworkObjectKey, downloadPrivateObject, removePrivateObject, uploadPrivateObject } from "@/lib/storage";
import { ARTWORK_MIME_BY_EXTENSION, getArtworkExtension, isValidArtworkNoteAndTags, matchesFileSignature, MAX_UPLOAD_BYTES } from "@/lib/upload-validation";

export const runtime = "nodejs";
export const maxDuration = 20;

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const member = await requireMemberSession();
    if (!isLocalDevMode()) return await completeHostedUpload(request, member);
    const form = await request.formData();
    const file = form.get("file");
    const note = form.get("referenceNote");
    const rawTags = form.getAll("tags");
    if (!(file instanceof File) || typeof note !== "string" || !isValidArtworkNoteAndTags(note, rawTags)) {
      return NextResponse.json({ error: "Choose an artwork file and enter a reference note of 1–200 characters." }, { status: 400 });
    }
    if (file.size < 1 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "Artwork must be no larger than 25 MB." }, { status: 413 });
    }
    const tags = rawTags;
    const extension = getArtworkExtension(file.name, file.type);
    if (!extension) {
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
    const fileKey = createArtworkObjectKey(drop.id, member.id, submissionId, extension);
    await uploadPrivateObject(fileKey, bytes, file.type);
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
            fileUrl: fileKey,
            referenceNote: note.trim(),
            tags,
          },
        });
        await tx.sprintSession.update({ where: { id: sprint.id }, data: { completedAt: now } });
      });
    } catch (error) {
      await removePrivateObject(fileKey).catch((cleanupError: unknown) => console.error("Failed to clean up rejected upload:", cleanupError));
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

async function completeHostedUpload(request: NextRequest, member: Awaited<ReturnType<typeof requireMemberSession>>) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Upload details are invalid." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const submissionId = input.submissionId;
  const extension = input.extension;
  const referenceNote = input.referenceNote;
  const tags = input.tags;
  if (typeof submissionId !== "string" || !/^[\da-f-]{36}$/i.test(submissionId) ||
    typeof extension !== "string" || !ARTWORK_MIME_BY_EXTENSION[extension] ||
    typeof referenceNote !== "string" || !isValidArtworkNoteAndTags(referenceNote, tags)) {
    return NextResponse.json({ error: "Upload details are invalid." }, { status: 400 });
  }
  const drop = await getActiveSprintDrop();
  const now = new Date();
  const sprint = drop ? await db.sprintSession.findUnique({
    where: { memberId_dropId: { memberId: member.id, dropId: drop.id } },
  }) : null;
  if (!drop || !sprint || sprint.completedAt || (!drop.lockoutPaused && sprint.expiresAt <= now) || drop.votingOpenAt <= now) {
    return NextResponse.json({ error: "The submission window has closed." }, { status: 409 });
  }

  const fileKey = createArtworkObjectKey(drop.id, member.id, submissionId, extension);
  const bytes = await downloadPrivateObject(fileKey);
  if (bytes.length < 1 || bytes.length > MAX_UPLOAD_BYTES || !matchesFileSignature(extension, bytes)) {
    await removePrivateObject(fileKey);
    return NextResponse.json({ error: "Uploaded file size or contents are invalid." }, { status: 415 });
  }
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
          fileUrl: fileKey,
          referenceNote: referenceNote.trim(),
          tags,
        },
      });
      await tx.sprintSession.update({ where: { id: sprint.id }, data: { completedAt: now } });
    });
  } catch (error) {
    await removePrivateObject(fileKey).catch((cleanupError: unknown) => console.error("Failed to clean up rejected upload:", cleanupError));
    if (error instanceof Error && error.message === "WINDOW_CLOSED") {
      return NextResponse.json({ error: "The submission window has closed." }, { status: 409 });
    }
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "An entry has already been submitted for this drop." }, { status: 409 });
    }
    throw error;
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
