"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LockKeyhole } from "lucide-react";
import { ReferenceCard } from "@/components/reference-gallery";
import { useVaultAudio } from "@/components/vault-frame";

const protocols = [
  { number: "01", name: "THE BRIEF", text: "Three references: objects, textures, and styles. Use them literally, abstractly, or conceptually. Make anything." },
  { number: "02", name: "THE CLOCK", text: "Exactly 15:00 once initiated. Download the assets, create in your tool of choice, and upload before 00:00. No extensions." },
  { number: "03", name: "THE BALLOT", text: "A blind gallery opens after the submission window. Cast three sealed votes. Your own entry is ineligible. The winner is revealed; other work follows the drop's archive rule." },
];

export function ProtocolBrief({ dropNumber, references }: { dropNumber: number; references: ReferenceCard[] }) {
  const [checked, setChecked] = useState<boolean[]>([false, false, false]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const initiated = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  const router = useRouter();
  const { engine, enabled } = useVaultAudio();

  function acknowledge(index: number) {
    setChecked((items) => items.map((item, current) => current === index ? !item : item));
  }

  function stopHold() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if (!initiated.current) {
      setProgress(0);
      engine.stopHold();
    }
  }

  function startHold() {
    if (checked.some((item) => !item) || busy || initiated.current || timer.current) return;
    startedAt.current = performance.now();
    if (enabled) engine.startHold();
    timer.current = setInterval(() => {
      const elapsed = performance.now() - startedAt.current;
      setProgress(Math.min(100, elapsed / 20));
      if (elapsed >= 2000) {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        initiated.current = true;
        engine.stopHold();
        void initiate();
      }
    }, 20);
  }

  async function initiate() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/sprint/start", { method: "POST" });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Sprint could not be initiated.");
      router.push("/vault/live");
      router.refresh();
    } catch (cause) {
      initiated.current = false;
      setProgress(0);
      setError(cause instanceof Error ? cause.message : "Sprint could not be initiated.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        {protocols.map((protocol, index) => (
          <button type="button" key={protocol.number} onClick={() => acknowledge(index)} aria-pressed={checked[index]} className={`panel flex min-h-56 flex-col justify-between p-5 text-left transition-colors ${checked[index] ? "acknowledged" : ""}`}>
            <div className="flex items-start justify-between gap-4">
              <span className="mono accent text-xs tracking-widest">{protocol.number} {"//"}</span>
              <span className="mono muted flex items-center gap-2 text-[9px] tracking-wider">{checked[index] ? <><Check size={13} /> CLEARED</> : "TAP TO ACKNOWLEDGE"}</span>
            </div>
            <div><h2 className="mb-3 text-xl font-bold tracking-wide">{protocol.name}</h2><p className="muted text-sm leading-6">{protocol.text}</p></div>
          </button>
        ))}
      </div>

      <div className="mt-8 grid gap-6 border-t hairline pt-6 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <p className="mono muted mb-3 text-[10px] tracking-[0.16em]">DROP {String(dropNumber).padStart(3, "0")} {"//"} REFERENCE CHECK</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {references.map((reference, index) => (
              <div key={reference.url} className="mono muted flex items-center gap-2 text-[10px]">
                <LockKeyhole size={12} /> REF_0{index + 1} {"//"} {reference.label}
              </div>
            ))}
          </div>
        </div>
        <div className="w-full lg:w-80">
          <button type="button" onPointerDown={(event) => { if (event.button === 0) { event.preventDefault(); startHold(); } }} onPointerUp={stopHold} onPointerCancel={stopHold} onPointerLeave={stopHold} onKeyDown={(event) => { if (!event.repeat && (event.key === " " || event.key === "Enter")) startHold(); }} onKeyUp={stopHold} onBlur={stopHold} disabled={checked.some((item) => !item) || busy} className="accent-button mono relative w-full overflow-hidden px-3 py-5 text-xs font-bold tracking-[0.12em] disabled:cursor-not-allowed disabled:opacity-40">
            <span className="absolute inset-y-0 left-0 opacity-30" style={{ width: `${progress}%`, background: "var(--ink)" }} />
            <span className="relative">{busy ? "OPENING VAULT..." : progress > 0 ? "HOLD TO INITIATE..." : <>HOLD 2 SECONDS {"//"} INITIATE 15:00</>}</span>
          </button>
          <p className="mono muted mt-2 text-center text-[9px] tracking-wider">{checked.every(Boolean) ? "RELEASE EARLY TO ABORT" : "ACKNOWLEDGE ALL THREE PROTOCOLS TO UNLOCK"}</p>
          {error && <p role="alert" className="mt-3 text-center text-sm text-red-400">{error}</p>}
        </div>
      </div>
    </>
  );
}
