import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { checkBotKey, json } from "@/lib/session";

export const dynamic = "force-dynamic";

// บอทเรียกเพื่อขอลำดับงานถัดไป: POST /api/bot/claim  (header x-bot-key)
export async function POST(req) {
  if (!checkBotKey(req)) return json({ error: "unauthorized" }, 401);
  try {
    const res = await getDb().execute(sql`
      update jobs set status = 'running', claimed_at = now()
      where id = (
        select id from jobs where status = 'queued'
        order by created_at asc limit 1 for update skip locked
      )
      returning id, type, payload, created_at
    `);
    const job = res?.rows?.[0] || null;
    return json({ job });
  } catch (e) {
    return json({ error: e?.message || "claim failed" }, 500);
  }
}
