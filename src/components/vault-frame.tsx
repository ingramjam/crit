"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Volume2, VolumeX } from "lucide-react";
import { SoundEngine } from "@/lib/soundEngine";
import { skins, type Skin } from "@/lib/skins";

type AudioContextValue = { engine: SoundEngine; enabled: boolean };
const VaultAudio = createContext<AudioContextValue | null>(null);

export function useVaultAudio() {
  const value = useContext(VaultAudio);
  if (!value) throw new Error("Vault audio must be used inside the vault frame.");
  return value;
}

export function VaultFrame({
  children,
  memberNumber,
  showDevControls,
  isAdmin = false,
}: {
  children: React.ReactNode;
  memberNumber: number;
  showDevControls: boolean;
  isAdmin?: boolean;
}) {
  const [skin, setSkin] = useState<Skin>("obsidian");
  const [enabled, setEnabled] = useState(false);
  const [audioError, setAudioError] = useState("");
  const engineRef = useRef<SoundEngine | null>(null);
  const router = useRouter();

  if (!engineRef.current) engineRef.current = new SoundEngine();
  const engine = engineRef.current;
  const audioValue = useMemo(() => ({ engine, enabled }), [engine, enabled]);

  useEffect(() => {
    const stored = localStorage.getItem("crit-skin");
    if (stored && skins.includes(stored as Skin)) setSkin(stored as Skin);
    return () => { void engine.dispose(); };
  }, [engine]);

  async function toggleAudio() {
    if (enabled) {
      engine.mute();
      setEnabled(false);
      return;
    }
    try {
      await engine.enable();
      setEnabled(true);
      setAudioError("");
    } catch (error) {
      console.error("Unable to enable vault audio:", error);
      setAudioError("Audio could not be enabled.");
    }
  }

  function chooseSkin(value: string) {
    if (!skins.includes(value as Skin)) return;
    setSkin(value as Skin);
    localStorage.setItem("crit-skin", value);
  }

  async function signOut() {
    const response = await fetch("/api/signout", { method: "POST" });
    if (!response.ok) {
      setAudioError("Sign out could not be completed. Please retry.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <VaultAudio.Provider value={audioValue}>
      <div className="vault-grid" data-skin={skin}>
        <header className="sticky top-0 z-30 border-b hairline" style={{ backgroundColor: "var(--canvas)" }}>
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-10">
            <Link href="/vault/brief" className="flex items-center gap-3 text-inherit no-underline">
              <span className="flex h-9 w-9 items-center justify-center border hairline text-lg font-bold">C</span>
              <span className="text-sm font-bold tracking-[0.12em]">CRIT <span className="muted font-normal">{"//"}</span> THE VAULT</span>
              <span className="mono muted hidden text-[10px] tracking-wider sm:inline">MEMBER #{String(memberNumber).padStart(3, "0")}</span>
            </Link>
            <nav aria-label="Member navigation" className="flex flex-wrap items-center gap-2">
              <Link className="vault-link mono px-2 py-2 text-[10px] tracking-wider" href="/ballot">BALLOT</Link>
              <Link className="vault-link mono px-2 py-2 text-[10px] tracking-wider" href="/archive">ARCHIVE</Link>
              {isAdmin && <Link className="vault-link mono px-2 py-2 text-[10px] tracking-wider" href="/admin/members">ADMIN</Link>}
              {showDevControls && (
                <label className="mono flex items-center gap-2 border hairline px-2 py-2 text-[10px]">
                  SKIN
                  <select aria-label="Preview skin" value={skin} onChange={(event) => chooseSkin(event.target.value)} className="bg-transparent uppercase text-inherit">
                    {skins.map((item) => <option key={item} value={item} className="bg-black text-white">{item}</option>)}
                  </select>
                </label>
              )}
              <button type="button" className="ui-button mono flex items-center gap-2 px-3 py-2 text-[10px] tracking-wider" onClick={toggleAudio} aria-pressed={enabled}>
                {enabled ? <Volume2 size={14} /> : <VolumeX size={14} />} SOUND {enabled ? "ON" : "OFF"}
              </button>
              <button type="button" onClick={signOut} className="ui-button mono px-3 py-2 text-[10px] tracking-wider">EXIT</button>
            </nav>
          </div>
          {audioError && <p role="alert" className="mx-auto max-w-[1440px] px-5 pb-2 text-xs text-red-500 sm:px-10">{audioError}</p>}
        </header>
        <main className="mx-auto min-h-[calc(100vh-74px)] max-w-[1440px] px-5 py-8 sm:px-10 sm:py-12">{children}</main>
        <footer className="border-t hairline px-5 py-5 sm:px-10">
          <div className="mono muted mx-auto flex max-w-[1360px] justify-between gap-4 text-[9px] tracking-[0.16em]">
            <span>CRIT // THE VAULT</span><span>MAKE SOMETHING UNDER PRESSURE.</span>
          </div>
        </footer>
      </div>
    </VaultAudio.Provider>
  );
}
