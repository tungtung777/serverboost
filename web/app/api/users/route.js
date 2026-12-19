import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { user as userTable } from "@/db/schema";
import { getSessionUser, writeAudit, json } from "@/lib/session";

export const dynamic = "force-dynamic";

const ROLES = ["admin", "staff", "customer"];

export async function GET() {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);
  const rows = await getDb()
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      role: userTable.role,
      tier: userTable.tier,
      discordId: userTable.discordId,
      createdAt: userTable.createdAt,
    })
    .from(userTable)
    .orderBy(desc(userTable.createdAt))
    .limit(300);
  return json({ rows });
}

export async function PATCH(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
  }
  const id = String(body?.id || "").trim();
  const role = String(body?.role || "").trim();
  const tier = body?.tier === undefined ? undefined : String(body.tier || "").trim();
  const TIERS = ["member", "vip", "vvip"];
  if (!id || !ROLES.includes(role)) return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
  if (tier !== undefined && !TIERS.includes(tier)) return json({ error: "tier ไม่ถูกต้อง" }, 400);
  if (id === user.id) return json({ error: "เปลี่ยนสิทธิ์ของตัวเองไม่ได้" }, 400);

  const db = getDb();
  const [old] = await db.select().from(userTable).where(eq(userTable.id, id)).limit(1);
  if (!old) return json({ error: "ไม่พบผู้ใช้" }, 404);

  const setObj = { role, updatedAt: new Date() };
  if (tier !== undefined) setObj.tier = tier;
  const [row] = await db
    .update(userTable)
    .set(setObj)
    .where(eq(userTable.id, id))
    .returning({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      role: userTable.role,
      tier: userTable.tier,
      discordId: userTable.discordId,
      createdAt: userTable.createdAt,
    });

  await writeAudit({
    user,
    action: "user.role",
    entity: "user",
    entityId: id,
    detail: { before: old.role, after: role },
    req,
  });
  return json({ ok: true, row });
}
