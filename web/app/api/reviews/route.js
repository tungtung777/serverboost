import { desc, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getSessionUser, json } from "@/lib/session";
import { randomUUID } from "node:crypto";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const productId = (sp.get("productId") || "").trim();
  if (!productId) return json({ error: "ต้องระบุ productId" }, 400);
  const db = getDb();
  const rows = await db.execute(sql`SELECT id, product_id, user_name, rating, comment, created_at FROM reviews WHERE product_id = ${productId} ORDER BY created_at DESC LIMIT 50`);
  const list = rows?.rows || rows || [];
  return json({ rows: list });
}

export async function POST(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  let body;
  try { body = await req.json(); } catch { return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400); }
  const productId = String(body?.productId || "").trim();
  const rating = Number(body?.rating);
  const comment = String(body?.comment || "").trim().slice(0, 1000);
  if (!productId) return json({ error: "ต้องระบุสินค้า" }, 400);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) return json({ error: "ให้คะแนน 1-5" }, 400);

  const db = getDb();
  const id = `rv-${randomUUID()}`;
  await db.execute(sql`INSERT INTO reviews (id, product_id, user_id, user_name, rating, comment) VALUES (${id}, ${productId}, ${user.id}, ${user.name || user.email}, ${rating}, ${comment || null})`);
  return json({ ok: true, id });
}
