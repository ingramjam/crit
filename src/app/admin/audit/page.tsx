import { redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin-frame";
import { db } from "@/lib/db";
import { getMemberSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const actor = await getMemberSession();
  if (!actor) redirect("/");
  if (actor.role === "MEMBER") redirect("/vault/brief");
  const logs = await db.auditLog.findMany({
    take: 200,
    orderBy: { createdAt: "desc" },
    include: { actor: { select: { memberNumber: true } } },
  });
  return (
    <AdminFrame memberNumber={actor.memberNumber}>
      <div className="mb-8">
        <p className="mono muted text-[10px] tracking-[0.16em]">IMMUTABLE EVENT RECORD // LATEST 200</p>
        <h1 className="mt-3 text-4xl font-bold">Audit log.</h1>
      </div>
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="mono muted text-[9px]"><tr><th className="p-3">TIMESTAMP</th><th className="p-3">ACTOR</th><th className="p-3">ACTION</th><th className="p-3">METADATA</th></tr></thead>
          <tbody>{logs.map((log) => <tr key={log.id} className="border-t hairline align-top">
            <td className="mono whitespace-nowrap p-3 text-xs">{log.createdAt.toISOString()}</td>
            <td className="mono p-3">#{String(log.actor.memberNumber).padStart(3, "0")}</td>
            <td className="mono p-3 text-xs">{log.action}</td>
            <td className="max-w-lg whitespace-pre-wrap break-words p-3 font-mono text-xs">{JSON.stringify(log.metadata)}</td>
          </tr>)}</tbody>
        </table>
        {logs.length === 0 && <p className="muted p-8 text-center">No administrative events recorded.</p>}
      </div>
    </AdminFrame>
  );
}
