import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { jobs } from "@/db/schema";
import { checkBotKey, writeAudit, json } from "@/lib/session";

export const dynamic = "force-dynamic";

// บอทแจ้งผลงาน: POST /api/bot/complete  { id, status: "done" | "failed", result?, error? }
export async function POST(req) {
  if (!checkBotKey(req)) return json({ error: "unauthorized" }, 401);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad json" }, 400);
  }
  const id = String(body?.id || "");
  const status = body?.status;
  if (!id || !["done", "failed"].includes(status)) {
    return json({ error: "ต้องมี id และ status เป็น done หรือ failed" }, 400);
  }

  const db = getDb();
  const [job] = await db
    .update(jobs)
    .set({
      status,
      result: body.result ?? null,
      error: status === "failed" ? String(body.error || "ไม่ทราบสาเหตุ").slice(0, 1000) : null,
      finishedAt: new Date(),
    })
    .where(and(eq(jobs.id, id), eq(jobs.status, "running")))
    .returning();

  if (!job) return json({ error: "ไม่พบงานที่กำลังรันอยู่" }, 404);

  await writeAudit({
    user: { id: null, email: "bot" },
    action: `job.${status}`,
    entity: "jobs",
    entityId: id,
    detail: { type: job.type, result: body.result ?? null, error: body.error ?? null },
    req,
  });

  return json({ ok: true, job });
}
