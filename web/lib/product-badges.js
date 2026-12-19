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

// ป้าย "ใหม่" จาก timestamp ของ Discord snowflake (30 วันล่าสุด)
export function isNewProduct(id) {
  try {
    const ts = Number((BigInt(String(id)) >> 22n) + 1420070400000n);
    return Number.isFinite(ts) && Date.now() - ts < 30 * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}
