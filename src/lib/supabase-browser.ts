"use client";

import { createClient } from "@supabase/supabase-js";
import { STORAGE_BUCKET } from "@/lib/storage-config";

export function getSupabaseBrowserStorage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Supabase browser storage is not configured.");
  return createClient(url, anonKey).storage.from(STORAGE_BUCKET);
}
