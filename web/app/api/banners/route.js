import { and, asc, desc, eq, isNull, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { banners } from "@/db/schema";
import { getSessionUser, json } from "@/lib/session";
import { randomUUID } from "node:crypto";

export const dynamic = "force-dynamic";

function now() {
  return new Date();
}

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const all = sp.get("all") === "1";
  const user = await getSessionUser().catch(() => null);
  const isAdmin = user?.role === "admin";

  const db = getDb();
  const t = now();
  const conds = [];
  if (!(all && isAdmin)) {
    conds.push(eq(banners.active, true));
    conds.push(or(isNull(banners.startsAt), sql`${banners.startsAt} <= ${t}`));
    conds.push(or(isNull(banners.endsAt), sql`${banners.endsAt} >= ${t}`));
  }
  const rows = await db
    .select()
    .from(banners)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(banners.sortOrder), desc(banners.createdAt));
  return json({ rows });
}

export async function POST(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  let body;
  try { body = await req.json(); } catch { return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400); }

  const title = String(body?.title || "").trim().slice(0, 200);
  if (!title) return json({ error: "ต้องระบุชื่อแบนเนอร์" }, 400);

  const db = getDb();
  const id = String(body?.id || "").trim() || `bn-${randomUUID()}`;
  const row = {
    id,
    title,
    subtitle: String(body?.subtitle || "").trim().slice(0, 500) || null,
    imageUrl: String(body?.imageUrl || "").trim().slice(0, 500) || null,
    linkUrl: String(body?.linkUrl || "").trim().slice(0, 500) || null,
    active: body?.active === undefined ? true : !!body.active,
    sortOrder: Number.isFinite(Number(body?.sortOrder)) ? Number(body.sortOrder) : 0,
    startsAt: body?.startsAt ? new Date(body.startsAt) : null,
    endsAt: body?.endsAt ? new Date(body.endsAt) : null,
    updatedAt: new Date(),
  };

  await db.insert(banners).values({ ...row, createdAt: new Date() }).onConflictDoUpdate({
    target: banners.id,
    set: {
      title: row.title,
      subtitle: row.subtitle,
      imageUrl: row.imageUrl,
      linkUrl: row.linkUrl,
      active: row.active,
      sortOrder: row.sortOrder,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      updatedAt: row.updatedAt,
    },
  });

  return json({ ok: true, id });
}

export async function DELETE(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  const id = (new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return json({ error: "ต้องระบุ id" }, 400);
  const db = getDb();
  await db.delete(banners).where(eq(banners.id, id));
  return json({ ok: true });
}
