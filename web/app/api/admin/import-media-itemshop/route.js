import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import { getSessionUser, json } from "@/lib/session";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  let shop;
  try {
    shop = JSON.parse(readFileSync(join(process.cwd(), "data", "shop.json"), "utf8"));
  } catch (e) {
    return json({ error: "ไม่พบไฟล์ data/shop.json: " + String(e?.message || e) }, 500);
  }

  const map = new Map();
  for (const sec of shop?.data?.sections || []) {
    for (const it of sec?.items || []) {
      if (it?.id && it?.images?.card) map.set(String(it.id), String(it.images.card));
    }
  }

  const db = getDb();
  const all = await db.select({ id: products.id, imageUrl: products.imageUrl }).from(products);
  let updated = 0;
  let skipped = 0;
  let missing = 0;
  for (const p of all) {
    if (p.imageUrl) {
      skipped++;
      continue;
    }
    const url = map.get(String(p.id));
    if (!url) {
      missing++;
      continue;
    }
    await db.update(products).set({ imageUrl: url, updatedAt: new Date() }).where(eq(products.id, p.id));
    updated++;
  }

  return json({ ok: true, total: all.length, updated, skipped, missing, mapped: map.size });
}
