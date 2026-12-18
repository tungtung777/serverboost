import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { neon } from "@neondatabase/serverless";

const __dirname = dirname(fileURLToPath(import.meta.url));
const shopPath = join(__dirname, "..", "..", "discord_shop.json");

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const sql = neon(dbUrl);
const data = JSON.parse(readFileSync(shopPath, "utf8"));

// Build map: sku_id -> { image, video }
const mediaMap = new Map();
const cats = data.main_shop_categories || [];
for (const cat of cats) {
  for (const prod of cat.products || []) {
    for (const item of prod.items || []) {
      const skuId = item.sku_id;
      if (!skuId) continue;
      const image = item.thumbnailPreviewSrc || item.reducedMotionSrc || null;
      const firstEffect = (item.effects && item.effects[0] && item.effects[0].src) || null;
      const video = firstEffect;
      if (image || video) {
        mediaMap.set(skuId, { image, video });
      }
    }
  }
}

console.log("mapped skus:", mediaMap.size);

let updated = 0;
for (const [skuId, m] of mediaMap) {
  const res = await sql`
    UPDATE products
    SET image_url = COALESCE(${m.image}, image_url),
        video_url = COALESCE(${m.video}, video_url),
        updated_at = NOW()
    WHERE sku = ${skuId} OR id = ${skuId}
  `;
  updated += res.length || 0;
}
console.log("done, rows touched approx:", updated);
"