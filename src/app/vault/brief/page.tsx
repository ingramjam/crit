import { redirect } from "next/navigation";
import { ProtocolBrief } from "@/components/protocol-brief";
import { VaultFrame } from "@/components/vault-frame";
import { getCurrentDrop, getReferences } from "@/lib/current-drop";
import { isLocalDevMode } from "@/lib/dev-mode";
import { db } from "@/lib/db";
import { getMemberSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function BriefPage() {
  const member = await getMemberSession();
  if (!member) redirect("/");
  const drop = await getCurrentDrop();
  if (!drop) redirect("/archive");
  if (drop.status === "ARCHIVED") redirect("/archive");
  if (drop.status === "SCHEDULED" && drop.openAt > new Date()) {
    return (
      <VaultFrame memberNumber={member.memberNumber} showDevControls={false} isAdmin={member.role !== "MEMBER"}>
        <p className="mono muted text-[10px] tracking-[0.16em]">NEXT DROP // WINDOW NOT OPEN</p>
        <h1 className="mt-4 text-4xl font-bold">The vault remains sealed.</h1>
        <p className="muted mt-3">The next window opens {drop.openAt.toLocaleString()}.</p>
      </VaultFrame>
    );
  }
  if (drop.status !== "ACTIVE" || drop.votingOpenAt.getTime() <= Date.now() + 15 * 60_000) redirect("/ballot");
  const previous = await db.sprintSession.findUnique({
    where: { memberId_dropId: { memberId: member.id, dropId: drop.id } },
  });
  if (previous) redirect("/vault/live");
  return (
    <VaultFrame memberNumber={member.memberNumber} showDevControls={process.env.NODE_ENV === "development" && isLocalDevMode()} isAdmin={member.role !== "MEMBER"}>
      <div className="mb-9">
        <p className="mono muted text-[10px] tracking-[0.18em]">DROP {String(drop.dropNumber).padStart(3, "0")} {"//"} PREFLIGHT</p>
        <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-6xl">Three rules. Then the clock.</h1>
        <p className="muted mt-3 max-w-2xl leading-7">Read and acknowledge each protocol. Your 15-minute window begins only when you initiate the sprint.</p>
      </div>
      <ProtocolBrief dropNumber={drop.dropNumber} references={getReferences(drop.refImages, drop.dropNumber)} />
    </VaultFrame>
  );
}
