import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { isLocalDevMode } from "@/lib/dev-mode";
import { STORAGE_BUCKET } from "@/lib/storage-config";

const LOCAL_ROOT = path.join(process.cwd(), ".local-uploads");
const ARTWORK_KEY = /^artwork\/[\da-f-]{36}\/[\da-f-]{36}\/[\da-f-]{36}\.(png|jpe?g|webp|pdf|zip)$/i;
const LEGACY_ARTWORK_KEY = /^[\da-f-]{36}\.(png|jpe?g|webp|pdf|zip)$/i;
const REFERENCE_KEY = /^references\/\d{1,4}(?:\/[0-2])?\/[\da-f-]{36}\.(png|jpe?g|webp)$/i;

function assertKey(key: string) {
  if (!ARTWORK_KEY.test(key) && !LEGACY_ARTWORK_KEY.test(key) && !REFERENCE_KEY.test(key)) {
    throw new Error("Stored object key is invalid.");
  }
}

function localPath(key: string) {
  assertKey(key);
  if (key.startsWith("references/")) {
    return path.join(LOCAL_ROOT, "reference-assets", key.slice("references/".length));
  }
  return path.join(LOCAL_ROOT, path.basename(key));
}

function getStorage() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase Storage server credentials are not configured.");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  }).storage.from(STORAGE_BUCKET);
}

export function createArtworkObjectKey(dropId: string, memberId: string, submissionId: string, extension: string) {
  const key = `artwork/${dropId}/${memberId}/${submissionId}.${extension}`;
  assertKey(key);
  return key;
}

export function createReferenceObjectKey(storageKey: string) {
  const key = `references/${storageKey}`;
  assertKey(key);
  return key;
}

export async function uploadPrivateObject(key: string, bytes: Uint8Array, contentType: string) {
  assertKey(key);
  if (isLocalDevMode()) {
    const destination = localPath(key);
    await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
    await writeFile(destination, bytes, { flag: "wx", mode: 0o600 });
    return;
  }
  const { error } = await getStorage().upload(key, bytes, { contentType, upsert: false });
  if (error) throw error;
}

export async function downloadPrivateObject(key: string) {
  assertKey(key);
  if (isLocalDevMode()) return new Uint8Array(await readFile(localPath(key)));
  const { data, error } = await getStorage().download(key);
  if (error) throw error;
  return new Uint8Array(await data.arrayBuffer());
}

export async function removePrivateObject(key: string) {
  assertKey(key);
  if (isLocalDevMode()) {
    try {
      await unlink(localPath(key));
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
      throw error;
    }
    return;
  }
  const { error } = await getStorage().remove([key]);
  if (error) throw error;
}

export async function createSignedPrivateUpload(key: string) {
  assertKey(key);
  if (isLocalDevMode()) throw new Error("Signed uploads are only available with hosted storage.");
  const { data, error } = await getStorage().createSignedUploadUrl(key, { upsert: false });
  if (error) throw error;
  return { path: data.path, token: data.token };
}
