import { NextRequest, NextResponse } from "next/server";
import { MemberStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isLocalDevMode } from "@/lib/dev-mode";
import { parseCsv, validEmail } from "@/lib/csv";
import { requireSameOrigin } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";

type ImportRow = { email: string; name: string | null; cohortTags: string[]; sourceRow: number };
type Diff = {
  newAdds: ImportRow[];
  updates: Array<{ email: string; before: { name: string | null; cohortTags: string[] }; after: ImportRow }>;
  skippedDuplicates: string[];
  invalidSyntax: string[];
  suppressedOrBounced: string[];
};

const EMAIL_PATTERN = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

function normalizedRow(row: Record<string, string>, mapping: { email: string; name?: string; cohort?: string }, sourceRow: number): ImportRow {
  const email = (row[mapping.email] ?? "").trim().toLowerCase();
  const name = mapping.name ? (row[mapping.name] ?? "").trim().slice(0, 100) || null : null;
  const cohortTags = mapping.cohort
    ? [...new Set((row[mapping.cohort] ?? "").split(/[|;]/).map((tag) => tag.trim()).filter(Boolean))].slice(0, 20)
    : [];
  return { email, name, cohortTags, sourceRow };
}

function parseImport(body: Record<string, unknown>) {
  if (typeof body.source !== "string" || body.source.length > 1_000_000) throw new Error("Provide CSV text or raw email addresses.");
  if (body.format === "paste") {
    const emails = body.source.split(/[\s,;]+/).filter(Boolean);
    if (!emails.length || emails.length > 2000) throw new Error("Paste between 1 and 2,000 email addresses.");
    return emails.map((email, index) => ({ email: email.toLowerCase(), name: null, cohortTags: [] as string[], sourceRow: index + 1 }));
  }
  const parsed = parseCsv(body.source);
  const mapping = body.mapping && typeof body.mapping === "object" ? body.mapping as Record<string, unknown> : {};
  const emailField = mapping.email;
  const nameField = mapping.name;
  const cohortField = mapping.cohort;
  if (typeof emailField !== "string" || !parsed.headers.includes(emailField) ||
      (nameField !== undefined && (typeof nameField !== "string" || !parsed.headers.includes(nameField))) ||
      (cohortField !== undefined && (typeof cohortField !== "string" || !parsed.headers.includes(cohortField)))) {
    throw new Error("Choose valid CSV columns for email, name, and cohort tag.");
  }
  return parsed.rows.map((row, index) => normalizedRow(row, {
    email: emailField,
    ...(typeof nameField === "string" ? { name: nameField } : {}),
    ...(typeof cohortField === "string" ? { cohort: cohortField } : {}),
  }, index + 2));
}

async function classifyImport(tx: Prisma.TransactionClient, rows: ImportRow[]): Promise<Diff> {
  const diff: Diff = { newAdds: [], updates: [], skippedDuplicates: [], invalidSyntax: [], suppressedOrBounced: [] };
  const seen = new Set<string>();
  const eligible: ImportRow[] = [];
  for (const row of rows) {
    if (!validEmail(row.email) || !EMAIL_PATTERN.test(row.email)) {
      diff.invalidSyntax.push(`Row ${row.sourceRow}: ${row.email || "(blank)"}`);
    } else if (seen.has(row.email)) {
      diff.skippedDuplicates.push(row.email);
    } else {
      seen.add(row.email);
      eligible.push(row);
    }
  }

  const emails = eligible.map((row) => row.email);
  const [suppressed, existing] = await Promise.all([
    emails.length ? tx.suppression.findMany({ where: { email: { in: emails } }, select: { email: true } }) : [],
    emails.length ? tx.member.findMany({
      where: { email: { in: emails } },
      select: { email: true, name: true, status: true, cohortTags: true },
    }) : [],
  ]);
  const suppressedEmails = new Set(suppressed.map((item) => item.email));
  const membersByEmail = new Map(existing.map((member) => [member.email, member]));

  for (const row of eligible) {
    const member = membersByEmail.get(row.email);
    if (suppressedEmails.has(row.email) || member?.status === "BOUNCED" || member?.status === "UNSUBSCRIBED") {
      diff.suppressedOrBounced.push(row.email);
    } else if (!member) {
      diff.newAdds.push(row);
    } else {
      const currentTags = Array.isArray(member.cohortTags) ? member.cohortTags.filter((tag): tag is string => typeof tag === "string") : [];
      const nextName = row.name ?? member.name;
      const nextTags = row.cohortTags.length ? row.cohortTags : currentTags;
      const after = { ...row, name: nextName, cohortTags: nextTags };
      if (nextName !== member.name || JSON.stringify(nextTags) !== JSON.stringify(currentTags)) {
        diff.updates.push({ email: row.email, before: { name: member.name, cohortTags: currentTags }, after });
      } else {
        diff.skippedDuplicates.push(row.email);
      }
    }
  }
  return diff;
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    const actor = await requireAdminSession(["OWNER", "CURATOR"]);
    const input: unknown = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return NextResponse.json({ error: "Invalid import request." }, { status: 400 });
    const body = input as Record<string, unknown>;
    if (body.mode !== "dry-run" && body.mode !== "commit") return NextResponse.json({ error: "Invalid import mode." }, { status: 400 });
    const rows = parseImport(body);
    const result = await db.$transaction(async (tx) => {
      const diff = await classifyImport(tx, rows);
      if (body.mode === "commit") {
        for (const row of diff.newAdds) {
          await tx.member.create({
            data: { email: row.email, name: row.name, cohortTags: row.cohortTags, status: "INVITED" },
          });
        }
        for (const update of diff.updates) {
          await tx.member.update({
            where: { email: update.email },
            data: { name: update.after.name, cohortTags: update.after.cohortTags },
          });
        }
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "member_import",
            metadata: {
              newAdds: diff.newAdds.length,
              updates: diff.updates.length,
              skippedDuplicates: diff.skippedDuplicates.length,
              invalidSyntax: diff.invalidSyntax.length,
              suppressedOrBounced: diff.suppressedOrBounced.length,
            } satisfies Prisma.InputJsonObject,
          },
        });
      }
      return diff;
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    if (error instanceof Error) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Member import failed:", error);
    return NextResponse.json({ error: "Import could not be completed." }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  if (!isLocalDevMode()) return NextResponse.json({ error: "Admin control plane is not configured." }, { status: 503 });
  try {
    await requireAdminSession(["OWNER", "CURATOR"]);
    const status = request.nextUrl.searchParams.get("status");
    const validStatuses = Object.values(MemberStatus);
    const members = await db.member.findMany({
      where: validStatuses.includes(status as MemberStatus) ? { status: status as MemberStatus } : {},
      orderBy: { memberNumber: "asc" },
      select: { memberNumber: true, email: true, name: true, status: true, cohortTags: true, role: true, createdAt: true },
    });
    const suppressions = await db.suppression.findMany({ orderBy: { createdAt: "desc" } });
    return NextResponse.json({ members, suppressions });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Access required." }, { status: 401 });
    if (error instanceof Error && error.message === "FORBIDDEN") return NextResponse.json({ error: "Admin authorization required." }, { status: 403 });
    console.error("Roster read failed:", error);
    return NextResponse.json({ error: "Roster could not be loaded." }, { status: 500 });
  }
}
