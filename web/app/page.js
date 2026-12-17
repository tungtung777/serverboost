import { headers } from "next/headers";
import Link from "next/link";
import { count, eq, sql } from "drizzle-orm";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/db";
import { jobs, orders as ordersTable } from "@/db/schema";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let user = null;
  let error = null;
  let stats = null;

  try {
    const session = await getAuth().api.getSession({ headers: await headers() });
    user = session?.user || null;
    if (user) {
      const db = getDb();
      const [[queued], [running], [done], [ordersCount]] = await Promise.all([
        db.select({ n: count() }).from(jobs).where(eq(jobs.status, "queued")),
        db.select({ n: count() }).from(jobs).where(eq(jobs.status, "running")),
        db.select({ n: count() }).from(jobs).where(eq(jobs.status, "done")),
        db.select({ n: count() }).from(ordersTable),
      ]);
      stats = { queued: queued?.n ?? 0, running: running?.n ?? 0, done: done?.n ?? 0, orders: ordersCount?.n ?? 0 };
    }
  } catch (e) {
    error = e?.message || "เชื่อมต่อฐานข้อมูลไม่ได้";
  }

  if (!user) {
    return (
      <main>
        <h1>SERVERBOOST Web</h1>
        <div className="card">
          {error ? (
            <>
              <p className="error">⚠️ {error}</p>
              <p className="muted">ตั้งค่า DATABASE_URL ใน .env ก่อน แล้วรีสตาร์ทเซิร์ฟเวอร์</p>
            </>
          ) : (
            <>
              <p>ยังไม่ได้เข้าสู่ระบบ</p>
              <Link href="/login">ไปหน้าเข้าสู่ระบบ</Link>
            </>
          )}
        </div>
      </main>
    );
  }

  return (
    <main>
      <h1>SERVERBOOST Web</h1>
      <div className="card">
        <p>สวัสดี {user.name || user.email}</p>
        <p className="muted">
          สิทธิ์: {user.role === "admin" ? "ผู้ดูแล (admin)" : "พนักงาน (staff)"}
        </p>
      </div>
      <div className="grid">
        <Link className="card link-card" href="/jobs">
          <strong>คิวงาน / ประกาศ</strong>
          <span className="muted">
            รอ {stats.queued} · กำลังทำ {stats.running} · เสร็จ {stats.done}
          </span>
        </Link>
        <Link className="card link-card" href="/settings">
          <strong>ตั้งค่าต้นทุน</strong>
          <span className="muted">ต้นทุนกรอบรูป มี/ไม่มี Nitro</span>
        </Link>
        <Link className="card link-card" href="/costs">
          <strong>ต้นทุน SKU</strong>
          <span className="muted">ค้นหาและแก้ต้นทุนรายชิ้น</span>
        </Link>
        <Link className="card link-card" href="/orders">
          <strong>ออเดอร์</strong>
          <span className="muted">ทั้งหมด {stats.orders} รายการ (ซิงก์จากบอท)</span>
        </Link>
        {user.role === "admin" && (
          <Link className="card link-card" href="/audit">
            <strong>ประวัติการแก้ไข</strong>
            <span className="muted">Audit log</span>
          </Link>
        )}
      </div>
    </main>
  );
}
