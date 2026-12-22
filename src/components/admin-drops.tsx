"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";
import { getSupabaseBrowserStorage } from "@/lib/supabase-browser";

type Ref = { url: string; label: string; attribution: string; storageKey?: string };
type Drop = {
  id: string;
  dropNumber: number;
  title: string;
  skinTheme: string;
  refImages: unknown;
  status: string;
  openAt: string | Date;
  votingOpenAt: string | Date;
  revealAt: string | Date;
  purgeNonWinners: boolean;
  lockoutPaused: boolean;
  _count?: { sessions: number; submissions: number; votes: number };
};
type Entry = { id: string; memberNumber: number; disqualified: boolean };
type Monitor = { activeSessions: number; lockoutPaused: boolean; voteVelocity: Array<{ time: string; count: number }> };

const DEFAULT_REFS: Ref[] = [
  { url: "/references/object.svg", label: "OBJECT", attribution: "CRIT placeholder" },
  { url: "/references/texture.svg", label: "TEXTURE", attribution: "CRIT placeholder" },
  { url: "/references/form.svg", label: "FORM", attribution: "CRIT placeholder" },
];

function asLocalInput(value: string | Date) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function AdminDrops({
  initialDrops,
  activeDrop,
  submissions,
  monitor,
  nextDropNumber,
  nextOpenAt,
  recipientCount,
  role,
}: {
  initialDrops: Drop[];
  activeDrop: Drop | null;
  submissions: Entry[];
  monitor: Monitor;
  nextDropNumber: number;
  nextOpenAt: string;
  recipientCount: number;
  role: string;
}) {
  const [drops, setDrops] = useState(initialDrops);
  const [selectedNumber, setSelectedNumber] = useState<number | null>(null);
  const [number, setNumber] = useState(nextDropNumber);
  const [title, setTitle] = useState("");
  const [skin, setSkin] = useState("obsidian");
  const [refs, setRefs] = useState<Ref[]>(DEFAULT_REFS);
  const [openAt, setOpenAt] = useState(asLocalInput(nextOpenAt));
  const [votingAt, setVotingAt] = useState(asLocalInput(new Date(new Date(nextOpenAt).getTime() + 7 * 86_400_000)));
  const [revealAt, setRevealAt] = useState(asLocalInput(new Date(new Date(nextOpenAt).getTime() + 14 * 86_400_000)));
  const [purge, setPurge] = useState(false);
  const [count, setCount] = useState(recipientCount);
  const [confirmCount, setConfirmCount] = useState(false);
  const [status, setStatus] = useState(monitor);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function loadDrop(drop: Drop) {
    const stored = Array.isArray(drop.refImages) ? drop.refImages as Ref[] : DEFAULT_REFS;
    setSelectedNumber(drop.dropNumber);
    setNumber(drop.dropNumber);
    setTitle(drop.title);
    setSkin(drop.skinTheme);
    setRefs(stored);
    setOpenAt(asLocalInput(drop.openAt));
    setVotingAt(asLocalInput(drop.votingOpenAt));
    setRevealAt(asLocalInput(drop.revealAt));
    setPurge(drop.purgeNonWinners);
    setError("");
    setMessage("");
  }

  function clearForm() {
    setSelectedNumber(null);
    setNumber(nextDropNumber);
    setTitle("");
    setSkin("obsidian");
    setRefs(DEFAULT_REFS);
    setOpenAt(asLocalInput(nextOpenAt));
    setVotingAt(asLocalInput(new Date(new Date(nextOpenAt).getTime() + 7 * 86_400_000)));
    setRevealAt(asLocalInput(new Date(new Date(nextOpenAt).getTime() + 14 * 86_400_000)));
    setPurge(false);
  }

  async function submitDrop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const body = {
        dropNumber: number, title, skinTheme: skin, refs,
        openAt: new Date(openAt).toISOString(),
        votingOpenAt: new Date(votingAt).toISOString(),
        revealAt: new Date(revealAt).toISOString(),
        purgeNonWinners: purge,
      };
      const response = await fetch(selectedNumber ? `/api/admin/drops/${selectedNumber}` : "/api/admin/drops", {
        method: selectedNumber ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json() as { drop?: Drop; error?: string };
      if (!response.ok || !result.drop) throw new Error(result.error ?? "Drop could not be saved.");
      setDrops((current) => selectedNumber
        ? current.map((drop) => drop.dropNumber === result.drop?.dropNumber ? { ...drop, ...result.drop } : drop)
        : [result.drop!, ...current]);
      setSelectedNumber(result.drop.dropNumber);
      setMessage(`DROP ${String(result.drop.dropNumber).padStart(3, "0")} SAVED. Upload references before scheduling the window.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Drop could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadReference(index: number, file: File | undefined) {
    if (!selectedNumber || !file) return;
    try {
      let response: Response;
      if (process.env.NEXT_PUBLIC_DEV_MODE === "true") {
        const form = new FormData();
        form.set("file", file);
        form.set("label", refs[index].label);
        form.set("attribution", refs[index].attribution);
        response = await fetch(`/api/admin/drops/${selectedNumber}/refs/${index}`, { method: "POST", body: form });
      } else {
        const intentResponse = await fetch(`/api/admin/drops/${selectedNumber}/refs/${index}/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: file.name, contentType: file.type, size: file.size }),
        });
        const intent = await intentResponse.json() as { path?: string; token?: string; error?: string };
        if (!intentResponse.ok || !intent.path || !intent.token) {
          throw new Error(intent.error ?? "Reference upload could not be authorized.");
        }
        const { error: storageError } = await getSupabaseBrowserStorage().uploadToSignedUrl(intent.path, intent.token, file, {
          contentType: file.type,
          upsert: false,
        });
        if (storageError) throw storageError;
        response = await fetch(`/api/admin/drops/${selectedNumber}/refs/${index}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: intent.path, label: refs[index].label, attribution: refs[index].attribution }),
        });
      }
      const result = await response.json() as { reference?: Ref; error?: string };
      if (!response.ok || !result.reference) throw new Error(result.error ?? "Reference upload failed.");
      setRefs((current) => current.map((reference, slot) => slot === index ? result.reference! : reference));
      setMessage(`REFERENCE 0${index + 1} STORED PRIVATELY.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Reference upload failed.");
    }
  }

  async function dispatch(mode: "test" | "dispatch") {
    setError("");
    setMessage("");
    const response = await fetch("/api/admin/dispatch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dropNumber: selectedNumber ?? number, mode, ...(mode === "dispatch" ? { expectedRecipientCount: count } : {}) }),
    });
    const result = await response.json() as { error?: string; mode?: string; recipientCount?: number; sent?: number };
    if (!response.ok) {
      setError(result.error ?? "Dispatch failed.");
      if (result.recipientCount !== undefined) { setCount(result.recipientCount); setConfirmCount(false); }
      return;
    }
    setConfirmCount(false);
    setMessage(result.mode === "preview" ? `LOCAL EMAIL PREVIEW LOGGED FOR ${result.recipientCount} RECIPIENT(S); NOTHING WAS SENT.` : `DISPATCH COMPLETE // ${result.sent} EMAIL(S) SENT.`);
  }

  async function emergency(action: "extend" | "pause-lockout" | "disqualify", data: Record<string, unknown> = {}) {
    setError("");
    setMessage("");
    const response = await fetch("/api/admin/emergency", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...data }),
    });
    const result = await response.json() as { error?: string; paused?: boolean; extendedSessions?: number };
    if (!response.ok) { setError(result.error ?? "Emergency action failed."); return; }
    if (action === "pause-lockout") setStatus({ ...status, lockoutPaused: Boolean(result.paused) });
    if (action === "extend") setMessage(`EXTENSION APPLIED TO ${result.extendedSessions ?? 0} SPRINT SESSION(S).`);
    if (action === "pause-lockout") setMessage(`LOCKOUT ${result.paused ? "PAUSED" : "RESUMED"}.`);
    if (action === "disqualify") setMessage("ENTRY DISQUALIFIED AND REASON AUDITED.");
  }

  function updateReference(index: number, field: "label" | "attribution", value: string) {
    setRefs((current) => current.map((reference, slot) => slot === index ? { ...reference, [field]: value } : reference));
  }

  return (
    <div className="space-y-10">
      {error && <p role="alert" className="border border-red-500/50 p-3 text-sm text-red-400">{error}</p>}
      {message && <p role="status" className="border border-emerald-500/40 p-3 text-sm text-emerald-300">{message}</p>}
      <section>
        <p className="mono muted text-[10px] tracking-[0.16em]">SCHEDULER // WEEKLY SKIN ENGINE</p>
        <h1 className="mt-3 text-4xl font-bold">Drop control.</h1>
        <p className="muted mt-2">Build the brief, inspect its live skin, and schedule the dispatch.</p>
      </section>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <form onSubmit={submitDrop} className="panel space-y-5 p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{selectedNumber ? `EDIT DROP ${String(selectedNumber).padStart(3, "0")}` : "CREATE DROP"}</h2>
            <button type="button" onClick={clearForm} className="ui-button mono px-3 py-2 text-[9px]">NEW DRAFT</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="mono text-[10px]">DROP NUMBER<input type="number" min="1" max="9999" value={number} onChange={(event) => setNumber(Number(event.target.value))} className="field mt-2 text-sm" required /></label>
            <label className="mono text-[10px]">WEEKLY SKIN<select value={skin} onChange={(event) => setSkin(event.target.value)} className="field mt-2 text-sm"><option value="obsidian">Obsidian</option><option value="xerox">Xerox</option><option value="swiss">Swiss</option></select></label>
          </div>
          <label className="mono block text-[10px]">DROP TITLE<input value={title} onChange={(event) => setTitle(event.target.value)} className="field mt-2 text-sm" maxLength={120} required /></label>
          <div className="space-y-3">
            <p className="mono text-[10px] tracking-wider">THREE REFERENCES // MAX 25 MB EACH</p>
            {refs.map((reference, index) => (
              <div key={index} className="grid items-start gap-3 border-t hairline pt-3 sm:grid-cols-[120px_1fr]">
                <div className="relative aspect-[4/3] overflow-hidden bg-[var(--elevated)]">
                  <Image src={reference.url} alt={`Reference ${index + 1}: ${reference.label}`} fill sizes="120px" unoptimized className="object-cover" />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="mono text-[9px]">NEUTRAL LABEL<input value={reference.label} onChange={(event) => updateReference(index, "label", event.target.value)} maxLength={50} className="field mt-1 text-xs" /></label>
                  <label className="mono text-[9px]">ATTRIBUTION<input value={reference.attribution} onChange={(event) => updateReference(index, "attribution", event.target.value)} maxLength={100} className="field mt-1 text-xs" /></label>
                  <label className="mono text-[9px] sm:col-span-2">UPLOAD REPLACEMENT IMAGE (PNG / JPG / WEBP)
                    <input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" disabled={!selectedNumber} onChange={(event) => void uploadReference(index, event.target.files?.[0])} className="field mt-1 text-[10px] disabled:opacity-40" />
                  </label>
                </div>
              </div>
            ))}
            {!selectedNumber && <p className="mono muted text-[9px]">SAVE THE DROP FIRST, THEN REPLACE THE THREE PLACEHOLDER REFERENCES.</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[["DROP OPENS", openAt, setOpenAt], ["BALLOT OPENS", votingAt, setVotingAt], ["REVEAL / VOTE CLOSE", revealAt, setRevealAt]].map(([label, value, setter]) => (
              <label key={String(label)} className="mono text-[9px]">{String(label)}
                <input type="datetime-local" value={String(value)} onChange={(event) => (setter as (value: string) => void)(event.target.value)} className="field mt-2 text-[10px]" required />
              </label>
            ))}
          </div>
          <label className="mono flex items-start gap-3 border-t hairline pt-4 text-[10px]"><input type="checkbox" checked={purge} onChange={(event) => setPurge(event.target.checked)} /><span>PURGE NON-WINNING ARTWORK AFTER REVEAL</span></label>
          <button type="submit" disabled={busy || (selectedNumber !== null && (drops.find((drop) => drop.dropNumber === selectedNumber)?._count?.sessions ?? 0) > 0)} className="accent-button mono w-full px-3 py-4 text-[10px] font-bold tracking-wider disabled:opacity-40">{busy ? "SAVING..." : selectedNumber ? "SAVE DROP EDIT" : "CREATE DROP DRAFT"}</button>
          <div className="border-t hairline pt-4">
            <p className="mono mb-3 text-[10px]">PREVIEW SANDBOX {"//"} {skin.toUpperCase()}</p>
            <div className="vault-grid panel min-h-32 p-5" data-skin={skin}>
              <p className="mono accent text-[9px]">DROP {String(number).padStart(3, "0")} {"//"} {skin.toUpperCase()}</p>
              <p className="mt-2 text-2xl font-bold">{title || "Untitled drop"}<span className="accent">.</span></p>
            </div>
          </div>
        </form>

        <div className="space-y-6">
          <section className="panel p-5">
            <p className="mono muted text-[10px] tracking-wider">DROP REGISTRY</p>
            <div className="mt-3 space-y-2">{drops.map((drop) => <button type="button" key={drop.id} onClick={() => loadDrop(drop)} className={`ui-button flex w-full items-center justify-between gap-3 p-3 text-left ${selectedNumber === drop.dropNumber ? "border-[var(--accent)]" : ""}`}>
              <span><span className="mono block text-xs">DROP {String(drop.dropNumber).padStart(3, "0")} {"//"} {drop.title}</span><span className="mono muted mt-1 block text-[9px]">{drop.skinTheme} · {drop.status}</span></span>
              <span className="mono muted text-right text-[9px]">{drop._count?.submissions ?? 0} ENTRIES<br />{drop._count?.votes ?? 0} VOTES</span>
            </button>)}</div>
          </section>

          <section className="panel space-y-3 p-5">
            <p className="mono muted text-[10px] tracking-wider">CLASSIFIED DISPATCH // RESEND</p>
            <p className="text-sm">Active, non-suppressed recipients: <strong>{recipientCount}</strong></p>
            <button type="button" onClick={() => void dispatch("test")} disabled={!selectedNumber} className="ui-button mono w-full px-3 py-3 text-[10px] disabled:opacity-40">SEND TEST TO ADMIN EMAIL</button>
            {role !== "MODERATOR" && <>
              <label className="mono flex items-center gap-2 text-[10px]"><input type="checkbox" checked={confirmCount} onChange={(event) => setConfirmCount(event.target.checked)} />I CONFIRM THE EXACT RECIPIENT COUNT</label>
              <input aria-label="Confirmed recipient count" type="number" min="0" value={count} onChange={(event) => { setCount(Number(event.target.value)); setConfirmCount(false); }} className="field mono text-xs" />
              <button type="button" onClick={() => void dispatch("dispatch")} disabled={!selectedNumber || !confirmCount} className="accent-button mono w-full px-3 py-3 text-[10px] disabled:opacity-40">SEND CLASSIFIED DISPATCH</button>
            </>}
            <p className="mono muted text-[9px] leading-5">Without RESEND_API_KEY and EMAIL_FROM, development logs a preview only. Nothing is sent.</p>
          </section>
        </div>
      </div>

      <section className="panel p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><p className="mono muted text-[10px] tracking-wider">EMERGENCY CONTROLS</p><h2 className="mt-2 text-xl font-bold">Active drop {activeDrop ? `// ${String(activeDrop.dropNumber).padStart(3, "0")}` : "// NONE"}</h2><p className="muted mt-2 text-sm">Live sessions: {monitor.activeSessions} {"//"} Lockout: {status.lockoutPaused ? "PAUSED" : "ARMED"}</p></div>
          <div className="flex flex-wrap gap-2">
            {role !== "MODERATOR" && <>
              <button type="button" disabled={!activeDrop} onClick={() => void emergency("extend", { minutes: 5 })} className="ui-button mono px-3 py-3 text-[9px] disabled:opacity-40">EXTEND ACTIVE SPRINTS +5M</button>
              <button type="button" disabled={!activeDrop} onClick={() => void emergency("pause-lockout", { paused: !status.lockoutPaused })} className="ui-button mono px-3 py-3 text-[9px] disabled:opacity-40">{status.lockoutPaused ? "RESUME LOCKOUT" : "PAUSE LOCKOUT"}</button>
            </>}
          </div>
        </div>
        {activeDrop && <div className="mt-5 grid gap-8 border-t hairline pt-5 lg:grid-cols-2">
          <div>
            <p className="mono mb-2 text-[10px]">BLIND VOTING VELOCITY // LAST 24H</p>
            {status.voteVelocity.length ? status.voteVelocity.map((point) => <p key={point.time} className="mono muted flex justify-between py-1 text-[10px]"><span>{new Date(point.time).toISOString().slice(11, 16)} UTC</span><span>{point.count} SEALED VOTE(S)</span></p>) : <p className="mono muted text-[10px]">NO VOTES IN THE LAST 24 HOURS</p>}
          </div>
          <DisqualificationForm entries={submissions} onDisqualify={(submissionId, reason) => emergency("disqualify", { submissionId, reason })} />
        </div>}
      </section>
    </div>
  );
}

function DisqualificationForm({ entries, onDisqualify }: { entries: Entry[]; onDisqualify: (submissionId: string, reason: string) => Promise<void> }) {
  const [submissionId, setSubmissionId] = useState("");
  const [reason, setReason] = useState("");
  return (
    <form onSubmit={(event) => { event.preventDefault(); void onDisqualify(submissionId, reason); }} className="space-y-3">
      <p className="mono text-[10px]">DISQUALIFY ENTRY {"//"} REASON REQUIRED</p>
      <select value={submissionId} onChange={(event) => setSubmissionId(event.target.value)} className="field mono text-[10px]" required>
        <option value="">SELECT ENTRY</option>{entries.filter((entry) => !entry.disqualified).map((entry) => <option key={entry.id} value={entry.id}>ENTRY {entry.id.slice(0, 8).toUpperCase()} {"//"} CREATOR #{String(entry.memberNumber).padStart(3, "0")}</option>)}
      </select>
      <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} required className="field min-h-20" placeholder="Reason for disqualification" />
      <button type="submit" disabled={!submissionId || !reason.trim()} className="ui-button mono px-3 py-3 text-[9px] disabled:opacity-40">RECORD DISQUALIFICATION</button>
    </form>
  );
}
