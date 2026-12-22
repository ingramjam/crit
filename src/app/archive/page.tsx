import { redirect } from "next/navigation";
import Image from "next/image";
import { VaultFrame } from "@/components/vault-frame";
import { finalizeDrop } from "@/lib/archive";
import { getMemberSession } from "@/lib/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ArchivePage() {
  const member = await getMemberSession();
  if (!member) redirect("/");
  const now = new Date();
  const drops = await db.drop.findMany({
    where: { status: { in: ["SCHEDULED", "ACTIVE", "VOTING", "ARCHIVED"] }, openAt: { lte: now }, revealAt: { lte: now } },
    orderBy: { dropNumber: "desc" },
  });
  for (const drop of drops) await finalizeDrop(drop.id, now);
  const archived = await db.drop.findMany({
    where: { status: "ARCHIVED", revealAt: { lte: now }, winningEntryId: { not: null } },
    include: { winningEntry: { include: { member: { select: { memberNumber: true } } } } },
    orderBy: { dropNumber: "desc" },
  });
  return (
    <VaultFrame memberNumber={member.memberNumber} showDevControls={false} isAdmin={member.role !== "MEMBER"}>
      <div className="mb-9">
        <p className="mono muted text-[10px] tracking-[0.16em]">CLASSIFIED RECORD {"//"} CLOSED DROPS</p>
        <h1 className="mt-4 text-4xl font-bold sm:text-6xl">The Archive.</h1>
        <p className="muted mt-3">Each winning work is unmasked only after the ballot closes.</p>
      </div>
      {archived.length === 0 ? <p className="panel muted p-8 text-center">No revealed drops yet.</p> : (
        <div className="space-y-8">
          {archived.map((drop) => (
            <article key={drop.id} className="panel grid gap-6 p-5 md:grid-cols-[minmax(0,1.3fr)_minmax(240px,0.7fr)] md:p-8">
              <div className="relative min-h-64 bg-[var(--elevated)]">
                {drop.winningEntry && <Image src={`/api/artwork/${drop.winningEntry.id}`} alt={`Winning artwork from drop ${drop.dropNumber}`} fill sizes="(max-width: 768px) 90vw, 60vw" unoptimized className="object-contain p-2" />}
              </div>
              <div className="flex flex-col justify-center">
                <p className="mono accent text-[10px] tracking-[0.16em]">DROP {String(drop.dropNumber).padStart(3, "0")} {"//"} WINNER REVEALED</p>
                <h2 className="mt-3 text-3xl font-bold">{drop.title}</h2>
                {drop.winningEntry && <><p className="mono mt-6 text-sm">CREATOR // #{String(drop.winningEntry.member.memberNumber).padStart(3, "0")}</p><p className="muted mt-3 leading-7">{drop.winningEntry.referenceNote}</p></>}
              </div>
            </article>
          ))}
        </div>
      )}
    </VaultFrame>
  );
}
