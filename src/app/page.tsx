import { redirect } from "next/navigation";
import { AccessGate } from "@/components/access-gate";
import { getMemberSession } from "@/lib/session";
import { isLocalDevMode } from "@/lib/dev-mode";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (await getMemberSession()) redirect("/vault/brief");
  return <AccessGate localMode={isLocalDevMode()} />;
}
