"use client";

import { FormEvent, useState } from "react";

const STATUSES = ["ACTIVE", "INVITED", "WAITLISTED", "BOUNCED", "UNSUBSCRIBED", "REVOKED"];
type Member = { memberNumber: number; email: string; name: string | null; status: string; cohortTags: unknown; role: string };
type Diff = { newAdds: unknown[]; updates: unknown[]; skippedDuplicates: string[]; invalidSyntax: string[]; suppressedOrBounced: string[] };

function localDate(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 16);
}

export function AdminMembers({ initialMembers, initialSuppressions }: { initialMembers: Member[]; initialSuppressions: Array<{ email: string; reason: string; createdAt: string | Date }> }) {
  const [members, setMembers] = useState(initialMembers);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [format, setFormat] = useState<"csv" | "paste">("csv");
  const [source, setSource] = useState("");
  const [emailColumn, setEmailColumn] = useState("email");
  const [nameColumn, setNameColumn] = useState("name");
  const [cohortColumn, setCohortColumn] = useState("cohort_tag");
  const [diff, setDiff] = useState<Diff | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [suppressionEmail, setSuppressionEmail] = useState("");
  const [suppressionReason, setSuppressionReason] = useState("UNSUBSCRIBED");
  const [inviteEmails, setInviteEmails] = useState("");
  const [inviteTags, setInviteTags] = useState("Founders");
  const [inviteExpiry, setInviteExpiry] = useState(localDate(14));
  const [issued, setIssued] = useState<Array<{ memberNumber: number; email: string; token: string; passphrase?: string }>>([]);

  async function importMembers(mode: "dry-run" | "commit") {
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/admin/members/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode, format, source,
          mapping: { email: emailColumn, ...(nameColumn ? { name: nameColumn } : {}), ...(cohortColumn ? { cohort: cohortColumn } : {}) },
        }),
      });
      const result = await response.json() as Diff & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Import request failed.");
      setDiff(result);
      if (mode === "commit") await reloadMembers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Import request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function reloadMembers() {
    const response = await fetch(`/api/admin/members${statusFilter === "ALL" ? "" : `?status=${statusFilter}`}`);
    const result = await response.json() as { members?: Member[]; error?: string };
    if (!response.ok || !result.members) throw new Error(result.error ?? "Roster refresh failed.");
    setMembers(result.members);
  }

  async function changeMember(memberNumber: number, status: string) {
    setError("");
    const response = await fetch(`/api/admin/members/${memberNumber}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const result = await response.json() as { error?: string };
    if (!response.ok) {
      setError(result.error ?? "Member update failed.");
      return;
    }
    await reloadMembers();
  }

  async function addSuppression(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/admin/members/suppressions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: suppressionEmail, reason: suppressionReason }),
    });
    const result = await response.json() as { error?: string };
    if (!response.ok) {
      setError(result.error ?? "Suppression update failed.");
      return;
    }
    setSuppressionEmail("");
    window.location.reload();
  }

  async function createInvites(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIssued([]);
    const response = await fetch("/api/admin/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        emails: inviteEmails.split(/[\s,;]+/).filter(Boolean),
        cohortTags: inviteTags.split(/[|,;]/).map((tag) => tag.trim()).filter(Boolean),
        expiresAt: new Date(inviteExpiry).toISOString(),
      }),
    });
    const result = await response.json() as { invites?: typeof issued; error?: string };
    if (!response.ok || !result.invites) {
      setError(result.error ?? "Invite batch failed.");
      return;
    }
    setIssued(result.invites);
    setInviteEmails("");
    await reloadMembers();
  }

  return (
    <div className="space-y-10">
      {error && <p role="alert" className="border border-red-500/50 p-3 text-sm text-red-400">{error}</p>}
      <section>
        <p className="mono muted text-[10px] tracking-[0.16em]">ROSTER // BULK PIPELINE</p>
        <h1 className="mt-3 text-4xl font-bold">Members &amp; invites.</h1>
        <p className="muted mt-2">Preview changes before committing. Suppressed and bounced addresses are never re-imported.</p>
      </section>

      <section className="panel space-y-4 p-5 sm:p-7">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setFormat("csv"); setDiff(null); }} aria-pressed={format === "csv"} className="ui-button mono px-3 py-2 text-[10px]">CSV IMPORT</button>
          <button type="button" onClick={() => { setFormat("paste"); setDiff(null); }} aria-pressed={format === "paste"} className="ui-button mono px-3 py-2 text-[10px]">RAW EMAIL PASTE</button>
        </div>
        <textarea value={source} onChange={(event) => setSource(event.target.value)} className="field min-h-32 font-mono text-xs" placeholder={format === "csv" ? "email,name,cohort_tag&#10;member@example.test,Member,Founders" : "member@example.test&#10;another@example.test"} maxLength={1_000_000} />
        {format === "csv" && (
          <div className="grid gap-3 sm:grid-cols-3">
            {[["Email column", emailColumn, setEmailColumn], ["Name column (optional)", nameColumn, setNameColumn], ["Cohort column (optional)", cohortColumn, setCohortColumn]].map(([label, value, setter]) => (
              <label key={String(label)} className="mono text-[10px]">{String(label)}
                <input className="field mt-2 text-xs" value={String(value)} onChange={(event) => (setter as (value: string) => void)(event.target.value)} />
              </label>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void importMembers("dry-run")} disabled={busy || !source.trim()} className="ui-button mono px-4 py-3 text-[10px] disabled:opacity-40">RUN DRY-RUN</button>
          <button type="button" onClick={() => void importMembers("commit")} disabled={busy || !diff || !source.trim() || (!diff.newAdds.length && !diff.updates.length)} className="accent-button mono px-4 py-3 text-[10px] disabled:opacity-40">COMMIT PREVIEWED DIFF</button>
        </div>
        {diff && <div className="border-t hairline pt-4">
          <p className="mono text-[10px] tracking-wider">EXACT IMPORT DIFF</p>
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-5">
            {([["NEW ADDS", diff.newAdds], ["UPDATES", diff.updates], ["SKIPPED DUPLICATES", diff.skippedDuplicates], ["INVALID SYNTAX", diff.invalidSyntax], ["SUPPRESSED / BOUNCED", diff.suppressedOrBounced]] as const).map(([label, rows]) => <p key={label} className="panel p-3"><span className="mono muted block text-[9px]">{label}</span><strong className="mt-1 block">{rows.length}</strong></p>)}
          </div>
          <details className="mt-3"><summary className="mono muted cursor-pointer text-[10px]">VIEW ROW-LEVEL DIFF</summary><pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap border hairline p-3 text-xs">{JSON.stringify(diff, null, 2)}</pre></details>
        </div>}
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={createInvites} className="panel space-y-4 p-5 sm:p-7">
          <div><p className="mono muted text-[10px] tracking-wider">PASSPHRASE OPS</p><h2 className="mt-2 text-xl font-bold">Issue member access.</h2><p className="muted mt-2 text-xs">Live invites include a one-time link and a reusable passphrase. Copy credentials now.</p></div>
          <label className="mono block text-[10px]">EMAILS
            <textarea required value={inviteEmails} onChange={(event) => setInviteEmails(event.target.value)} className="field mt-2 min-h-24 font-mono text-xs" placeholder="one@example.test&#10;two@example.test" />
          </label>
          <label className="mono block text-[10px]">COHORT TAGS
            <input value={inviteTags} onChange={(event) => setInviteTags(event.target.value)} className="field mt-2 text-xs" />
          </label>
          <label className="mono block text-[10px]">EXPIRES
            <input type="datetime-local" value={inviteExpiry} onChange={(event) => setInviteExpiry(event.target.value)} className="field mt-2 text-xs" required />
          </label>
          <button className="accent-button mono w-full px-3 py-3 text-[10px]">GENERATE ONE-TIME INVITES</button>
          {issued.length > 0 && <div className="border border-amber-500/50 p-3"><p className="mono text-[10px] text-amber-300">COPY NOW // CREDENTIALS ARE SHOWN ONCE</p>{issued.map((invite) => <p key={invite.email} className="mono mt-2 break-all text-xs">#{String(invite.memberNumber).padStart(3, "0")} {invite.email}<br /><a className="underline" href={`/invite/${invite.token}`}>/invite/{invite.token}</a>{invite.passphrase && <><br />PASSPHRASE // {invite.passphrase}</>}</p>)}</div>}
        </form>

        <form onSubmit={addSuppression} className="panel space-y-4 p-5 sm:p-7">
          <div><p className="mono muted text-[10px] tracking-wider">GLOBAL SUPPRESSION</p><h2 className="mt-2 text-xl font-bold">Block future imports.</h2></div>
          <label className="mono block text-[10px]">EMAIL
            <input type="email" required value={suppressionEmail} onChange={(event) => setSuppressionEmail(event.target.value)} className="field mt-2 text-xs" />
          </label>
          <label className="mono block text-[10px]">REASON
            <select value={suppressionReason} onChange={(event) => setSuppressionReason(event.target.value)} className="field mt-2 text-xs"><option value="UNSUBSCRIBED">Unsubscribed</option><option value="BOUNCED">Bounced</option><option value="MANUAL">Manual suppression</option></select>
          </label>
          <button className="ui-button mono w-full px-3 py-3 text-[10px]">ADD PERMANENT SUPPRESSION</button>
          <div className="max-h-40 overflow-auto border-t hairline pt-3">
            {initialSuppressions.map((entry) => <p key={entry.email} className="mono muted flex justify-between gap-2 py-1 text-[10px]"><span>{entry.email}</span><span>{entry.reason}</span></p>)}
            {!initialSuppressions.length && <p className="mono muted text-[10px]">SUPPRESSION LIST EMPTY</p>}
          </div>
        </form>
      </section>

      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b hairline p-4">
          <h2 className="font-bold">Member roster <span className="mono muted text-xs">({members.length})</span></h2>
          <div className="flex gap-2">
            <select aria-label="Filter member status" value={statusFilter} onChange={async (event) => { setStatusFilter(event.target.value); const response = await fetch(`/api/admin/members${event.target.value === "ALL" ? "" : `?status=${event.target.value}`}`); const result = await response.json() as { members?: Member[] }; if (result.members) setMembers(result.members); }} className="field mono w-auto py-2 text-[10px]"><option value="ALL">ALL STATES</option>{STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="mono muted text-[9px]"><tr><th className="p-3">MEMBER</th><th className="p-3">EMAIL</th><th className="p-3">COHORT</th><th className="p-3">ROLE</th><th className="p-3">LIFECYCLE</th><th className="p-3">ACTION</th></tr></thead>
            <tbody>{members.map((member) => <RosterRow key={member.memberNumber} member={member} onSave={changeMember} />)}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function RosterRow({ member, onSave }: { member: Member; onSave: (memberNumber: number, status: string) => Promise<void> }) {
  const [status, setStatus] = useState(member.status);
  const tags = Array.isArray(member.cohortTags) ? member.cohortTags.join(", ") : "";
  return (
    <tr className="border-t hairline">
      <td className="mono p-3">#{String(member.memberNumber).padStart(3, "0")}</td>
      <td className="p-3">{member.email}{member.name && <span className="muted block text-xs">{member.name}</span>}</td>
      <td className="muted p-3">{tags || "—"}</td>
      <td className="mono p-3 text-xs">{member.role}</td>
      <td className="p-3"><select aria-label={`Status for member ${member.memberNumber}`} value={status} onChange={(event) => setStatus(event.target.value)} className="field mono w-auto py-2 text-[9px]">{STATUSES.map((item) => <option key={item}>{item}</option>)}</select></td>
      <td className="p-3"><button type="button" onClick={() => void onSave(member.memberNumber, status)} disabled={status === member.status} className="ui-button mono px-2 py-2 text-[9px] disabled:opacity-40">SAVE</button></td>
    </tr>
  );
}
