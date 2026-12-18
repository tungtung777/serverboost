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
      CREATE TABLE IF NOT EXISTS banners (
        id text PRIMARY KEY,
        title text NOT NULL,
        subtitle text,
        image_url text,
        link_url text,
        active boolean NOT NULL DEFAULT true,
        sort_order integer NOT NULL DEFAULT 0,
        starts_at timestamp with time zone,
        ends_at timestamp with time zone,
        created_at timestamp with time zone NOT NULL DEFAULT now(),
        updated_at timestamp with time zone NOT NULL DEFAULT now()
      )
    `);
    return json({ ok: true, message: "banners table ready" });
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
}

export async function GET(req) {
  return POST(req);
}
