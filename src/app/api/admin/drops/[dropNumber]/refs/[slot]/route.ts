import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { getReferences } from "@/lib/current-drop";
import { requireSameOrigin } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ dropNumber: string; slot: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!isLocalDevMode()) return NextResponse.json({ error: "Local reference storage is not configured." }, { status: 503 });
  let newPath: string | null = null;
  try {
    const actor = await requireAdminSession(["OWNER", "CURATOR"]);
    const { dropNumber: rawNumber, slot: rawSlot } = await params;
    if (!/^\d{1,4}$/.test(rawNumber) || !/^[0-2]$/.test(rawSlot)) return NextResponse.json({ error: "Reference not found." }, { status: 404 });
    const form = await request.formData();
    const file = form.get("file");
    const label = form.get("label");
    const attribution = form.get("attribution");
    if (!(file instanceof File) || typeof label !== "string" || !label.trim() || label.trim().length > 50 ||
        typeof attribution !== "string" || attribution.trim().length > 100) {
      return NextResponse.json({ error: "Provide an image, label, and attribution." }, { status: 400 });
    }
    if (file.size < 1 || file.size > 25 * 1024 * 1024) return NextResponse.json({ error: "Reference images must be no larger than 25 MB." }, { status: 413 });
    const extension = path.extname(file.name).slice(1).toLowerCase();
    if (!TYPES[extension] || file.type !== TYPES[extension]) return NextResponse.json({ error: "References must be PNG, JPG, or WEBP images." }, { status: 415 });
    const bytes = Buffer.from(await file.arrayBuffer());
    const validSignature = extension === "png"
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : extension === "webp"
        ? bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
        : bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (!validSignature) return NextResponse.json({ error: "Image contents do not match the file type." }, { status: 415 });

    const drop = await db.drop.findUnique({ where: { dropNumber: Number(rawNumber) } });
    if (!drop) return NextResponse.json({ error: "Drop not found." }, { status: 404 });
    if (await db.sprintSession.count({ where: { dropId: drop.id } })) {
      return NextResponse.json({ error: "References cannot be changed after a sprint begins." }, { status: 409 });
    }
    const references = getReferences(drop.refImages, drop.dropNumber);
    const index = Number(rawSlot);
    const key = `${rawNumber}/${randomUUID()}.${extension}`;
    const directory = path.join(process.cwd(), ".local-uploads", "reference-assets", rawNumber);
    newPath = path.join(directory, path.basename(key));
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(newPath, bytes, { flag: "wx", mode: 0o600 });

    const previousKey = references[index].storageKey;
    references[index] = {
      url: `/api/references/${rawNumber}/${index}`,
      label: label.trim(),
      attribution: attribution.trim(),
      storageKey: key,
    };
    try {
      await db.$transaction(async (tx) => {
        await tx.drop.update({ where: { id: drop.id }, data: { refImages: references satisfies Prisma.InputJsonArray } });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "drop_reference_updated",
            metadata: { dropNumber: drop.dropNumber, slot: index + 1, label: label.trim() } satisfies Prisma.InputJsonObject,
          },
        });
      });
    } catch (error) {
      await unlink(newPath).catch((cleanupError: unknown) => console.error("Reference cleanup failed:", cleanupError));
      throw error;
    }
    if (previousKey) {
      const previousPath = path.join(process.cwd(), ".local-uploads", "reference-assets", previousKey);
      await unlink(previousPath).catch((error: unknown) => {
        if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) {
          console.error("Old reference could not be removed:", error);
        }
      });
    }
    return NextResponse.json({ reference: references[index] });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    console.error("Reference image could not be saved:", error);
    return NextResponse.json({ error: "Reference image could not be saved." }, { status: 500 });
  }
}
