"use client";

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, UploadCloud } from "lucide-react";
import { ReferenceCard, ReferenceGallery } from "@/components/reference-gallery";
import { useVaultAudio } from "@/components/vault-frame";
import { getSupabaseBrowserStorage } from "@/lib/supabase-browser";

const TAGS = ["Literal", "Abstract", "Collage", "Typography", "3D", "Print"];

function formatTime(seconds: number) {
  const safe = Math.max(0, seconds);
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

export function LiveSprint({
  dropNumber,
  title,
  memberNumber,
  references,
  expiresAt,
  ballotOpensAt,
  lockoutPaused,
  initialRemaining,
  submitted: initiallySubmitted,
  showTimerJump,
}: {
  dropNumber: number;
  title: string;
  memberNumber: number;
  references: ReferenceCard[];
  expiresAt: string;
  ballotOpensAt: string;
  lockoutPaused: boolean;
  initialRemaining: number;
  submitted: boolean;
  showTimerJump: boolean;
}) {
  const [remaining, setRemaining] = useState(initiallySubmitted ? 0 : initialRemaining);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(initiallySubmitted);
  const sealed = useRef(false);
  const router = useRouter();
  const { engine } = useVaultAudio();

  useEffect(() => {
    if (submitted) {
      setRemaining(0);
      return;
    }
    const expires = Date.parse(expiresAt);
    const update = () => {
      const value = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
      setRemaining(value);
      engine.tick(value);
      if (value === 0 && !sealed.current) {
        sealed.current = true;
        engine.seal();
      }
    };
    update();
    const interval = setInterval(update, 250);
    return () => clearInterval(interval);
  }, [engine, expiresAt, submitted]);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    if (selected && selected.size > 25 * 1024 * 1024) {
      setError("File exceeds the 25 MB limit.");
      setFile(null);
      return;
    }
    setError("");
    setFile(selected);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !note.trim()) return;
    setBusy(true);
    setError("");
    try {
      let response: Response;
      if (process.env.NEXT_PUBLIC_DEV_MODE === "true") {
        const form = new FormData();
        form.set("file", file);
        form.set("referenceNote", note.trim());
        tags.forEach((tag) => form.append("tags", tag));
        response = await fetch("/api/sprint/upload", { method: "POST", body: form });
      } else {
        const intentResponse = await fetch("/api/sprint/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: file.name,
            contentType: file.type,
            size: file.size,
            referenceNote: note.trim(),
            tags,
          }),
        });
        const intent = await intentResponse.json() as { submissionId?: string; extension?: string; path?: string; token?: string; error?: string };
        if (!intentResponse.ok || !intent.submissionId || !intent.extension || !intent.path || !intent.token) {
          throw new Error(intent.error ?? "Upload could not be authorized.");
        }
        const { error: storageError } = await getSupabaseBrowserStorage().uploadToSignedUrl(intent.path, intent.token, file, {
          contentType: file.type,
          upsert: false,
        });
        if (storageError) throw storageError;
        response = await fetch("/api/sprint/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            submissionId: intent.submissionId,
            extension: intent.extension,
            referenceNote: note.trim(),
            tags,
          }),
        });
      }
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Submission failed.");
      setSubmitted(true);
      engine.seal();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Submission failed.");
    } finally {
      setBusy(false);
    }
  }

  async function jump(remainingSeconds: number) {
    const response = await fetch("/api/sprint/jump", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ remaining: remainingSeconds }),
    });
    const result = await response.json() as { error?: string };
    if (!response.ok) {
      setError(result.error ?? "Timer control failed.");
      return;
    }
    router.refresh();
  }

  const progress = Math.max(0, Math.min(100, remaining / 900 * 100));
  return (
    <div>
      <div className="fixed left-0 right-0 top-0 z-40 h-[3px]" style={{ background: "var(--border)" }}>
        <div className="h-full transition-[width] duration-300" style={{ width: `${progress}%`, background: "var(--accent)", boxShadow: "0 0 14px var(--accent)" }} />
      </div>
      <div className="mb-8 grid items-center gap-4 border-b hairline pb-5 text-center sm:grid-cols-[1fr_auto_1fr]">
        <div className="mono text-left text-xl font-bold tracking-tight">DROP {String(dropNumber).padStart(3, "0")}</div>
        <div aria-live="off" className={`mono text-4xl font-bold tracking-[0.1em] sm:text-5xl ${remaining <= 180 ? "accent" : ""}`}>{formatTime(remaining)}</div>
        <div className="mono flex items-center justify-start gap-2 text-left text-[10px] tracking-wider sm:justify-end"><span className="accent">●</span>{lockoutPaused ? "LOCKOUT PAUSED" : remaining ? "SPRINT LIVE" : "VAULT SEALED"}</div>
      </div>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div><p className="mono muted text-[10px] tracking-widest">CURRENT OPERATION</p><h1 className="mt-2 text-3xl font-bold">{title}</h1></div>
        <a href={`/api/assets/${dropNumber}`} className="ui-button mono flex items-center gap-2 px-4 py-3 text-[10px] tracking-wider"><Download size={14} /> DOWNLOAD ASSETS (.ZIP)</a>
      </div>
      <ReferenceGallery references={references} />

      {submitted ? (
        <section className="panel mt-8 border-[var(--accent)] p-8 text-center" aria-live="polite">
          <p className="mono accent text-sm tracking-[0.16em]">VAULT SEALED {"//"} ENTRY LOGGED AS #{String(memberNumber).padStart(3, "0")}</p>
          <h2 className="mt-3 text-2xl font-bold">Your entry is secured.</h2>
          <p className="muted mt-2 text-sm">BALLOT OPENS {new Date(ballotOpensAt).toLocaleString("en-US", { weekday: "long", hour: "2-digit", minute: "2-digit" }).toUpperCase()}.</p>
        </section>
      ) : remaining <= 0 && !lockoutPaused ? (
        <section className="panel mt-8 p-8 text-center" aria-live="polite">
          <p className="mono accent text-sm tracking-[0.16em]">WINDOW EXPIRED // SEE YOU AT DROP {String(dropNumber + 1).padStart(3, "0")}.</p>
          <h2 className="mt-3 text-2xl font-bold">The vault is sealed.</h2>
        </section>
      ) : (
        <form onSubmit={submit} className="panel mt-8 space-y-5 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="mono muted text-[10px] tracking-[0.16em]">SUBMISSION CHANNEL</p><h2 className="mt-1 text-xl font-bold">Transmit before the window closes.</h2></div>
            <span className="mono muted text-[10px]">MAX 25 MB</span>
          </div>
          <label htmlFor="artwork-file" className="dropzone flex min-h-40 cursor-pointer flex-col items-center justify-center gap-3 p-6 text-center">
            <UploadCloud size={26} className="accent" />
            <span className="mono text-xs tracking-wider">{file ? file.name : "SELECT OR DROP YOUR ARTWORK"}</span>
            <span className="mono muted text-[9px]">PNG / JPG / WEBP / PDF / ZIP</span>
            <input id="artwork-file" name="file" type="file" accept=".png,.jpg,.jpeg,.webp,.pdf,.zip,image/png,image/jpeg,image/webp,application/pdf,application/zip" className="sr-only" onChange={onFileChange} />
          </label>
          <label htmlFor="reference-note" className="mono block text-[10px] tracking-[0.14em]">HOW I USED THE 3 REFERENCES <span className="muted">(REQUIRED, 200 CHARACTERS MAX)</span></label>
          <textarea id="reference-note" className="field min-h-24 resize-y" maxLength={200} required value={note} onChange={(event) => setNote(event.target.value)} />
          <div>
            <p className="mono mb-2 text-[10px] tracking-[0.14em]">MEDIUM <span className="muted">(OPTIONAL)</span></p>
            <div className="flex flex-wrap gap-2">{TAGS.map((tag) => <button key={tag} type="button" aria-pressed={tags.includes(tag)} onClick={() => setTags((current) => current.includes(tag) ? current.filter((value) => value !== tag) : [...current, tag])} className="ui-button mono px-3 py-2 text-[10px]">{tag}</button>)}</div>
          </div>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <button type="submit" disabled={!file || !note.trim() || busy || remaining <= 0} className="accent-button mono w-full px-4 py-4 text-xs font-bold tracking-[0.15em] disabled:cursor-not-allowed disabled:opacity-40">{busy ? "TRANSMITTING..." : "SEAL AND SUBMIT ENTRY"}</button>
        </form>
      )}
      {showTimerJump && (
        <aside aria-label="Development timer controls" className="fixed bottom-4 right-4 z-40 panel p-3 shadow-2xl">
          <p className="mono muted mb-2 text-[9px] tracking-wider">DEV // TIMER JUMP</p>
          <div className="flex gap-1">{[[175, "02:55"], [10, "00:10"], [0, "00:00"]].map(([value, label]) => <button key={value} type="button" onClick={() => void jump(Number(value))} className="ui-button mono px-2 py-2 text-[9px]">{label}</button>)}</div>
        </aside>
      )}
    </div>
  );
}
