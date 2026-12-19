import { and, or, ilike, desc, eq, count, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, products } from "@/db/schema";
import { getSessionUser, json } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);

  const db = getDb();
  let tier = user.tier || "member";
  if (!user.tier) {
    try {
      const uRows = await db.execute(sql`SELECT tier FROM "user" WHERE id = ${user.id} LIMIT 1`);
      const u = (uRows?.rows || uRows || [])[0];
      if (u?.tier) tier = u.tier;
    } catch {}
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
  }

  const items = Array.isArray(body?.items) ? body.items : [];
  if (!items.length) return json({ error: "ตะกร้าว่าง" }, 400);

  const ids = items.map((i) => String(i?.id || "").trim()).filter(Boolean);
  if (!ids.length) return json({ error: "ไม่พบสินค้า" }, 400);

  const prods = await db.select().from(products).where(inArray(products.id, ids));
  // products imported? need import
  const map = new Map(prods.map((p) => [p.id, p]));

  let amount = 0;
  const resolved = [];
  for (const it of items) {
    const id = String(it?.id || "").trim();
    const p = map.get(id);
    if (!p) return json({ error: `ไม่พบสินค้า ${id}` }, 400);
    const qty = Math.max(1, Number(it?.qty) || 1);
    if (p.stock !== null && p.stock !== undefined && Number(p.stock) < qty) {
      return json({ error: `สินค้า "${p.name}" มีสต็อกไม่พอ (เหลือ ${p.stock})` }, 400);
    }
    const price = p.priceMail != null ? Number(p.priceMail) : (String(p.sku || "").trim() ? 0 : Number(p.price) || 0);
    if (!(price > 0)) return json({ error: `สินค้า "${p.name}" ยังไม่มีราคาในเรท — สอบถามแอดมิน` }, 400);
    amount += price * qty;
    resolved.push({ id, name: p.name, price, qty, imageUrl: p.imageUrl || p.videoUrl || null });
  }

  // decrement stock
  for (const r of resolved) {
    const p = map.get(r.id);
    if (p.stock !== null && p.stock !== undefined) {
      await db.update(products).set({ stock: Number(p.stock) - r.qty, updatedAt: new Date() }).where(eq(products.id, r.id));
    }
  }

  const { randomUUID } = await import("node:crypto");
  const id = `WEB-${Date.now()}-${randomUUID().slice(0, 8)}`;
  // coupon
  let discount = 0;
  let couponCode = null;
  const codeRaw = String(body?.couponCode || "").trim().toUpperCase();
  if (codeRaw) {
    const cRows = await db.execute(sql`SELECT * FROM coupons WHERE code = ${codeRaw} LIMIT 1`);
    const cList = cRows?.rows || cRows || [];
    const c = cList[0];
    if (!c) return json({ error: "ไม่พบคูปอง" }, 400);
    if (!c.active) return json({ error: "คูปองถูกปิดใช้งาน" }, 400);
    if (c.expires_at && new Date(c.expires_at) < new Date()) return json({ error: "คูปองหมดอายุ" }, 400);
    if (c.max_uses !== null && Number(c.used_count) >= Number(c.max_uses)) return json({ error: "คูปองใช้ครบแล้ว" }, 400);
    if (c.min_amount !== null && amount < Number(c.min_amount)) return json({ error: `ยอดขั้นต่ำ ${Number(c.min_amount).toLocaleString("th-TH")} ฿` }, 400);
    if (c.type === "percent") discount = (amount * Number(c.value)) / 100;
    else discount = Number(c.value);
    if (discount > amount) discount = amount;
    couponCode = c.code;
    await db.execute(sql`UPDATE coupons SET used_count = used_count + 1 WHERE code = ${c.code}`);
  }

  const tierPercent = tier === "vvip" ? 0.1 : tier === "vip" ? 0.05 : 0;
  const tierDiscount = amount * tierPercent;
  const finalAmount = Math.max(0, amount - discount - tierDiscount);
  const title = resolved.length === 1 ? resolved[0].name : `สั่งซื้อ ${resolved.length} รายการ`;

  await db.insert(orders).values({
    id,
    service: "shop",
    status: "pending",
    title,
    customerId: String(user.discordId || user.id).trim(),
    customerName: user.name || user.email,
    amount: finalAmount.toFixed(2),
    payload: { items: resolved, paymentMethod: body?.paymentMethod || "bank", couponCode, discount, tier, tierDiscount },
  });

  // Discord webhook notification (best-effort)
  const webhook = process.env.DISCORD_WEBHOOK_URL;
  if (webhook) {
    try {
      await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: `🛒 ออเดอร์ใหม่จากเว็บ: ${title} — ${finalAmount.toFixed(2)} ฿ (${user.name || user.email})`,
        }),
      });
    } catch {}
  }

  return json({ ok: true, id, discount });
}

export async function GET(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);

  const isStaff = user.role === "admin" || user.role === "staff";
  const sp = new URL(req.url).searchParams;
  const service = (sp.get("service") || "").trim();
  const status = (sp.get("status") || "").trim();
  const q = (sp.get("q") || "").trim();
  const limitRaw = Number(sp.get("limit"));
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.trunc(limitRaw), 200) : 100;

  // ลูกค้าเห็นเฉพาะออเดอร์ที่ผูกกับ Discord ID ของตัวเอง — พนักงาน/แอดมินเห็นทั้งหมด
  const baseConds = [];
  if (!isStaff) {
    if (!user.discordId) {
      return json({ rows: [], counts: {}, statuses: [], role: user.role, needDiscordId: true });
    }
    baseConds.push(eq(orders.customerId, String(user.discordId).trim()));
  }

  const conds = [...baseConds];
  if (service) conds.push(eq(orders.service, service));
  if (status) conds.push(eq(orders.status, status));
  if (q) {
    const pat = `%${q.replace(/[%_]/g, "")}%`;
    conds.push(
      or(
        ilike(orders.id, pat),
        ilike(orders.title, pat),
        ilike(orders.customerId, pat),
        ilike(orders.customerName, pat),
      ),
    );
  }

  const db = getDb();
  const [rows, groups, statusRows] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(orders.createdAt))
      .limit(limit),
    db
      .select({ service: orders.service, n: count() })
      .from(orders)
      .where(baseConds.length ? and(...baseConds) : undefined)
      .groupBy(orders.service),
    db
      .selectDistinct({ status: orders.status })
      .from(orders)
      .where(baseConds.length ? and(...baseConds) : undefined),
  ]);

  return json({
    rows,
    counts: Object.fromEntries(groups.map((g) => [g.service, Number(g.n) || 0])),
    statuses: statusRows.map((r) => r.status).filter(Boolean),
    role: user.role,
  });
}
