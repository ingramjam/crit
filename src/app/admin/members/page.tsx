import { redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin-frame";
import { AdminMembers } from "@/components/admin-members";
import { db } from "@/lib/db";
import { getMemberSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminMembersPage() {
  const actor = await getMemberSession();
  if (!actor) redirect("/");
  if (actor.role !== "OWNER" && actor.role !== "CURATOR") redirect("/vault/brief");
  const [members, suppressions] = await Promise.all([
    db.member.findMany({
      orderBy: { memberNumber: "asc" },
      select: { memberNumber: true, email: true, name: true, status: true, cohortTags: true, role: true },
    }),
    db.suppression.findMany({ orderBy: { createdAt: "desc" } }),
  ]);
  return (
    <AdminFrame memberNumber={actor.memberNumber}>
      <AdminMembers initialMembers={members} initialSuppressions={suppressions} />
    </AdminFrame>
  );
}
