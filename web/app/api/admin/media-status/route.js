import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getSessionUser, json } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  const db = getDb();
  const totalRes = await db.execute(sql`SELECT count(*)::int AS n FROM products`);
  const imgRes = await db.execute(sql`SELECT count(*)::int AS n FROM products WHERE image_url IS NOT NULL`);
  const vidRes = await db.execute(sql`SELECT count(*)::int AS n FROM products WHERE video_url IS NOT NULL`);
  const sampleRes = await db.execute(sql`SELECT id, sku, name, image_url, video_url FROM products ORDER BY updated_at DESC LIMIT 8`);
  const total = (totalRes?.rows || totalRes || [])[0];
  const withImg = (imgRes?.rows || imgRes || [])[0];
  const withVid = (vidRes?.rows || vidRes || [])[0];
  const sample = sampleRes?.rows || sampleRes || [];
  let mapKeys = [];
  try {
    const m = JSON.parse(readFileSync(join(process.cwd(), "data", "media-map.json"), "utf8"));
    mapKeys = Object.keys(m).slice(0, 8);
  } catch {}
  return json({
    total: total?.n ?? null,
    withImage: withImg?.n ?? null,
    withVideo: withVid?.n ?? null,
    sample,
    mediaMapKeysSample: mapKeys,
  });
}