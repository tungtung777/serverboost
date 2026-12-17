import { headers } from "next/headers";
import { getAuth } from "./auth";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";

/** ผู้ใช้ปัจจุบันจาก session cookie (null ถ้ายังไม่ล็อกอิน/DB ใช้ไม่ได้) */
export async function getSessionUser() {
  try {
    const session = await getAuth().api.getSession({ headers: await headers() });
    return session?.user || null;
  } catch {
    return null;
  }
}

export function json(data, status = 200) {
  return Response.json(data, { status });
}

/** บันทึก audit log (ไม่ throw ถ้าเขียนไม่สำเร็จ) */
export async function writeAudit({ user, action, entity, entityId, detail, req }) {
  try {
    const ip =
      req?.headers?.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req?.headers?.get("x-real-ip") ||
      null;
    await getDb().insert(auditLogs).values({
      userId: user?.id || null,
      userEmail: user?.email || "system",
      action,
      entity: entity || null,
      entityId: entityId != null ? String(entityId) : null,
      detail: detail ?? null,
      ip,
    });
  } catch (e) {
    console.error("[audit]", e.message);
  }
}

/** ตรวจคีย์ของบอท (header x-bot-key) */
export function checkBotKey(req) {
  const expected = (process.env.BOT_API_KEY || "").trim();
  const got = (req.headers.get("x-bot-key") || "").trim();
  return !!expected && got === expected;
}
