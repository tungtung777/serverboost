/* สร้าง/อัปเดตตาราง products + คอลัมน์ discord_id และนำเข้าสินค้าจาก discord_shop.json
 * รัน: cd github_upload/web && node --env-file=../../web/.env scripts/migrate-seed.cjs
 */
const fs = require("fs");
const path = require("path");
const { neon } = require("@neondatabase/serverless");

const KIND_BY_TYPE = { 0: "กรอบรูป", 1: "เอฟเฟกต์โปรไฟล์", 2: "ป้ายชื่อ", 1000: "Bundles" };

function thbPrice(sku, tier) {
  const arr = sku?.prices?.[tier]?.country_prices?.prices || [];
  const e = arr.find((p) => String(p.currency).toLowerCase() === "thb");
  return e ? e.amount / Math.pow(10, e.exponent ?? 2) : null;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = neon(url);

  console.log("1) migrate schema...");
  await sql`ALTER TABLE "user" ADD COLUMN IF NOT EXISTS discord_id text`;
  await sql`ALTER TABLE "user" ALTER COLUMN role SET DEFAULT 'customer'`;
  await sql`
    CREATE TABLE IF NOT EXISTS products (
      id text PRIMARY KEY,
      sku text,
      name text NOT NULL,
      collection text,
      kind text,
      price numeric(10,2),
      price_nitro numeric(10,2),
      active boolean DEFAULT true NOT NULL,
      updated_by text,
      updated_at timestamptz DEFAULT now() NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS products_collection_idx ON products (collection)`;
  console.log("   ok");

  console.log("2) reading discord_shop.json...");
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "discord_shop.json"), "utf8"));
  const cols = raw.application_collections || raw.collections || [];
  const map = new Map();
  for (const col of cols) {
    for (const prod of col.products || []) {
      const id = String(prod.id ?? prod.name);
      if (!id || map.has(id)) continue;
      const sku = prod.skus?.[0] || {};
      const meta = sku.tenant_metadata?.collectibles || {};
      map.set(id, {
        id,
        sku: String(sku.id || prod.id),
        name: String(prod.name || "").trim(),
        collection: String(col.name || "").trim() || null,
        kind: KIND_BY_TYPE[meta.type] || "สินค้า",
        price: thbPrice(sku, "0"),
        price_nitro: thbPrice(sku, "4"),
      });
    }
  }
  const rows = [...map.values()].filter((r) => r.name);
  console.log(`   ${rows.length} products`);

  const CHUNK = 400;
  let done = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    await sql`
      INSERT INTO products (id, sku, name, collection, kind, price, price_nitro, active, updated_by)
      SELECT x.id, x.sku, x.name, x.collection, x.kind, x.price, x.price_nitro, true, 'seed'
      FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb)
        AS x(id text, sku text, name text, collection text, kind text, price numeric, price_nitro numeric)
      ON CONFLICT (id) DO UPDATE SET
        sku = EXCLUDED.sku,
        name = EXCLUDED.name,
        collection = EXCLUDED.collection,
        kind = EXCLUDED.kind,
        price = COALESCE(EXCLUDED.price, products.price),
        price_nitro = COALESCE(EXCLUDED.price_nitro, products.price_nitro),
        updated_by = 'seed',
        updated_at = now()
    `;
    done += chunk.length;
    process.stdout.write(`\r   upserted ${done}/${rows.length}`);
  }
  console.log("\n3) done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
