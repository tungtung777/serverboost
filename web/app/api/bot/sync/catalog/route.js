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
  const prodRows = [];
  const seen = new Set();
  for (const it of raw) {
    const skuId = String(it?.skuId || "").trim().slice(0, 200);
    if (!skuId || seen.has(skuId)) continue;
    seen.add(skuId);
    const unitsRaw = Number(it?.units);
    const name = String(it?.name || "").trim().slice(0, 300) || null;
    rows.push({
      skuId,
      name,
      collectionId: String(it?.collectionId || "").trim().slice(0, 200) || null,
      units: Number.isInteger(unitsRaw) && unitsRaw >= 1 ? Math.min(unitsRaw, 1000) : 1,
    });
    const productId = String(it?.productId || "").trim().slice(0, 200);
    if (productId && name) {
      const price = it?.price === null || it?.price === undefined || it?.price === "" ? null : Number(it.price);
      const priceNitro = it?.priceNitro === null || it?.priceNitro === undefined || it?.priceNitro === "" ? null : Number(it.priceNitro);
      const sellNum = (v) => (v === null || v === undefined || v === "" ? null : (Number(v) > 0 && Number.isFinite(Number(v)) ? Number(v) : null));
      const priceMail = sellNum(it?.priceMail);
      const priceMailNitro = sellNum(it?.priceMailNitro);
      const priceGift = sellNum(it?.priceGift);
      const kind = String(it?.kind || "").trim().slice(0, 80) || null;
      let imageUrl = it?.imageUrl ? String(it.imageUrl).trim().slice(0, 500) : null;
      // ป้ายชื่อ: รูปนิ่งได้จาก sku ตรง ๆ ไม่ต้องพึ่งไฟล์ itemshop ที่ค้างอยู่
      if (!imageUrl && kind === "ป้ายชื่อ" && skuId) {
        imageUrl = `https://cdn.discordapp.com/media/v1/collectibles-shop/${skuId}/static`;
      }
      prodRows.push({
        id: productId,
        sku: skuId,
        name,
        collection: String(it?.collectionId || "").trim().slice(0, 200) || null,
        kind,
        price: Number.isFinite(price) ? price : null,
        price_nitro: Number.isFinite(priceNitro) ? priceNitro : null,
        price_mail: priceMail,
        price_mail_nitro: priceMailNitro,
        price_gift: priceGift,
        image_url: imageUrl,
        video_url: it?.videoUrl ? String(it.videoUrl).trim().slice(0, 500) : null,
      });
    }
  }
  if (!rows.length) return json({ ok: true, upserted: 0, products: 0 });

  const db = getDb();
  await db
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

  // อัปเดตตารางสินค้าที่แสดงบนเว็บ (เพิ่มสินค้าใหม่ + อัปเดตชื่อ/ราคา/รูป โดยไม่ทับค่า stock/active ที่แอดมินตั้งไว้)
  let prodUpserted = 0;
  if (prodRows.length) {
    const res = await db.execute(sql`
      INSERT INTO products (id, sku, name, collection, kind, price, price_nitro, price_mail, price_mail_nitro, price_gift, image_url, video_url, active, updated_by)
      SELECT x.id, x.sku, x.name, x.collection, x.kind, x.price, x.price_nitro, x.price_mail, x.price_mail_nitro, x.price_gift, x.image_url, x.video_url, true, 'sync'
      FROM jsonb_to_recordset(${JSON.stringify(prodRows)}::jsonb) AS x(
        id text, sku text, name text, collection text, kind text,
        price numeric, price_nitro numeric, price_mail numeric, price_mail_nitro numeric, price_gift numeric,
        image_url text, video_url text
      )
      ON CONFLICT (id) DO UPDATE SET
        sku = EXCLUDED.sku,
        name = EXCLUDED.name,
        collection = EXCLUDED.collection,
        kind = EXCLUDED.kind,
        price = COALESCE(EXCLUDED.price, products.price),
        price_nitro = COALESCE(EXCLUDED.price_nitro, products.price_nitro),
        price_mail = EXCLUDED.price_mail,
        price_mail_nitro = EXCLUDED.price_mail_nitro,
        price_gift = EXCLUDED.price_gift,
        image_url = COALESCE(NULLIF(EXCLUDED.image_url, ''), products.image_url),
        video_url = COALESCE(NULLIF(EXCLUDED.video_url, ''), products.video_url),
        updated_at = now()
    `);
    const list = res?.rows || res || [];
    prodUpserted = list.length || prodRows.length;
  }

  return json({ ok: true, upserted: rows.length, products: prodUpserted });
}
