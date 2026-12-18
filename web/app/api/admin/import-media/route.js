import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getSessionUser, json } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  let map;
  try {
    const p = join(process.cwd(), "data", "media-map.json");
    map = JSON.parse(readFileSync(p, "utf8"));
  } catch (e) {
    return json({ error: "ไม่พบไฟล์ media-map.json: " + String(e?.message || e) }, 500);
  }

  const db = getDb();
  let updated = 0;
  for (const [skuId, m] of Object.entries(map)) {
    try {
      const r = await db.execute(sql`
        UPDATE products
        SET image_url = COALESCE(${m.i ?? null}, image_url),
            video_url = COALESCE(${m.v ?? null}, video_url),
            updated_at = NOW()
        WHERE sku = ${skuId} OR id = ${skuId}
        RETURNING id
      `);
      const rows = r?.rows || r || [];
      updated += rows.length;
    } catch (e) {
      // continue
    }
  }
  return json({ ok: true, entries: Object.keys(map).length, updated });
}

export async function GET(req) {
  return POST(req);
}