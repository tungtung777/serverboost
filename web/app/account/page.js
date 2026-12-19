"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const ROLE_LABEL = { admin: "ผู้ดูแลระบบ (admin)", staff: "พนักงาน (staff)", customer: "ลูกค้า (customer)" };

export default function AccountPage() {
  const [me, setMe] = useState(null);
  const [name, setName] = useState("");
  const [discordId, setDiscordId] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          setMe(d.user);
          setName(d.user.name || "");
          setDiscordId(d.user.discordId || "");
        } else {
          setErr(d.error || "โหลดข้อมูลไม่สำเร็จ");
        }
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, []);

  async function save(e) {
    e.preventDefault();
    setMsg("");
    setErr("");
    setBusy(true);
    try {
      const r = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, discordId }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
      setMe(d.user);
      setDiscordId(d.user.discordId || "");
      setMsg("บันทึกข้อมูลแล้ว");
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="empty">กำลังโหลด...</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>บัญชีของฉัน</h1>
          <div className="sub">จัดการข้อมูลส่วนตัวและผูก Discord ID เพื่อดูออเดอร์</div>
        </div>
      </div>

      <div className="grid2">
        <form className="card" onSubmit={save}>
          <div className="card-title">
            <strong>ข้อมูลส่วนตัว</strong>
          </div>
          <label>อีเมล (ใช้เข้าสู่ระบบ)</label>
          <input value={me?.email || ""} disabled />
          <label>สิทธิ์การใช้งาน</label>
          <input value={ROLE_LABEL[me?.role] || me?.role || "-"} disabled />
          <label>ระดับสมาชิก (Tier)</label>
          <input value={me?.tier || "none"} disabled />
          <label htmlFor="acc-name">ชื่อที่แสดง</label>
          <input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} required />
          <label htmlFor="acc-discord">Discord ID</label>
          <input
            id="acc-discord"
            value={discordId}
            onChange={(e) => setDiscordId(e.target.value)}
            placeholder="เช่น 123456789012345678"
            inputMode="numeric"
          />
          <p className="muted" style={{ marginTop: -6, marginBottom: 14 }}>
            วิธีดู Discord ID: เปิด Discord → ตั้งค่า → ขั้นสูง → เปิด Developer Mode → คลิกขวาที่ชื่อตัวเอง → Copy User ID
          </p>
          <div className="btn-row">
            <button type="submit" disabled={busy}>
              {busy ? "กำลังบันทึก..." : "บันทึก"}
            </button>
            <Link className="btn btn-ghost btn-sm" href="/orders">
              ดูออเดอร์ของฉัน
            </Link>
          </div>
          {msg && <p className="ok">✅ {msg}</p>}
          {err && <p className="error">⚠️ {err}</p>}
        </form>

        <div className="card">
          <div className="card-title">
            <strong>ทางลัด</strong>
          </div>
          <div className="btn-row" style={{ marginBottom: 10 }}>
            <Link className="btn btn-sm" href="/orders">ประวัติออเดอร์</Link>
            <Link className="btn btn-sm btn-ghost" href="/wishlist">Wishlist</Link>
            <Link className="btn btn-sm btn-ghost" href="/support">ซัพพอร์ต</Link>
            <a className="btn btn-sm btn-ghost" href={process.env.NEXT_PUBLIC_DISCORD_INVITE || "#"} target="_blank" rel="noopener noreferrer">
              เติมเงิน (Discord)
            </a>
          </div>
          <p className="muted" style={{ lineHeight: 1.7, marginTop: 6 }}>
            เติมเครดิต/ชำระเงินทำผ่าน Discord ของ SERVERBOOST — กดปุ่ม “เติมเงิน (Discord)” เพื่อติดต่อทีมงาน
          </p>
        </div>

        <div className="card">
          <div className="card-title">
            <strong>วิธีใช้งาน</strong>
          </div>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            🛍️ <b>หน้าร้านค้า</b> — ดูสินค้าและราคาล่าสุดของ SERVERBOOST
            <br />
            🧾 <b>ออเดอร์ของฉัน</b> — หลังผูก Discord ID ระบบจะแสดงออเดอร์ทั้งหมดที่คุณสั่งผ่านบอท Discord
            <br />
            🎫 การสั่งซื้อและชำระเงินทำผ่านห้องตั๋วใน Discord เหมือนเดิม
          </p>
        </div>
      </div>
    </>
  );
}
