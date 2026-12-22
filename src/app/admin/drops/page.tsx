import { redirect } from "next/navigation";
import { AdminDrops } from "@/components/admin-drops";
import { AdminFrame } from "@/components/admin-frame";
import { getActiveSprintDrop } from "@/lib/current-drop";
import { db } from "@/lib/db";
import { getMemberSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminDropsPage() {
  const actor = await getMemberSession();
  if (!actor) redirect("/");
  if (actor.role === "MEMBER") redirect("/vault/brief");
  const now = new Date();
  const [drops, activeDrop, members, suppressions] = await Promise.all([
    db.drop.findMany({
      orderBy: { dropNumber: "desc" },
      include: { _count: { select: { sessions: true, submissions: true, votes: true } } },
    }),
    getActiveSprintDrop(),
    db.member.findMany({ where: { status: "ACTIVE" }, select: { email: true } }),
    db.suppression.findMany({ select: { email: true } }),
  ]);
  const recipientCount = members.filter((member) => !suppressions.some((entry) => entry.email === member.email)).length;
  const nextOpenTime = Math.max(Date.now() + 86_400_000, ...drops.map((drop) => drop.votingOpenAt.getTime()));
  const [submissions, votes, activeSessions] = activeDrop ? await Promise.all([
    db.submission.findMany({
      where: { dropId: activeDrop.id },
      include: { member: { select: { memberNumber: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.vote.findMany({
      where: { dropId: activeDrop.id, createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) } },
      select: { createdAt: true },
    }),
    db.sprintSession.count({ where: { dropId: activeDrop.id, completedAt: null, expiresAt: { gt: now } } }),
  ]) : [[], [], 0];
  const hourly = new Map<number, number>();
  for (const vote of votes) {
    const bucket = Math.floor(vote.createdAt.getTime() / 3_600_000) * 3_600_000;
    hourly.set(bucket, (hourly.get(bucket) ?? 0) + 1);
  }
  const activeSubmissions = submissions.map((entry) => ({
    id: entry.id,
    memberNumber: entry.member.memberNumber,
    disqualified: entry.isDisqualified,
  }));
  const monitor = {
    activeSessions,
    lockoutPaused: activeDrop?.lockoutPaused ?? false,
    voteVelocity: [...hourly.entries()].sort(([left], [right]) => left - right).map(([time, count]) => ({ time: new Date(time).toISOString(), count })),
  };
  return (
    <AdminFrame memberNumber={actor.memberNumber}>
      <AdminDrops
        initialDrops={drops}
        activeDrop={activeDrop}
        submissions={activeSubmissions}
        monitor={monitor}
        nextDropNumber={(drops[0]?.dropNumber ?? 0) + 1}
        nextOpenAt={new Date(nextOpenTime).toISOString()}
        recipientCount={recipientCount}
        role={actor.role}
      />
    </AdminFrame>
  );
}
