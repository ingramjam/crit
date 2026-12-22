import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSameOrigin } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";
import { createReferenceObjectKey, createSignedPrivateUpload } from "@/lib/storage";
import { getArtworkExtension, MAX_UPLOAD_BYTES } from "@/lib/upload-validation";

export async function POST(request: NextRequest, { params }: { params: Promise<{ dropNumber: string; slot: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    await requireAdminSession(["OWNER", "CURATOR"]);
    const { dropNumber: rawNumber, slot: rawSlot } = await params;
    if (!/^\d{1,4}$/.test(rawNumber) || !/^[0-2]$/.test(rawSlot)) {
      return NextResponse.json({ error: "Reference not found." }, { status: 404 });
    }
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return NextResponse.json({ error: "Image details are invalid." }, { status: 400 });
    const body = input as Record<string, unknown>;
    if (typeof body.fileName !== "string" || typeof body.contentType !== "string" ||
        typeof body.size !== "number" || !Number.isInteger(body.size) || body.size < 1 || body.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "Choose an image no larger than 25 MB." }, { status: 413 });
    }
    const extension = getArtworkExtension(body.fileName, body.contentType);
    if (!extension || !["png", "jpg", "jpeg", "webp"].includes(extension)) {
      return NextResponse.json({ error: "References must be PNG, JPG, or WEBP images." }, { status: 415 });
    }
    const drop = await db.drop.findUnique({ where: { dropNumber: Number(rawNumber) } });
    if (!drop) return NextResponse.json({ error: "Drop not found." }, { status: 404 });
    if (await db.sprintSession.count({ where: { dropId: drop.id } })) {
      return NextResponse.json({ error: "References cannot be changed after a sprint begins." }, { status: 409 });
    }
    const key = `${drop.dropNumber}/${rawSlot}/${randomUUID()}.${extension}`;
    const objectKey = createReferenceObjectKey(key);
    const upload = await createSignedPrivateUpload(objectKey);
    return NextResponse.json({ ...upload, path: objectKey });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    console.error("Reference upload authorization failed:", error);
    return NextResponse.json({ error: "Reference upload could not be authorized." }, { status: 500 });
  }
}
