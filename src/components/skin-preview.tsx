"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowDownRight, LockKeyhole, Volume2, VolumeX } from "lucide-react";
import { SoundEngine } from "@/lib/soundEngine";
import { skins, type Skin } from "@/lib/skins";

const references = [
  { title: "THE OBJECT", image: "/references/object.svg", alt: "Circular abstract object" },
  { title: "THE TEXTURE", image: "/references/texture.svg", alt: "Halftone pattern with a diagonal stripe" },
  { title: "THE FORM", image: "/references/form.svg", alt: "Abstract geometric composition" },
];

export function SkinPreview() {
  const [skin, setSkin] = useState<Skin>("obsidian");
  const [soundOn, setSoundOn] = useState(false);
  const [error, setError] = useState("");
  const engine = useRef<SoundEngine | null>(null);

  useEffect(() => () => {
    const current = engine.current;
    engine.current = null;
    if (current) void current.dispose();
  }, []);

  async function toggleSound() {
    if (soundOn) {
      engine.current?.mute();
      setSoundOn(false);
      return;
    }
    try {
      engine.current ??= new SoundEngine();
      await engine.current.enable();
      setSoundOn(true);
      setError("");
    } catch (cause) {
      console.error("Unable to enable audio:", cause);
      setError("Audio could not be enabled in this browser.");
    }
  }

  function startHold() {
    if (soundOn) engine.current?.startHold();
  }

  function stopHold() {
    engine.current?.stopHold();
  }

  return (
    <div className="vault-grid" data-skin={skin}>
      <header className="border-b hairline">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-5 sm:px-10">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center border hairline text-lg font-bold">C</span>
            <span className="text-sm font-bold tracking-[0.12em]">CRIT <span className="muted font-normal">{"//"}</span> THE VAULT</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="mono muted hidden text-[10px] tracking-[0.14em] sm:block">SYSTEM PREVIEW / PHASE 01</span>
            <button type="button" onClick={toggleSound} className="ui-button mono flex items-center gap-2 px-3 py-2 text-[10px] tracking-wider" aria-pressed={soundOn}>
              {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />} SOUND {soundOn ? "ON" : "OFF"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-5 pb-16 pt-10 sm:px-10 sm:pt-16">
        <div className="mb-9 flex flex-wrap items-center justify-between gap-4 border-b hairline pb-5">
          <p className="mono muted text-[10px] tracking-[0.2em]">CLASSIFIED DESIGN SPRINT CLUB <span className="mx-2">{"//"}</span> FOUNDATION PREVIEW</p>
          <span className="mono text-[10px] tracking-[0.16em]"><span className="accent">●</span> SYSTEM ONLINE</span>
        </div>

        <div className="grid gap-10 lg:grid-cols-[1fr_290px] lg:gap-16">
          <div>
            <div className="mb-6 flex items-center gap-2">
              <span className="mono border hairline px-2 py-1 text-[10px] tracking-[0.15em]">DROP 001</span>
              <span className="mono muted text-[10px] tracking-[0.15em]">YOUR CREATIVE WINDOW AWAITS</span>
            </div>
            <h1 className="max-w-3xl text-5xl font-bold leading-[0.95] tracking-[-0.06em] sm:text-7xl xl:text-8xl">
              GREAT WORK<br /><span className="muted">DOESN&apos;T WAIT.</span>
            </h1>
            <p className="muted mt-6 max-w-lg text-base leading-7">
              Three references. Fifteen minutes. One chance to make something unexpected.
            </p>
            <div className="mt-10 flex items-end justify-between border-b hairline pb-4">
              <div>
                <p className="mono muted text-[10px] tracking-[0.18em]">THE WEEKLY DROP</p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight">The First Signal<span className="accent">.</span></h2>
              </div>
              <span className="mono muted text-[10px] tracking-widest">03 REFERENCES</span>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              {references.map((reference, index) => (
                <article key={reference.title} className="panel p-2">
                  <div className="relative aspect-[4/3] overflow-hidden">
                    <Image src={reference.image} alt={reference.alt} fill sizes="(max-width: 640px) 90vw, 260px" className="object-cover" />
                  </div>
                  <div className="flex items-center justify-between px-2 py-4">
                    <div><p className="mono muted text-[9px] tracking-[0.14em]">REF_0{index + 1}</p><p className="mono mt-1 text-[11px] tracking-wider">{reference.title}</p></div>
                    <ArrowDownRight size={17} className="muted" />
                  </div>
                </article>
              ))}
            </div>
          </div>

          <aside className="space-y-4">
            <div className="panel p-5">
              <div className="flex items-center justify-between">
                <span className="mono muted text-[10px] tracking-[0.18em]">PREVIEW CONTROLS</span>
                <LockKeyhole size={15} className="muted" />
              </div>
              <p className="mt-5 text-lg font-bold">Select a skin</p>
              <p className="muted mt-2 text-sm leading-6">Same vault. A different atmosphere every week.</p>
              <div className="mt-5 grid grid-cols-3 gap-1">
                {skins.map((option) => (
                  <button key={option} type="button" aria-pressed={skin === option} onClick={() => setSkin(option)} className="ui-button mono px-1 py-3 text-[9px] uppercase tracking-wide">{option}</button>
                ))}
              </div>
            </div>
            <div className="panel p-5">
              <p className="mono muted text-[10px] tracking-[0.18em]">AUDIO ENGINE / TEST</p>
              <p className="muted mt-3 text-sm leading-6">Turn sound on above, then preview the procedural cues.</p>
              <button type="button" disabled={!soundOn} onPointerDown={startHold} onPointerUp={stopHold} onPointerCancel={stopHold} onPointerLeave={stopHold} onKeyDown={(event) => { if (!event.repeat && (event.key === " " || event.key === "Enter")) startHold(); }} onKeyUp={stopHold} onBlur={stopHold} className="accent-button mono mt-4 w-full px-3 py-3 text-[10px] font-bold tracking-wider disabled:cursor-not-allowed disabled:opacity-40">HOLD FOR RISING TONE</button>
              <div className="mt-2 grid grid-cols-3 gap-1">
                <button type="button" disabled={!soundOn} onClick={() => engine.current?.previewTick(false)} className="ui-button mono px-1 py-3 text-[9px] disabled:opacity-40">03:00</button>
                <button type="button" disabled={!soundOn} onClick={() => engine.current?.previewTick(true)} className="ui-button mono px-1 py-3 text-[9px] disabled:opacity-40">01:00</button>
                <button type="button" disabled={!soundOn} onClick={() => engine.current?.seal()} className="ui-button mono px-1 py-3 text-[9px] disabled:opacity-40">SEAL</button>
              </div>
              {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
            </div>
            <p className="mono muted text-[10px] leading-5 tracking-wide">PHASE 01 PREVIEW ONLY. ACCESS, SPRINTS AND VOTING ARE NOT YET ENABLED.</p>
          </aside>
        </div>
      </main>
      <footer className="border-t hairline px-5 py-5 sm:px-10">
        <div className="mono muted mx-auto flex max-w-[1360px] justify-between gap-4 text-[9px] tracking-[0.16em]">
          <span>CRIT // THE VAULT</span><span>MAKE SOMETHING UNDER PRESSURE.</span>
        </div>
      </footer>
    </div>
  );
}
