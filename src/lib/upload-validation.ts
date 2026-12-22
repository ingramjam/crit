export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const ARTWORK_MIME_BY_EXTENSION: Record<string, string[]> = {
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  pdf: ["application/pdf"],
  zip: ["application/zip", "application/x-zip-compressed"],
};

const ALLOWED_TAGS = new Set(["Literal", "Abstract", "Collage", "Typography", "3D", "Print"]);

export function getArtworkExtension(filename: string, contentType: string) {
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  return ARTWORK_MIME_BY_EXTENSION[extension]?.includes(contentType) ? extension : null;
}

export function isValidArtworkNoteAndTags(note: unknown, tags: unknown): tags is string[] {
  return typeof note === "string" && Boolean(note.trim()) && note.trim().length <= 200 &&
    Array.isArray(tags) && tags.length <= 6 &&
    tags.every((tag) => typeof tag === "string" && ALLOWED_TAGS.has(tag));
}

export function matchesFileSignature(extension: string, bytes: Uint8Array) {
  const data = Buffer.from(bytes);
  if (extension === "png") return data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (extension === "jpg" || extension === "jpeg") return data.length >= 3 && data[0] === 255 && data[1] === 216 && data[2] === 255;
  if (extension === "webp") return data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
  if (extension === "pdf") return data.subarray(0, 5).toString("ascii") === "%PDF-";
  if (extension === "zip") return data.length >= 4 && data[0] === 0x50 && data[1] === 0x4b && [0x03, 0x05, 0x07].includes(data[2]) && [0x04, 0x06, 0x08].includes(data[3]);
  return false;
}
