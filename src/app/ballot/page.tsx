import Link from "next/link";
import { redirect } from "next/navigation";
import { VaultFrame } from "@/components/vault-frame";
import { getOpenBallotDrops } from "@/lib/current-drop";
import { db } from "@/lib/db";
import { getMemberSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function BallotIndexPage() {
  const member = await getMemberSession();
  if (!member) redirect("/");
  const [drops, upcoming] = await Promise.all([
    getOpenBallotDrops(),
    db.drop.findFirst({
      where: { status: { notIn: ["DRAFT", "ARCHIVED"] }, votingOpenAt: { gt: new Date() } },
      orderBy: { votingOpenAt: "asc" },
      select: { dropNumber: true, votingOpenAt: true },
    }),
  ]);
  return (
    <VaultFrame memberNumber={member.memberNumber} showDevControls={false} isAdmin={member.role !== "MEMBER"}>
      <div className="mb-8">
        <p className="mono muted text-[10px] tracking-[0.16em]">CLASSIFIED // BLIND BALLOTS</p>
        <h1 className="mt-4 text-4xl font-bold sm:text-6xl">The ballot.</h1>
      </div>
      {drops.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {drops.map((drop) => <Link key={drop.id} href={`/ballot/${drop.dropNumber}`} className="panel block p-6 text-inherit no-underline transition-colors hover:border-[var(--strong)]">
          <p className="mono accent text-[10px] tracking-[0.16em]">DROP {String(drop.dropNumber).padStart(3, "0")} {"//"} BALLOT OPEN</p>
          <h2 className="mt-3 text-2xl font-bold">{drop.title}</h2>
          <p className="muted mt-2 text-sm">Three sealed votes. Your own entry is ineligible.</p>
          <span className="mono mt-6 inline-block text-[10px] tracking-wider">ENTER BLIND GALLERY →</span>
        </Link>)}
      </div> : <p className="panel muted p-8 text-center">No ballots are open.</p>}
      {upcoming && <p className="mono muted mt-6 text-center text-[10px]">NEXT BALLOT {"//"} DROP {String(upcoming.dropNumber).padStart(3, "0")} {"//"} OPENS {upcoming.votingOpenAt.toLocaleString()}</p>}
    </VaultFrame>
  );
}
