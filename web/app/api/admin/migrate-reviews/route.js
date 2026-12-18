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
      CREATE TABLE IF NOT EXISTS reviews (
        id text PRIMARY KEY,
        product_id text NOT NULL,
        user_id text,
        user_name text,
        rating integer NOT NULL,
        comment text,
        created_at timestamp with time zone NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS reviews_product_idx ON reviews(product_id, created_at)`);
    return json({ ok: true, message: "reviews table ready" });
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
}
export async function GET(req) { return POST(req); }
