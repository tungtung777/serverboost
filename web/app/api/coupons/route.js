import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getSessionUser, json } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const code = (sp.get("code") || "").trim().toUpperCase();
  const amount = Number(sp.get("amount") || 0);
  const db = getDb();

  if (code) {
    const rows = await db.execute(sql`SELECT * FROM coupons WHERE code = ${code} LIMIT 1`);
    const list = rows?.rows || rows || [];
    const c = list[0];
    if (!c) return json({ valid: false, error: "ไม่พบคูปอง" }, 404);
    if (!c.active) return json({ valid: false, error: "คูปองถูกปิดใช้งาน" }, 400);
    if (c.expires_at && new Date(c.expires_at) < new Date()) return json({ valid: false, error: "คูปองหมดอายุ" }, 400);
    if (c.max_uses !== null && Number(c.used_count) >= Number(c.max_uses)) return json({ valid: false, error: "คูปองใช้ครบแล้ว" }, 400);
    if (c.min_amount !== null && amount < Number(c.min_amount)) return json({ valid: false, error: `ยอดขั้นต่ำ ${Number(c.min_amount).toLocaleString("th-TH")} ฿` }, 400);
    let discount = 0;
    if (c.type === "percent") discount = (amount * Number(c.value)) / 100;
    else discount = Number(c.value);
    if (discount > amount) discount = amount;
    return json({ valid: true, code: c.code, type: c.type, value: Number(c.value), discount: Number(discount.toFixed(2)) });
  }

  const user = await getSessionUser();
  if (!user || user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);
  const rows = await db.execute(sql`SELECT * FROM coupons ORDER BY created_at DESC`);
  return json({ rows: rows?.rows || rows || [] });
}

export async function POST(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);
  let body;
  try { body = await req.json(); } catch { return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400); }
  const code = String(body?.code || "").trim().toUpperCase();
  if (!code) return json({ error: "ต้องระบุโค้ด" }, 400);
  const type = body?.type === "amount" ? "amount" : "percent";
  const value = Number(body?.value);
  if (!Number.isFinite(value) || value <= 0) return json({ error: "มูลค่าต้องเป็นตัวเลขมากกว่า 0" }, 400);
  const minAmount = body?.minAmount === "" || body?.minAmount === null || body?.minAmount === undefined ? null : Number(body.minAmount);
  const maxUses = body?.maxUses === "" || body?.maxUses === null || body?.maxUses === undefined ? null : Math.trunc(Number(body.maxUses));
  const expiresAt = body?.expiresAt ? new Date(body.expiresAt) : null;
  const active = body?.active === undefined ? true : !!body.active;

  const db = getDb();
  await db.execute(sql`
    INSERT INTO coupons (code, type, value, min_amount, max_uses, active, expires_at)
    VALUES (${code}, ${type}, ${value}, ${minAmount}, ${maxUses}, ${active}, ${expiresAt})
    ON CONFLICT (code) DO UPDATE SET
      type = EXCLUDED.type,
      value = EXCLUDED.value,
      min_amount = EXCLUDED.min_amount,
      max_uses = EXCLUDED.max_uses,
      active = EXCLUDED.active,
      expires_at = EXCLUDED.expires_at
  `);
  return json({ ok: true, code });
}

export async function DELETE(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);
  const code = (new URL(req.url).searchParams.get("code") || "").trim().toUpperCase();
  if (!code) return json({ error: "ต้องระบุ code" }, 400);
  const db = getDb();
  await db.execute(sql`DELETE FROM coupons WHERE code = ${code}`);
  return json({ ok: true });
}
