"use client";

import { useCallback, useEffect, useState } from "react";

export default function CouponsPage() {
  const [rows, setRows] = useState([]);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ code: "", type: "percent", value: "", minAmount: "", maxUses: "", active: true, expiresAt: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const r = await fetch("/api/coupons", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "โหลดไม่สำเร็จ");
      setRows(d.rows || []);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then((d) => { if (d.user) setRole(d.user.role || ""); });
    load();
  }, [load]);

  const isAdmin = role === "admin";

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const r = await fetch("/api/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
      setMsg("บันทึกคูปองแล้ว");
      setFormOpen(false);
      setForm({ code: "", type: "percent", value: "", minAmount: "", maxUses: "", active: true, expiresAt: "" });
      load();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(code) {
    if (!confirm(`ลบคูปอง ${code}?`)) return;
    try {
      const r = await fetch(`/api/coupons?code=${encodeURIComponent(code)}`, { method: "DELETE" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "ลบไม่สำเร็จ");
      setMsg("ลบแล้ว");
      load();
    } catch (e) {
      setErr(e.message);
    }
  }

  if (!isAdmin) return <div className="card"><div className="empty">ต้องเป็น admin เท่านั้น</div></div>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>คูปอง / ส่วนลด</h1>
          <div className="sub">สร้างและจัดการโค้ดส่วนลด</div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setFormOpen((v) => !v)}>
          {formOpen ? "ปิด" : "＋ เพิ่มคูปอง"}
        </button>
      </div>
      {err && <p className="error">⚠️ {err}</p>}
      {msg && <p className="ok">✅ {msg}</p>}

      {formOpen && (
        <form className="card" onSubmit={save}>
          <div className="grid2">
            <div>
              <label>โค้ด</label>
              <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
              <label>ประเภท</label>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="percent">เปอร์เซ็นต์ (%)</option>
                <option value="amount">จำนวนเงิน (฿)</option>
              </select>
              <label>มูลค่า</label>
              <input type="number" min="0" step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} required />
            </div>
            <div>
              <label>ยอดขั้นต่ำ (ไม่บังคับ)</label>
              <input type="number" min="0" step="0.01" value={form.minAmount} onChange={(e) => setForm({ ...form, minAmount: e.target.value })} />
              <label>จำนวนครั้งที่ใช้ได้ (ไม่บังคับ)</label>
              <input type="number" min="0" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} />
              <label>หมดอายุ (ไม่บังคับ)</label>
              <input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
              <label className="check">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                เปิดใช้งาน
              </label>
            </div>
          </div>
          <div className="btn-row">
            <button type="submit" disabled={busy} style={{ width: "auto", minWidth: 140 }}>{busy ? "กำลังบันทึก..." : "บันทึก"}</button>
          </div>
        </form>
      )}

      {loading && <div className="empty">กำลังโหลด...</div>}
      {!loading && rows.length === 0 && <div className="card"><div className="empty">ยังไม่มีคูปอง</div></div>}
      {!loading && rows.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>โค้ด</th><th>ประเภท</th><th>มูลค่า</th><th>ใช้แล้ว</th><th>สถานะ</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.code}>
                    <td><b>{r.code}</b></td>
                    <td>{r.type === "percent" ? "เปอร์เซ็นต์" : "จำนวนเงิน"}</td>
                    <td>{r.type === "percent" ? `${r.value}%` : `${Number(r.value).toLocaleString("th-TH")} ฿`}</td>
                    <td>{r.used_count}{r.max_uses ? ` / ${r.max_uses}` : ""}</td>
                    <td><span className={`badge ${r.active ? "badge-done" : "badge-failed"}`}>{r.active ? "เปิด" : "ปิด"}</span></td>
                    <td><button type="button" className="btn btn-sm btn-ghost" style={{ color: "#fca5a5" }} onClick={() => remove(r.code)}>ลบ</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
