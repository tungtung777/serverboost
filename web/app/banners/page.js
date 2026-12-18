"use client";

import { useCallback, useEffect, useState } from "react";

export default function BannersPage() {
  const [rows, setRows] = useState([]);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ id: "", title: "", subtitle: "", imageUrl: "", linkUrl: "", active: true, sortOrder: 0, startsAt: "", endsAt: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const r = await fetch("/api/banners?all=1", { cache: "no-store" });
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
    fetch("/api/me", { cache: "no-store" }).then((r) => r.json()).then((d) => {
      if (d.user) setRole(d.user.role || "");
    });
    load();
  }, [load]);

  const isAdmin = role === "admin";

  function openNew() {
    setForm({ id: "", title: "", subtitle: "", imageUrl: "", linkUrl: "", active: true, sortOrder: 0, startsAt: "", endsAt: "" });
    setFormOpen(true);
  }
  function openEdit(r) {
    setForm({
      id: r.id,
      title: r.title || "",
      subtitle: r.subtitle || "",
      imageUrl: r.imageUrl || "",
      linkUrl: r.linkUrl || "",
      active: !!r.active,
      sortOrder: r.sortOrder ?? 0,
      startsAt: r.startsAt ? new Date(r.startsAt).toISOString().slice(0, 16) : "",
      endsAt: r.endsAt ? new Date(r.endsAt).toISOString().slice(0, 16) : "",
    });
    setFormOpen(true);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const body = {
        ...form,
        id: form.id || undefined,
        sortOrder: Number(form.sortOrder) || 0,
        startsAt: form.startsAt || null,
        endsAt: form.endsAt || null,
      };
      const r = await fetch("/api/banners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
      setMsg("บันทึกแบนเนอร์แล้ว");
      setFormOpen(false);
      load();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (!confirm("ลบแบนเนอร์นี้?")) return;
    try {
      const r = await fetch(`/api/banners?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "ลบไม่สำเร็จ");
      setMsg("ลบแล้ว");
      load();
    } catch (e) {
      setErr(e.message);
    }
  }

  if (!isAdmin) {
    return <div className="card"><div className="empty">ต้องเป็น admin เท่านั้น</div></div>;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>แบนเนอร์ / โปรโมชั่น</h1>
          <div className="sub">จัดการแบนเนอร์ที่แสดงบนหน้าภาพรวมและร้านค้า</div>
        </div>
        <button type="button" className="btn btn-sm" onClick={openNew}>＋ เพิ่มแบนเนอร์</button>
      </div>

      {err && <p className="error">⚠️ {err}</p>}
      {msg && <p className="ok">✅ {msg}</p>}

      {formOpen && (
        <form className="card" onSubmit={save}>
          <div className="card-title">
            <strong>{form.id ? "แก้ไขแบนเนอร์" : "เพิ่มแบนเนอร์ใหม่"}</strong>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setFormOpen(false)}>ปิด</button>
          </div>
          <div className="grid2">
            <div>
              <label>ชื่อแบนเนอร์</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
              <label>คำอธิบาย (ไม่บังคับ)</label>
              <input value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} />
              <label>URL รูปแบนเนอร์ (ไม่บังคับ)</label>
              <input value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://..." />
              <label>ลิงก์เมื่อคลิก (ไม่บังคับ)</label>
              <input value={form.linkUrl} onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} placeholder="/shop หรือ https://..." />
            </div>
            <div>
              <label>ลำดับ (ตัวเลขน้อยแสดงก่อน)</label>
              <input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
              <label>เริ่มแสดง (ไม่บังคับ)</label>
              <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
              <label>สิ้นสุด (ไม่บังคับ)</label>
              <input type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
              <label className="check">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                เปิดใช้งาน
              </label>
            </div>
          </div>
          <div className="btn-row">
            <button type="submit" disabled={busy} style={{ width: "auto", minWidth: 140 }}>
              {busy ? "กำลังบันทึก..." : "บันทึก"}
            </button>
          </div>
        </form>
      )}

      {loading && <div className="empty">กำลังโหลด...</div>}
      {!loading && rows.length === 0 && (
        <div className="card"><div className="empty"><div className="big">🖼️</div>ยังไม่มีแบนเนอร์</div></div>
      )}
      {!loading && rows.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ชื่อ</th>
                  <th>รูป</th>
                  <th>ลำดับ</th>
                  <th>สถานะ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{r.title}</b>
                      {r.subtitle && <div className="muted">{r.subtitle}</div>}
                    </td>
                    <td>
                      {r.imageUrl ? <img src={r.imageUrl} alt={r.title} style={{ width: 80, height: 40, objectFit: "cover", borderRadius: 8 }} /> : "—"}
                    </td>
                    <td>{r.sortOrder}</td>
                    <td>
                      <span className={`badge ${r.active ? "badge-done" : "badge-failed"}`}>{r.active ? "เปิด" : "ปิด"}</span>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(r)}>แก้ไข</button>
                      <button type="button" className="btn btn-sm btn-ghost" style={{ color: "#fca5a5", marginLeft: 6 }} onClick={() => remove(r.id)}>ลบ</button>
                    </td>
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
