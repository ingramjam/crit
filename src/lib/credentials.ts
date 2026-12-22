import { createHmac } from "node:crypto";

export function hashPassphrase(passphrase: string) {
  const pepper = process.env.PASSPHRASE_PEPPER;
  if (!pepper || pepper.length < 32) {
    throw new Error("PASSPHRASE_PEPPER must contain at least 32 characters.");
  }
  return createHmac("sha256", pepper).update("crit-passphrase\0").update(passphrase.trim()).digest("hex");
}
