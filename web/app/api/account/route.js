import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { user as userTable } from "@/db/schema";
import { getSessionUser, writeAudit, json } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function PATCH(req) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
  }

  const patch = {};
  if (body?.name !== undefined) {
    const name = String(body.name || "").trim().slice(0, 60);
    if (!name) return json({ error: "ต้องระบุชื่อ" }, 400);
    patch.name = name;
  }
  if (body?.discordId !== undefined) {
    const raw = String(body.discordId || "").trim();
    if (raw && !/^\d{5,25}$/.test(raw)) {
      return json({ error: "Discord ID ต้องเป็นตัวเลข 5-25 หลัก" }, 400);
    }
    patch.discordId = raw || null;
  }
  if (!Object.keys(patch).length) return json({ error: "ไม่มีข้อมูลที่จะบันทึก" }, 400);
  patch.updatedAt = new Date();

  const db = getDb();
  const [row] = await db
    .update(userTable)
    .set(patch)
    .where(eq(userTable.id, sessionUser.id))
    .returning({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      role: userTable.role,
      discordId: userTable.discordId,
    });

  await writeAudit({
    user: sessionUser,
    action: "account.update",
    entity: "user",
    entityId: sessionUser.id,
    detail: patch,
    req,
  });

  return json({ ok: true, user: row });
}
