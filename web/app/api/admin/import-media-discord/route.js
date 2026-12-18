import { getDb } from "@/db";
import { products } from "@/db/schema";
import { getSessionUser, json } from "@/lib/session";
import { eq, isNull, or } from "drizzle-orm";

export const dynamic = "force-dynamic";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchMedia(id) {
  try {
    const r = await fetch(`https://discord.com/api/v9/collectibles-products/${id}`, {
      headers: { "User-Agent": "SERVERBOOST" },
    });
    if (!r.ok) return null;
    const d = await r.json();
    const item = Array.isArray(d?.items) ? d.items[0] : null;
    const imageUrl = item?.thumbnailPreviewSrc || null;
    let videoUrl = null;
    if (Array.isArray(item?.effects) && item.effects[0]?.src) videoUrl = item.effects[0].src;
    else if (item?.reducedMotionSrc) videoUrl = item.reducedMotionSrc;
    return { imageUrl, videoUrl };
  } catch {
    return null;
  }
}

export async function POST(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  const sp = new URL(req.url).searchParams;
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 40, 1), 80);
  const offset = Math.max(Number(sp.get("offset")) || 0, 0);

  const db = getDb();
  const candidates = await db
    .select({ id: products.id, imageUrl: products.imageUrl, videoUrl: products.videoUrl })
    .from(products)
    .where(or(isNull(products.imageUrl), isNull(products.videoUrl)))
    .orderBy(products.id)
    .limit(limit)
    .offset(offset);

  let updated = 0;
  let failed = 0;
  let skipped = 0;
  for (const p of candidates) {
    const m = await fetchMedia(p.id);
    if (!m) {
      failed++;
      await sleep(100);
      continue;
    }
    const set = {};
    if (!p.imageUrl && m.imageUrl) set.imageUrl = m.imageUrl;
    if (!p.videoUrl && m.videoUrl) set.videoUrl = m.videoUrl;
    if (Object.keys(set).length === 0) {
      skipped++;
    } else {
      set.updatedAt = new Date();
      await db.update(products).set(set).where(eq(products.id, p.id));
      updated++;
    }
    await sleep(150);
  }

  return json({
    ok: true,
    processed: candidates.length,
    updated,
    skipped,
    failed,
    nextOffset: offset + candidates.length,
    done: candidates.length < limit,
  });
}
