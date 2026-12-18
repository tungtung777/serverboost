"use client";

import { useEffect, useState } from "react";

export default function SettingsPage() {
  const [role, setRole] = useState("");
  const [withNitro, setWithNitro] = useState("");
  const [withoutNitro, setWithoutNitro] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    setErr("");
    try {
      const r = await fetch("/api/settings", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "โหลดไม่สำเร็จ");
      setRole(d.role);
      setWithNitro(String(d.settings.frame_cost_with_nitro));
      setWithoutNitro(String(d.settings.frame_cost_without_nitro));
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function save(e) {
    e.preventDefault();
    setMsg("");
    setErr("");
    setBusy(true);
    try {
      const r = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          frame_cost_with_nitro: Number(withNitro),
          frame_cost_without_nitro: Number(withoutNitro),
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
      setMsg("บันทึกแล้ว");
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
          <h1>ตั้งค่าต้นทุน</h1>
          <div className="sub">ต้นทุนกรอบรูปเริ่มต้นต่อชิ้น ใช้คำนวณกำไร</div>
        </div>
      </div>
      {err && <p className="error">⚠️ {err}</p>}
      <form className="card" onSubmit={save} style={{ maxWidth: 520 }}>
        <label>ต้นทุนกรอบรูป (มี Nitro) — บาท/ชิ้น</label>
        <input
          type="number"
          step="0.01"
          min="0"
          value={withNitro}
          onChange={(e) => setWithNitro(e.target.value)}
          disabled={role !== "admin"}
          required
        />
        <label>ต้นทุนกรอบรูป (ไม่มี Nitro) — บาท/ชิ้น</label>
        <input
          type="number"
          step="0.01"
          min="0"
          value={withoutNitro}
          onChange={(e) => setWithoutNitro(e.target.value)}
          disabled={role !== "admin"}
          required
        />
        {role === "admin" ? (
          <button type="submit" disabled={busy}>
            {busy ? "กำลังบันทึก..." : "บันทึก"}
          </button>
        ) : (
          <p className="muted">ดูได้อย่างเดียว — แก้ไขต้องเป็น admin</p>
        )}
        {msg && <p className="ok">✅ {msg}</p>}
      </form>
    </>
  );
}
