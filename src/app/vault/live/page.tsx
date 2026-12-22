import { redirect } from "next/navigation";
import { LiveSprint } from "@/components/live-sprint";
import { VaultFrame } from "@/components/vault-frame";
import { getActiveSprintDrop, getReferences } from "@/lib/current-drop";
import { isLocalDevMode } from "@/lib/dev-mode";
import { db } from "@/lib/db";
import { getMemberSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LivePage() {
  const member = await getMemberSession();
  if (!member) redirect("/");
  const drop = await getActiveSprintDrop();
  if (!drop) redirect("/vault/brief");
  const sprint = await db.sprintSession.findUnique({
    where: { memberId_dropId: { memberId: member.id, dropId: drop.id } },
  });
  if (!sprint) redirect("/vault/brief");
  const submission = await db.submission.findUnique({
    where: { dropId_memberId: { dropId: drop.id, memberId: member.id } },
    select: { id: true },
  });
  return (
    <VaultFrame memberNumber={member.memberNumber} showDevControls={process.env.NODE_ENV === "development" && isLocalDevMode()} isAdmin={member.role !== "MEMBER"}>
      <LiveSprint
        dropNumber={drop.dropNumber}
        title={drop.title}
        memberNumber={member.memberNumber}
        references={getReferences(drop.refImages, drop.dropNumber)}
        expiresAt={sprint.expiresAt.toISOString()}
        ballotOpensAt={drop.votingOpenAt.toISOString()}
        lockoutPaused={drop.lockoutPaused}
        initialRemaining={Math.max(0, Math.ceil((sprint.expiresAt.getTime() - Date.now()) / 1000))}
        submitted={Boolean(submission)}
        showTimerJump={process.env.NODE_ENV === "development" && isLocalDevMode()}
      />
    </VaultFrame>
  );
}
