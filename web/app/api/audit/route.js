import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { getSessionUser, json } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, 401);
  if (user.role !== "admin") return json({ error: "ต้องเป็น admin เท่านั้น" }, 403);
  const rows = await getDb()
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.id))
    .limit(200);
  return json({ rows });
}
