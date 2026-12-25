import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isConfigured = Boolean(url && key && !url.includes("YOUR-PROJECT"));
export const supabase = createClient(url || "http://localhost:1", key || "missing");

/** Call a database function and throw a readable error if it fails. */
export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(readable(error.message));
  return data as T;
}

/** Unwrap a table query the same way. */
export async function run<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(readable(error.message));
  return data;
}

function readable(message: string) {
  if (/fetch|network|load failed/i.test(message)) return "No connection. Check your internet and try again";
  if (/upi_id_check/.test(message)) return "That UPI ID doesn't look right. It should look like name@bank";
  if (/check constraint/i.test(message)) return "One of those values is too long or out of range";
  if (/exceeded the maximum allowed size/i.test(message)) return "That picture is too large. Use one under 3 MB";
  if (/duplicate key/i.test(message)) return "That already exists";
  if (/row-level security|permission denied/i.test(message)) return "Only the owner can do that";
  return message;
}
