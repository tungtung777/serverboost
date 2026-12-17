import { or, ilike, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { skuCosts } from "@/db/schema";
import { getSessionUser, writeAudit, json } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);

  const q = (new URL(req.url).searchParams.get("q") || "").trim();
  const db = getDb();
  let rows;
  if (q) {
    const pat = `%${q.replace(/[%_]/g, "")}%`;
    rows = await db
      .select()
      .from(skuCosts)
      .where(
        or(
          ilike(skuCosts.skuId, pat),
          ilike(skuCosts.name, pat),
          ilike(skuCosts.collectionId, pat),
        ),
      )
      .orderBy(desc(skuCosts.updatedAt))
      .limit(50);
  } else {
    rows = await db
      .select()
      .from(skuCosts)
      .orderBy(desc(skuCosts.updatedAt))
      .limit(50);
  }
  return json({ rows });
}

function toCost(v) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return n.toFixed(2);
}

export async function PUT(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
  }
  const skuId = String(body?.skuId || "").trim();
  if (!skuId) return json({ error: "ต้องระบุ skuId" }, 400);

  const unitsRaw = body.units === undefined || body.units === "" ? 1 : Number(body.units);
  if (!Number.isInteger(unitsRaw) || unitsRaw < 1) {
    return json({ error: "units ต้องเป็นจำนวนเต็มตั้งแต่ 1" }, 400);
  }
  const costWithNitro = toCost(body.costWithNitro);
  const costWithoutNitro = toCost(body.costWithoutNitro);
  if (Number.isNaN(costWithNitro) || Number.isNaN(costWithoutNitro)) {
    return json({ error: "ต้นทุนต้องเป็นตัวเลขไม่ติดลบ" }, 400);
  }

  const db = getDb();
  const existing = await db
    .select()
    .from(skuCosts)
    .where(eq(skuCosts.skuId, skuId))
    .limit(1);
  const old = existing[0] || null;

  const row = {
    skuId,
    collectionId: body.collectionId !== undefined ? String(body.collectionId || "") || null : old?.collectionId ?? null,
    name: body.name !== undefined ? String(body.name || "") || null : old?.name ?? null,
    units: unitsRaw,
    costWithNitro: costWithNitro === undefined ? old?.costWithNitro ?? null : costWithNitro,
    costWithoutNitro: costWithoutNitro === undefined ? old?.costWithoutNitro ?? null : costWithoutNitro,
    updatedBy: user.email,
    updatedAt: new Date(),
  };

  await db
    .insert(skuCosts)
    .values(row)
    .onConflictDoUpdate({
      target: skuCosts.skuId,
      set: {
        collectionId: row.collectionId,
        name: row.name,
        units: row.units,
        costWithNitro: row.costWithNitro,
        costWithoutNitro: row.costWithoutNitro,
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt,
      },
    });

  await writeAudit({
    user,
    action: "cost.update",
    entity: "sku_costs",
    entityId: skuId,
    detail: { before: old, after: row },
    req,
  });

  return json({ ok: true, row });
}
