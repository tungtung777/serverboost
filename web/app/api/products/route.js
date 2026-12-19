import { and, or, ilike, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import { getSessionUser, writeAudit, json } from "@/lib/session";

export const dynamic = "force-dynamic";

function toPrice(v) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return n.toFixed(2);
}

export async function GET(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  const isAdmin = user.role === "admin";

  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") || "").trim();
  const collection = (sp.get("collection") || "").trim();
  const kind = (sp.get("kind") || "").trim();
  const sort = (sp.get("sort") || "newest").trim();
  const priceMin = sp.get("priceMin");
  const priceMax = sp.get("priceMax");

  const conds = [];
  if (!isAdmin) conds.push(eq(products.active, true));
  if (collection) conds.push(eq(products.collection, collection));
  if (kind) conds.push(eq(products.kind, kind));
  if (priceMin !== null && priceMin !== "" && Number.isFinite(Number(priceMin))) conds.push(sql`COALESCE(${products.priceMail}, ${products.price}) >= ${Number(priceMin)}`);
  if (priceMax !== null && priceMax !== "" && Number.isFinite(Number(priceMax))) conds.push(sql`COALESCE(${products.priceMail}, ${products.price}) <= ${Number(priceMax)}`);
  if (q) {
    const tokens = q.split(/\s+/).map((t) => t.trim()).filter(Boolean);
    for (const tok of tokens) {
      const pat = `%${tok.replace(/[%_]/g, "")}%`;
      conds.push(or(
        ilike(products.name, pat),
        ilike(products.collection, pat),
        ilike(products.sku, pat),
        ilike(products.kind, pat),
      ));
    }
  }

  const db = getDb();
  let rows, colRows, kindRows;
  try {
    [rows, colRows, kindRows] = await Promise.all([
    db
      .select()
      .from(products)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(
        sort === "price_asc" ? sql`COALESCE(${products.priceMail}, ${products.price}) asc` :
        sort === "price_desc" ? sql`COALESCE(${products.priceMail}, ${products.price}) desc` :
        sort === "name" ? products.name :
        sql`${products.id}::bigint desc`
      )
      .limit(300),
    db
      .select({ collection: products.collection, n: sql`count(*)::int` })
      .from(products)
      .where(isAdmin ? undefined : eq(products.active, true))
      .groupBy(products.collection)
      .orderBy(desc(sql`count(*)`)),
    db
      .selectDistinct({ kind: products.kind })
      .from(products)
      .where(isAdmin ? undefined : eq(products.active, true)),
  ]);

    const now = Date.now();
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    const rowsWithNew = (rows || []).map((r) => {
      let isNew = false;
      try {
        const id = BigInt(String(r.id));
        const ts = Number((id >> 22n) + 1420070400000n);
        if (Number.isFinite(ts) && now - ts < thirtyDays) isNew = true;
      } catch {}
      return { ...r, isNew };
    });

    return json({
      rows: rowsWithNew,
      collections: colRows.filter((c) => c.collection).map((c) => ({ name: c.collection, n: c.n })),
      kinds: kindRows.map((k) => k.kind).filter(Boolean),
      role: user.role,
    });
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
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

  const name = String(body?.name || "").trim().slice(0, 200);
  if (!name) return json({ error: "ต้องระบุชื่อสินค้า" }, 400);
  const sku = String(body?.sku || "").trim().slice(0, 120) || null;
  const id = String(body?.id || sku || "").trim().slice(0, 120);
  if (!id) return json({ error: "ต้องระบุรหัสสินค้า (id หรือ sku)" }, 400);

  const price = toPrice(body?.price);
  const priceNitro = toPrice(body?.priceNitro);
  const imageUrl = body?.imageUrl === undefined ? undefined : (String(body.imageUrl || "").trim().slice(0, 500) || null);
  const videoUrl = body?.videoUrl === undefined ? undefined : (String(body.videoUrl || "").trim().slice(0, 500) || null);
  const stock = body?.stock === undefined ? undefined : (body?.stock === null || body?.stock === "" ? null : (Number.isFinite(Number(body.stock)) ? Math.trunc(Number(body.stock)) : NaN));
  if (Number.isNaN(price) || Number.isNaN(priceNitro) || Number.isNaN(stock)) {
    return json({ error: "ราคา/สต็อกต้องเป็นตัวเลขไม่ติดลบ" }, 400);
  }

  const db = getDb();
  const [old] = await db.select().from(products).where(eq(products.id, id)).limit(1);

  const row = {
    id,
    sku: sku ?? old?.sku ?? null,
    name,
    collection: String(body?.collection || "").trim().slice(0, 200) || null,
    kind: String(body?.kind || "").trim().slice(0, 80) || null,
    price: price === undefined ? old?.price ?? null : price,
    priceNitro: priceNitro === undefined ? old?.priceNitro ?? null : priceNitro,
    imageUrl: imageUrl === undefined ? old?.imageUrl ?? null : imageUrl,
    videoUrl: videoUrl === undefined ? old?.videoUrl ?? null : videoUrl,
    stock: stock === undefined ? old?.stock ?? null : stock,
    active: body?.active === undefined ? old?.active ?? true : !!body.active,
    updatedBy: user.email,
    updatedAt: new Date(),
  };

  await db
    .insert(products)
    .values(row)
    .onConflictDoUpdate({
      target: products.id,
      set: {
        sku: row.sku,
        name: row.name,
        collection: row.collection,
        kind: row.kind,
        price: row.price,
        priceNitro: row.priceNitro,
        imageUrl: row.imageUrl,
        videoUrl: row.videoUrl,
        stock: row.stock,
        active: row.active,
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt,
      },
    });

  await writeAudit({
    user,
    action: old ? "product.update" : "product.create",
    entity: "products",
    entityId: id,
    detail: { before: old || null, after: row },
    req,
  });

  return json({ ok: true, row });
}

export async function DELETE(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  const id = (new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return json({ error: "ต้องระบุ id" }, 400);
  const db = getDb();
  const [old] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  await db.delete(products).where(eq(products.id, id));
  await writeAudit({
    user,
    action: "product.delete",
    entity: "products",
    entityId: id,
    detail: { before: old || null },
    req,
  });
  return json({ ok: true });
}
