"use client";

import Image from "next/image";
import { useState } from "react";

export type BallotEntry = {
  id: string;
  note: string;
  tags: string[];
  imageUrl: string;
  imageType: string;
  ownEntry: boolean;
};

export function BallotGallery({ dropNumber, entries, initialVotes }: { dropNumber: number; entries: BallotEntry[]; initialVotes: string[] }) {
  const [votes, setVotes] = useState(initialVotes);
  const [selected, setSelected] = useState<BallotEntry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function vote(entryId: string) {
    setBusy(entryId);
    setError("");
    try {
      const response = await fetch("/api/ballot/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dropNumber, submissionId: entryId }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Vote could not be recorded.");
      setVotes((current) => [...current, entryId]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Vote could not be recorded.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {error && <p role="alert" className="mb-4 text-sm text-red-400">{error}</p>}
      {entries.length === 0 ? <p className="panel muted p-8 text-center">No eligible entries are in the gallery yet.</p> : (
        <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
          {entries.map((entry, index) => (
            <article key={entry.id} className="panel mb-4 break-inside-avoid p-2">
              <button type="button" onClick={() => setSelected(entry)} className="block w-full text-left" aria-label={`Open anonymous entry ${index + 1}`}>
                {["image/png", "image/jpeg", "image/webp"].includes(entry.imageType) ? (
                  <Image src={entry.imageUrl} alt="Anonymous design submission" width={720} height={900} unoptimized className="h-auto w-full object-contain" />
                ) : (
                  <div className="mono flex aspect-[4/3] items-center justify-center bg-[var(--elevated)] text-xs tracking-widest">{entry.imageType.split("/").pop()?.toUpperCase()} {"//"} OPEN</div>
                )}
              </button>
              <div className="flex items-center justify-between gap-3 p-3">
                <span className="mono muted text-[9px] tracking-wider">{entry.tags.join(" / ") || "UNCLASSIFIED"}</span>
                <button type="button" onClick={() => void vote(entry.id)} disabled={entry.ownEntry || votes.includes(entry.id) || votes.length >= 3 || busy !== null} className="ui-button mono px-3 py-2 text-[9px] disabled:cursor-not-allowed disabled:opacity-40">
                  {entry.ownEntry ? "YOUR ENTRY" : votes.includes(entry.id) ? "VOTE SEALED" : busy === entry.id ? "SEALING..." : "CAST VOTE"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {selected && (
        <div role="dialog" aria-modal="true" aria-label="Anonymous submission" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/90 p-5" onClick={() => setSelected(null)} onKeyDown={(event) => { if (event.key === "Escape") setSelected(null); }}>
          <div className="grid w-full max-w-5xl gap-5 md:grid-cols-[1.4fr_0.8fr]" onClick={(event) => event.stopPropagation()}>
            <div className="flex min-h-64 items-center justify-center bg-black p-3">
              {["image/png", "image/jpeg", "image/webp"].includes(selected.imageType)
                ? <Image src={selected.imageUrl} alt="Anonymous design submission" width={1000} height={1200} unoptimized className="max-h-[76vh] w-auto object-contain" />
                : <a className="mono text-white underline" href={selected.imageUrl}>OPEN SUBMISSION FILE</a>}
            </div>
            <section className="panel self-center p-6">
              <p className="mono muted text-[10px] tracking-[0.16em]">ANONYMOUS ENTRY {"//"} REFERENCE NOTE</p>
              <p className="mt-4 leading-7">{selected.note}</p>
              <p className="mono muted mt-5 text-[10px]">{selected.tags.join(" / ")}</p>
              <button type="button" onClick={() => setSelected(null)} className="ui-button mono mt-7 w-full px-3 py-3 text-[10px] tracking-wider">CLOSE</button>
            </section>
          </div>
        </div>
      )}
      <p className="mono muted mt-6 text-center text-[10px] tracking-wider">VOTES SEALED {votes.length} / 3 {"//"} NO EDITS AFTER CASTING</p>
    </>
  );
}
