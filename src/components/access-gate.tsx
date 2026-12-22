"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function AccessGate({ inviteToken, localMode }: { inviteToken?: string; localMode: boolean }) {
  const [credential, setCredential] = useState(inviteToken ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Access was denied.");
      router.push("/vault/brief");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Access could not be verified.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="vault-grid" data-skin="obsidian">
      <main className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center px-6 py-16 sm:px-12">
        <div className="mono muted mb-8 text-[10px] tracking-[0.2em]">CRIT // CLASSIFIED MEMBER ACCESS</div>
        <div className="grid gap-12 md:grid-cols-[1.2fr_0.8fr] md:items-end">
          <section>
            <div className="mono muted text-xs tracking-[0.18em]">INVITATION ONLY <span className="accent">/</span> DROP 001</div>
            <h1 className="mt-5 text-6xl font-bold leading-[0.92] tracking-[-0.06em] sm:text-8xl">THE<br />VAULT<span className="accent">.</span></h1>
            <p className="muted mt-6 max-w-md text-base leading-7">No audience. No feed. Just fifteen minutes and three references. Enter your passphrase or single-use invite token to proceed.</p>
          </section>
          <form onSubmit={submit} className="panel space-y-5 p-6 sm:p-8">
            <label htmlFor="credential" className="mono block text-[10px] tracking-[0.16em]">MEMBER PASSPHRASE / MAGIC INVITE TOKEN</label>
            <input id="credential" name="credential" autoComplete="one-time-code" autoCapitalize="off" spellCheck={false} required maxLength={200} value={credential} onChange={(event) => setCredential(event.target.value)} className="field mono text-sm tracking-wider" placeholder="ENTER CREDENTIAL" />
            {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
            <button type="submit" disabled={busy || !credential.trim()} className="accent-button mono w-full px-4 py-4 text-xs font-bold tracking-[0.18em] disabled:cursor-not-allowed disabled:opacity-40">{busy ? "VERIFYING..." : "VERIFY ACCESS"}</button>
            {localMode && <p className="mono muted text-[10px] leading-5">LOCAL PREVIEW: PASSPHRASES CRIT-001-VAULT THROUGH CRIT-006-VAULT. SINGLE-USE TOKEN: DEMO-INVITE-002.</p>}
          </form>
        </div>
        <div className="mono muted mt-16 border-t hairline pt-4 text-[9px] tracking-[0.16em]">NO PUBLIC PROFILES. NO OPEN ENROLLMENT. NO EXTENSIONS.</div>
      </main>
    </div>
  );
}
