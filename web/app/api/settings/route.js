import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { settings, DEFAULT_SETTINGS } from "@/db/schema";
import { getSessionUser, writeAudit, json } from "@/lib/session";

export const dynamic = "force-dynamic";

async function readSettings() {
  const rows = await getDb().select().from(settings);
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, r.key)) {
      const n = Number(r.value);
      if (Number.isFinite(n)) out[r.key] = n;
    }
  }
  return out;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  return json({
    settings: await readSettings(),
    role: user.role,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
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

  const updates = {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (body?.[key] === undefined) continue;
    const n = Number(body[key]);
    if (!Number.isFinite(n) || n < 0) {
      return json({ error: `ค่า ${key} ต้องเป็นตัวเลขไม่ติดลบ` }, 400);
    }
    updates[key] = n;
  }
  if (!Object.keys(updates).length) return json({ error: "ไม่มีค่าที่จะบันทึก" }, 400);

  const db = getDb();
  for (const [key, value] of Object.entries(updates)) {
    await db
      .insert(settings)
      .values({ key, value, updatedBy: user.email })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value, updatedBy: user.email, updatedAt: new Date() },
      });
  }

  await writeAudit({
    user,
    action: "settings.update",
    entity: "settings",
    detail: updates,
    req,
  });
  return json({ settings: await readSettings() });
}
