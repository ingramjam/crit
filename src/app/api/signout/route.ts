import { NextRequest, NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/http";
import { clearMemberSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  await clearMemberSession();
  return NextResponse.json({ ok: true });
}
