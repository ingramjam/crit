import { redirect } from "next/navigation";
import { BallotEntry, BallotGallery } from "@/components/ballot-gallery";
import { VaultFrame } from "@/components/vault-frame";
import { db } from "@/lib/db";
import { getMemberSession } from "@/lib/session";

export const dynamic = "force-dynamic";

function storedFileType(fileUrl: string) {
  const extension = fileUrl.split(".").pop()?.toLowerCase();
  const types: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
    pdf: "application/pdf", zip: "application/zip",
  };
  return extension ? types[extension] : "application/octet-stream";
}

export default async function BallotDropPage({ params }: { params: Promise<{ dropNumber: string }> }) {
  const member = await getMemberSession();
  if (!member) redirect("/");
  const { dropNumber: rawNumber } = await params;
  if (!/^\d{1,4}$/.test(rawNumber)) redirect("/ballot");
  const drop = await db.drop.findUnique({ where: { dropNumber: Number(rawNumber) } });
  if (!drop) redirect("/ballot");
  const now = new Date();
  if (drop.status === "ARCHIVED" || now < drop.votingOpenAt) redirect("/ballot");
  if (now >= drop.revealAt) redirect("/archive");

  const [entries, votes] = await Promise.all([
    db.submission.findMany({
      where: { dropId: drop.id, isDisqualified: false },
      select: { id: true, fileUrl: true, referenceNote: true, tags: true, memberId: true },
    }),
    db.vote.findMany({
      where: { dropId: drop.id, voterMemberId: member.id },
      select: { submissionId: true },
    }),
  ]);
  const ballotEntries: BallotEntry[] = entries.map((entry) => ({
    id: entry.id,
    imageUrl: `/api/artwork/${entry.id}`,
    imageType: storedFileType(entry.fileUrl),
    note: entry.referenceNote,
    tags: Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === "string") : [],
    ownEntry: entry.memberId === member.id,
  }));
  return (
    <VaultFrame memberNumber={member.memberNumber} showDevControls={false} isAdmin={member.role !== "MEMBER"}>
      <div className="mb-8">
        <p className="mono muted text-[10px] tracking-[0.16em]">DROP {String(drop.dropNumber).padStart(3, "0")} {"//"} BLIND GALLERY</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="text-4xl font-bold">Choose without knowing.</h1><p className="muted mt-2">Three votes. Your own entry is locked out. Every vote is permanent.</p></div>
          <span className="mono border hairline px-3 py-2 text-[10px]">BALLOT OPEN</span>
        </div>
      </div>
      <BallotGallery dropNumber={drop.dropNumber} entries={ballotEntries} initialVotes={votes.map((vote) => vote.submissionId)} />
    </VaultFrame>
  );
}
