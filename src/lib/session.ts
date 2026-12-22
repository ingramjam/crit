import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";

const COOKIE_NAME = "crit_vault_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function secret() {
  const key = process.env.SESSION_SECRET;
  if (!key || key.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters.");
  return key;
}

function signature(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export async function createMemberSession(memberId: string) {
  if (!isLocalDevMode()) throw new Error("Local access sessions are disabled outside development.");
  const payload = Buffer.from(JSON.stringify({ memberId, expiresAt: Date.now() + SESSION_MAX_AGE_SECONDS * 1000 })).toString("base64url");
  const jar = await cookies();
  jar.set(COOKIE_NAME, `${payload}.${signature(payload)}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearMemberSession() {
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
}

export async function getMemberSession() {
  if (!isLocalDevMode()) return null;
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const [payload, providedSignature, ...extra] = token.split(".");
  if (!payload || !providedSignature || extra.length) return null;
  const expected = Buffer.from(signature(payload));
  const provided = Buffer.from(providedSignature);
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return null;
  let claims: { memberId: string; expiresAt: number };
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as typeof claims;
  } catch {
    return null;
  }
  if (!claims.memberId || !Number.isSafeInteger(claims.expiresAt) || claims.expiresAt <= Date.now()) return null;
  return db.member.findFirst({
    where: { id: claims.memberId, status: "ACTIVE" },
    select: { id: true, memberNumber: true, role: true, status: true },
  });
}

export async function requireMemberSession() {
  const member = await getMemberSession();
  if (!member) throw new Error("UNAUTHENTICATED");
  return member;
}

export async function requireAdminSession(roles: Array<"OWNER" | "CURATOR" | "MODERATOR"> = ["OWNER", "CURATOR", "MODERATOR"]) {
  const member = await requireMemberSession();
  if (!roles.includes(member.role as "OWNER" | "CURATOR" | "MODERATOR")) throw new Error("FORBIDDEN");
  return member;
}
