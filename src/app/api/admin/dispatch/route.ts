import { Prisma } from "@prisma/client";
import { Resend } from "resend";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { requireSameOrigin } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

function template(dropNumber: number, title: string) {
  const safeTitle = escapeHtml(title);
  const safeNumber = String(dropNumber).padStart(3, "0");
  return {
    subject: `[DROP ${safeNumber}] Your window is open.`,
    html: `<div style="background:#0a0a0a;color:#ededed;font-family:Arial,sans-serif;padding:32px"><p style="color:#ff2a2a;letter-spacing:3px">CRIT // CLASSIFIED DISPATCH</p><h1 style="font-size:32px">${safeTitle}</h1><p>Your invitation is ready. Enter the Vault with your member passphrase to access Drop ${safeNumber}.</p><p style="color:#999;font-family:monospace">15:00 // NO EXTENSIONS // MAKE SOMETHING UNDER PRESSURE.</p></div>`,
  };
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const actor = await requireAdminSession(["OWNER", "CURATOR"]);
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return NextResponse.json({ error: "Invalid dispatch request." }, { status: 400 });
    const body = input as Record<string, unknown>;
    if (!Number.isInteger(body.dropNumber) || Number(body.dropNumber) < 1 ||
        (body.mode !== "test" && body.mode !== "dispatch")) {
      return NextResponse.json({ error: "Select a valid drop and dispatch mode." }, { status: 400 });
    }
    const drop = await db.drop.findUnique({ where: { dropNumber: Number(body.dropNumber) } });
    if (!drop) return NextResponse.json({ error: "Drop not found." }, { status: 404 });

    let recipients: string[];
    if (body.mode === "test") {
      const testEmail = process.env.ADMIN_TEST_EMAIL?.trim().toLowerCase();
      if (!testEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) {
        return NextResponse.json({ error: "Set ADMIN_TEST_EMAIL to send a test dispatch." }, { status: 503 });
      }
      recipients = [testEmail];
    } else {
      const [active, suppressed] = await Promise.all([
        db.member.findMany({ where: { status: "ACTIVE" }, select: { email: true } }),
        db.suppression.findMany({ select: { email: true } }),
      ]);
      const suppressedSet = new Set(suppressed.map((entry) => entry.email));
      recipients = active.map((member) => member.email).filter((email) => !suppressedSet.has(email));
      if (!Number.isInteger(body.expectedRecipientCount) || body.expectedRecipientCount !== recipients.length) {
        return NextResponse.json({ error: "Recipient count changed. Confirm the new exact count.", recipientCount: recipients.length }, { status: 409 });
      }
    }

    const message = template(drop.dropNumber, drop.title);
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    let sent = 0;
    let mode: "preview" | "sent" = "preview";
    if (apiKey && from) {
      const resend = new Resend(apiKey);
      for (const to of recipients) {
        const result = await resend.emails.send({ from, to, subject: message.subject, html: message.html });
        if (result.error) {
          await db.auditLog.create({
            data: {
              actorId: actor.id,
              action: "dispatch_failed",
              metadata: { dropNumber: drop.dropNumber, sent, failedAddress: to, error: result.error.message } satisfies Prisma.InputJsonObject,
            },
          });
          console.error("Dispatch delivery failed:", result.error);
          return NextResponse.json({ error: "Dispatch partially failed; inspect the audit log before retrying.", sent }, { status: 502 });
        }
        sent += 1;
      }
      mode = "sent";
    } else if (isLocalDevMode()) {
      console.info("CRIT dispatch preview:", { subject: message.subject, recipientCount: recipients.length, mode: body.mode });
    } else {
      return NextResponse.json({ error: "Set RESEND_API_KEY and EMAIL_FROM before using live dispatch." }, { status: 503 });
    }

    await db.auditLog.create({
      data: {
        actorId: actor.id,
        action: body.mode === "test" ? "test_dispatch" : "email_dispatch",
        metadata: { dropNumber: drop.dropNumber, recipientCount: recipients.length, mode } satisfies Prisma.InputJsonObject,
      },
    });
    return NextResponse.json({ ok: true, mode, recipientCount: recipients.length, sent });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    console.error("Dispatch request failed:", error);
    return NextResponse.json({ error: "Dispatch could not be completed." }, { status: 500 });
  }
}
