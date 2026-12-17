import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import { checkBotKey, json } from "@/lib/session";

export const dynamic = "force-dynamic";

function toDate(v) {
  if (!v) return new Date();
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function toAmount(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : null;
}

// บอทส่งออเดอร์ขึ้นเว็บ: POST /api/bot/sync/orders  { orders: [{ id, service, status, title, customerId, customerName, amount, createdAt, payload }] }
export async function POST(req) {
  if (!checkBotKey(req)) return json({ error: "unauthorized" }, 401);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad json" }, 400);
  }
  const raw = Array.isArray(body?.orders) ? body.orders : null;
  if (!raw) return json({ error: "ต้องส่ง orders เป็นรายการ" }, 400);
  if (raw.length > 300) return json({ error: "ส่งได้ครั้งละไม่เกิน 300 รายการ" }, 400);

  const rows = [];
  const seen = new Set();
  for (const o of raw) {
    const id = String(o?.id || "").trim().slice(0, 200);
    const service = String(o?.service || "").trim().slice(0, 40);
    if (!id || !service || seen.has(id)) continue;
    seen.add(id);
    rows.push({
      id,
      service,
      status: String(o?.status || "open").trim().toLowerCase().slice(0, 40),
      title: String(o?.title || "").trim().slice(0, 300) || null,
      customerId: String(o?.customerId || "").trim().slice(0, 100) || null,
      customerName: String(o?.customerName || "").trim().slice(0, 200) || null,
      amount: toAmount(o?.amount),
      payload: o?.payload && typeof o.payload === "object" ? o.payload : {},
      createdAt: toDate(o?.createdAt),
    });
  }
  if (!rows.length) return json({ ok: true, upserted: 0 });

  await getDb()
    .insert(orders)
    .values(rows)
    .onConflictDoUpdate({
      target: orders.id,
      set: {
        service: sql`excluded.service`,
        status: sql`excluded.status`,
        title: sql`excluded.title`,
        customerId: sql`excluded.customer_id`,
        customerName: sql`excluded.customer_name`,
        amount: sql`excluded.amount`,
        payload: sql`excluded.payload`,
        updatedAt: sql`now()`,
      },
    });

  return json({ ok: true, upserted: rows.length });
}
