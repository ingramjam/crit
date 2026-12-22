import "server-only";

export function isLocalDevMode() {
  return process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_MODE === "true";
}

export function requireLocalDevMode() {
  if (!isLocalDevMode()) {
    throw new Error("This local development feature is disabled.");
  }
}
