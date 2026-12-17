import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { skuCosts } from "@/db/schema";
import { checkBotKey, json } from "@/lib/session";

export const dynamic = "force-dynamic";

// บอทส่งแคตตาล็อกสินค้าขึ้นเว็บ: POST /api/bot/sync/catalog  { items: [{ skuId, name, collectionId, units }] }
// อัปเดตเฉพาะชื่อ/คอลแลกชั่น/จำนวนชิ้น — ไม่แตะต้นทุนที่แก้ไว้ในเว็บ
export async function POST(req) {
  if (!checkBotKey(req)) return json({ error: "unauthorized" }, 401);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad json" }, 400);
  }
  const raw = Array.isArray(body?.items) ? body.items : null;
  if (!raw) return json({ error: "ต้องส่ง items เป็นรายการ" }, 400);
  if (raw.length > 500) return json({ error: "ส่งได้ครั้งละไม่เกิน 500 รายการ" }, 400);

  const rows = [];
  const seen = new Set();
  for (const it of raw) {
    const skuId = String(it?.skuId || "").trim().slice(0, 200);
    if (!skuId || seen.has(skuId)) continue;
    seen.add(skuId);
    const unitsRaw = Number(it?.units);
    rows.push({
      skuId,
      name: String(it?.name || "").trim().slice(0, 300) || null,
      collectionId: String(it?.collectionId || "").trim().slice(0, 200) || null,
      units: Number.isInteger(unitsRaw) && unitsRaw >= 1 ? Math.min(unitsRaw, 1000) : 1,
    });
  }
  if (!rows.length) return json({ ok: true, upserted: 0 });

  await getDb()
    .insert(skuCosts)
    .values(rows)
    .onConflictDoUpdate({
      target: skuCosts.skuId,
      set: {
        name: sql`excluded.name`,
        collectionId: sql`excluded.collection_id`,
        units: sql`excluded.units`,
      },
    });

  return json({ ok: true, upserted: rows.length });
}
