import { redirect } from "next/navigation";
import { getMemberSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const member = await getMemberSession();
  if (!member) redirect("/");
  redirect(member.role === "MEMBER" ? "/vault/brief" : "/admin/members");
}
