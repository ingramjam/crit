import "server-only";
import { NextResponse, type NextRequest } from "next/server";

export function requireSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0] ?? new URL(request.url).protocol.slice(0, -1);
  if (!origin || !host || origin !== `${protocol}://${host}`) {
    return NextResponse.json({ error: "Request origin was rejected." }, { status: 403 });
  }
  return null;
}

export function errorResponse(error: unknown) {
  if (error instanceof Error && error.message === "UNAUTHENTICATED") {
    return NextResponse.json({ error: "Access required." }, { status: 401 });
  }
  if (error instanceof Error && error.message === "LOCAL_DEV_DISABLED") {
    return NextResponse.json({ error: "This feature is only available in local development." }, { status: 404 });
  }
  if (error instanceof Error && error.message === "FORBIDDEN") {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
  }
  console.error("Request failed:", error);
  return NextResponse.json({ error: "Request could not be completed." }, { status: 500 });
}
