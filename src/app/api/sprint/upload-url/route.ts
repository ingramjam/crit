import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getActiveSprintDrop } from "@/lib/current-drop";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { requireMemberSession } from "@/lib/session";
import { createArtworkObjectKey, createSignedPrivateUpload } from "@/lib/storage";
import { getArtworkExtension, isValidArtworkNoteAndTags, MAX_UPLOAD_BYTES } from "@/lib/upload-validation";
import { db } from "@/lib/db";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (isLocalDevMode()) return NextResponse.json({ error: "Signed uploads are only used by hosted storage." }, { status: 400 });
  try {
    const member = await requireMemberSession();
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return NextResponse.json({ error: "Upload details are invalid." }, { status: 400 });
    const body = input as Record<string, unknown>;
    const fileName = body.fileName;
    const contentType = body.contentType;
    const size = body.size;
    const note = body.referenceNote;
    const tags = body.tags;
    if (typeof fileName !== "string" || typeof contentType !== "string" ||
        typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > MAX_UPLOAD_BYTES ||
        typeof note !== "string" || !isValidArtworkNoteAndTags(note, tags)) {
      return NextResponse.json({ error: "Artwork details, note, or tags are invalid." }, { status: 400 });
    }
    const extension = getArtworkExtension(fileName, contentType);
    if (!extension) return NextResponse.json({ error: "File must be a PNG, JPG, WEBP, PDF, or ZIP." }, { status: 415 });

    const drop = await getActiveSprintDrop();
    const now = new Date();
    const sprint = drop ? await db.sprintSession.findUnique({
      where: { memberId_dropId: { memberId: member.id, dropId: drop.id } },
    }) : null;
    if (!drop || !sprint || sprint.completedAt || (!drop.lockoutPaused && sprint.expiresAt <= now) || drop.votingOpenAt <= now) {
      return NextResponse.json({ error: "The submission window has closed." }, { status: 409 });
    }

    const submissionId = randomUUID();
    const key = createArtworkObjectKey(drop.id, member.id, submissionId, extension);
    const upload = await createSignedPrivateUpload(key);
    return NextResponse.json({ ...upload, path: key, submissionId, extension });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Access required." }, { status: 401 });
    }
    console.error("Artwork upload authorization failed:", error);
    return NextResponse.json({ error: "Artwork upload could not be authorized." }, { status: 500 });
  }
}
