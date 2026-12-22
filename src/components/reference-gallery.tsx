"use client";

import Image from "next/image";
import { useState } from "react";
import { X } from "lucide-react";

export type ReferenceCard = { url: string; label: string; attribution: string };

export function ReferenceGallery({ references }: { references: ReferenceCard[] }) {
  const [selected, setSelected] = useState<ReferenceCard | null>(null);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        {references.map((reference, index) => (
          <button type="button" key={reference.url} onClick={() => setSelected(reference)} className="panel p-2 text-left">
            <div className="relative aspect-[4/3] overflow-hidden">
              <Image src={reference.url} alt={`${reference.label}, ${reference.attribution}`} fill sizes="(max-width: 640px) 90vw, 30vw" className="object-cover transition-transform duration-300 hover:scale-105" />
            </div>
            <div className="mono flex justify-between gap-2 px-2 py-3 text-[10px]">
              <span>REF_0{index + 1} {"//"} {reference.label}</span><span className="muted">ZOOM</span>
            </div>
          </button>
        ))}
      </div>
      {selected && (
        <div role="dialog" aria-modal="true" aria-label={`Reference: ${selected.label}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-5" onClick={() => setSelected(null)} onKeyDown={(event) => { if (event.key === "Escape") setSelected(null); }}>
          <button type="button" aria-label="Close reference" onClick={() => setSelected(null)} className="absolute right-5 top-5 border border-white/30 p-3 text-white"><X size={20} /></button>
          <figure className="max-h-full max-w-5xl" onClick={(event) => event.stopPropagation()}>
            <Image src={selected.url} alt={`${selected.label}, ${selected.attribution}`} width={960} height={720} className="max-h-[78vh] w-auto object-contain" />
            <figcaption className="mono mt-3 text-center text-xs tracking-wider text-white">{selected.label} {"//"} {selected.attribution}</figcaption>
          </figure>
        </div>
      )}
    </>
  );
}
