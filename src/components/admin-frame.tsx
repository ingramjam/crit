import Link from "next/link";

export function AdminFrame({ children, memberNumber }: { children: React.ReactNode; memberNumber: number }) {
  return (
    <div className="vault-grid" data-skin="obsidian">
      <header className="border-b hairline">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-10">
          <div>
            <Link href="/vault/brief" className="text-sm font-bold tracking-[0.12em] text-inherit no-underline">CRIT {"//"} THE VAULT</Link>
            <p className="mono muted mt-1 text-[9px] tracking-[0.16em]">ISOLATED CONTROL PLANE // ADMIN #{String(memberNumber).padStart(3, "0")}</p>
          </div>
          <nav aria-label="Admin control plane" className="flex flex-wrap gap-3">
            <Link className="vault-link mono text-[10px] tracking-wider" href="/admin/members">MEMBERS</Link>
            <Link className="vault-link mono text-[10px] tracking-wider" href="/admin/drops">DROPS</Link>
            <Link className="vault-link mono text-[10px] tracking-wider" href="/admin/audit">AUDIT LOG</Link>
            <Link className="vault-link mono text-[10px] tracking-wider" href="/vault/brief">EXIT ADMIN</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto min-h-[calc(100vh-74px)] max-w-[1440px] px-5 py-8 sm:px-10 sm:py-12">{children}</main>
    </div>
  );
}
