import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getSessionUser, json } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);
  const db = getDb();
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS coupons (
        code text PRIMARY KEY,
        type text NOT NULL DEFAULT 'percent',
        value numeric(10,2) NOT NULL,
        min_amount numeric(10,2),
        max_uses integer,
        used_count integer NOT NULL DEFAULT 0,
        active boolean NOT NULL DEFAULT true,
        expires_at timestamp with time zone,
        created_at timestamp with time zone NOT NULL DEFAULT now()
      )
    `);
    return json({ ok: true, message: "coupons table ready" });
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
}
export async function GET(req) { return POST(req); }
