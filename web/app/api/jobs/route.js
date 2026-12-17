import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { jobs } from "@/db/schema";
import { getSessionUser, writeAudit, json } from "@/lib/session";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = ["announce.collection", "bot.ping", "sync.catalog", "sync.orders"];

export async function GET() {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  const rows = await getDb()
    .select()
    .from(jobs)
    .orderBy(desc(jobs.createdAt))
    .limit(100);
  return json({ rows, role: user.role });
}

export async function POST(req) {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
  }

  const type = String(body?.type || "").trim();
  if (!ALLOWED_TYPES.includes(type)) {
    return json({ error: `ประเภทงานไม่รองรับ (รองรับ: ${ALLOWED_TYPES.join(", ")})` }, 400);
  }

  const p = body?.payload && typeof body.payload === "object" ? body.payload : {};
  let payload = {};

  if (type === "announce.collection") {
    const collection = String(p.collection || "").trim();
    if (!collection) return json({ error: "ต้องระบุชื่อคอลแลกชั่น" }, 400);
    payload.collection = collection.slice(0, 200);
    if (Array.isArray(p.selected) && p.selected.length) {
      payload.selected = p.selected.map((s) => String(s)).slice(0, 100);
    }
    if (p.title) payload.title = String(p.title).slice(0, 200);
    if (p.text) payload.text = String(p.text).slice(0, 1000);
    payload.ping = p.ping !== false;
  }

  const db = getDb();
  const [job] = await db
    .insert(jobs)
    .values({ type, payload, status: "queued", createdBy: user.email })
    .returning();

  await writeAudit({
    user,
    action: "job.create",
    entity: "jobs",
    entityId: job.id,
    detail: { type, payload },
    req,
  });

  return json({ job }, 201);
}
