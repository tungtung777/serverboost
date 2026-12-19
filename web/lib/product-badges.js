// ป้ายสถานะสินค้า (ใช้ได้ทั้งฝั่ง server และ client)
const LOW_STOCK = 5;

export function stockInfo(stock) {
  if (stock === null || stock === undefined || stock === "") return null;
  const n = Number(stock);
  if (!Number.isFinite(n)) return null;
  if (n <= 0) return { text: "สินค้าหมด", cls: "stock-badge out", canBuy: false };
  if (n <= LOW_STOCK) return { text: `เหลือน้อย ${n} ชิ้น`, cls: "stock-badge low", canBuy: true };
  return { text: "มีสินค้าพร้อมส่ง", cls: "stock-badge in", canBuy: true };
}

// เลือกสื่อที่จะแสดงบนการ์ดสินค้า: วิดีโอ (มี poster เป็นรูปนิ่ง) หรือรูปภาพ
// URL วิดีโอของ Discord บางอันไม่มีนามสกุลไฟล์ (เช่น .../bundle-fg-video/...) จึงตรวจจากคำว่า video ด้วย
export function productMedia(p) {
  const videoUrl = String(p?.videoUrl || "").trim();
  const imageUrl = String(p?.imageUrl || "").trim();
  const isVideoUrl = (u) => /\.(mp4|webm|mov|ogg)(\?|$)/i.test(u) || /\/video\/|-video\//i.test(u);
  if (videoUrl && isVideoUrl(videoUrl)) return { type: "video", src: videoUrl, poster: imageUrl || undefined };
  const img = imageUrl || videoUrl;
  if (img) return { type: "image", src: img };
  return null;
}

// ป้าย "ใหม่" จาก timestamp ของ Discord snowflake (30 วันล่าสุด)
export function isNewProduct(id) {
  try {
    const ts = Number((BigInt(String(id)) >> 22n) + 1420070400000n);
    return Number.isFinite(ts) && Date.now() - ts < 30 * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

// ราคาขายจากเรทพาเนล Discord: เมลพาส (ไม่มี Nitro) / เมลพาส (มี Nitro) / ลิงก์ของขวัญ
// ถ้ายังไม่มีราคาจากพาเนล ใช้ราคา Discord เดิมเป็นตัวสำรอง
function numOrNull(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
export function sellPrices(p) {
  // สินค้าที่ซิงก์จาก Discord (มี sku) ต้องใช้ราคาจากพาเนลเท่านั้น — ไม่มีเรท = สอบถามราคา
  // สินค้าที่แอดมินเพิ่มเองในเว็บ (ไม่มี sku) ใช้ราคาที่กรอกในฟอร์ม
  const synced = !!String(p?.sku || "").trim();
  const main = numOrNull(p?.priceMail) ?? (synced ? null : numOrNull(p?.price));
  const nitro = numOrNull(p?.priceMailNitro) ?? (synced ? null : numOrNull(p?.priceNitro));
  const gift = numOrNull(p?.priceGift);
  return { main, nitro, gift };
}
