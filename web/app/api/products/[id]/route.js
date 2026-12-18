import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import { getSessionUser, json } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(req, { params }) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  const id = String(params?.id || "").trim();
  if (!id) return json({ error: "ต้องระบุ id" }, 400);
  const db = getDb();
  const [row] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!row) return json({ error: "ไม่พบสินค้า" }, 404);
  if (!row.active && user.role !== "admin") return json({ error: "สินค้าไม่เปิดขาย" }, 404);
  return json({ row, role: user.role });
}
