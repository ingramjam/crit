import { redirect } from "next/navigation";
import { AccessGate } from "@/components/access-gate";
import { isLocalDevMode } from "@/lib/dev-mode";
import { getMemberSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  if (await getMemberSession()) redirect("/vault/brief");
  const { token } = await params;
  return <AccessGate inviteToken={token.slice(0, 200)} localMode={isLocalDevMode()} />;
}
