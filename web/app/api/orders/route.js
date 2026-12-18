import { and, or, ilike, desc, eq, count } from "drizzle-orm";
import { getDb } from "@/db";
import { orders } from "@/db/schema";
import { getSessionUser, json } from "@/lib/session";

export const dynamic = "force-dynamic";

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
