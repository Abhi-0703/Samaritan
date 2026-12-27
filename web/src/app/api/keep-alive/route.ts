import { connection } from "next/server";

/**
 * Called four times a day by the Vercel cron jobs in web/vercel.json, so the free Supabase project is never idle for
 * 7 days and paused. See D-033 in docs/decisions.md.
 *
 * There are two independent routes to the database, because either can fail on its own:
 * - Supabase directly. Asking its storage service for a public file makes it look the bucket up in Postgres. The bucket is
 *   private, so the answer is always "Bucket not found"; the query is the point, and no key is needed.
 * - The app's own API. Render's front door can answer automated requests with a robot check while the free server sleeps,
 *   so this one is best effort.
 */
export const maxDuration = 120;

const SUPABASE_URL = "https://osdbfczveztykgkgndls.supabase.co";
const API_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "");
const DIRECT_REQUESTS = 5;
const API_PATHS = ["/rules", "/agents", "/stats/overview"];
const API_ATTEMPTS = 5;
const API_RETRY_MS = 12_000;

async function get(url: string): Promise<{ status: number; body: string }> {
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    return { status: res.status, body: await res.text() };
  } catch {
    return { status: 0, body: "" };
  }
}

/** How many requests the storage service answered after asking the database. A paused project answers differently. */
async function touchSupabase(): Promise<number> {
  const stamp = Date.now();
  const answers = await Promise.all(
    Array.from({ length: DIRECT_REQUESTS }, (_, i) => get(`${SUPABASE_URL}/storage/v1/object/public/call-audio/keep-alive?t=${stamp}-${i}`)),
  );
  return answers.filter((a) => a.body.includes("NoSuchBucket")).length;
}

/** How many API paths answered. The first one is retried, because the free server takes about a minute to wake. */
async function touchApi(): Promise<number> {
  if (!API_URL.startsWith("https://")) return 0;
  for (let attempt = 1; (await get(API_URL + API_PATHS[0])).status !== 200; attempt++) {
    if (attempt >= API_ATTEMPTS) return 0;
    await new Promise((resolve) => setTimeout(resolve, API_RETRY_MS));
  }
  const rest = await Promise.all(API_PATHS.slice(1).map((path) => get(API_URL + path)));
  return 1 + rest.filter((a) => a.status === 200).length;
}

export async function GET() {
  await connection(); // run on every request, never at build time
  const [supabase, api] = await Promise.all([touchSupabase(), touchApi()]);
  const ok = supabase > 0 || api > 0;
  // A failure answers 503, so it shows up as an error in the Vercel logs.
  return Response.json({ ok, supabase_answers: supabase, api_answers: api }, { status: ok ? 200 : 503 });
}
