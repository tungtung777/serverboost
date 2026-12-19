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
    await db.execute(sql`ALTER TABLE "user" ADD COLUMN IF NOT EXISTS tier text NOT NULL DEFAULT 'member'`);
    await db.execute(sql`UPDATE "user" SET tier = 'member' WHERE tier IS NULL`);
    return json({ ok: true, message: "tier column ready" });
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
}
export async function GET(req) { return POST(req); }