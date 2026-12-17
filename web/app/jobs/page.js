"use client";

import { useEffect, useState, useCallback } from "react";

const STATUS_LABEL = {
  queued: "รอคิว",
  running: "กำลังทำ",
  done: "เสร็จแล้ว",
  failed: "ไม่สำเร็จ",
};

function fmtDate(v) {
  if (!v) return "-";
  try {
    return new Date(v).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "medium" });
  } catch {
    return String(v);
  }
}

export default function JobsPage() {
  const [role, setRole] = useState("");
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // ฟอร์มสร้างงาน
  const [type, setType] = useState("announce.collection");
  const [collection, setCollection] = useState("");
  const [selected, setSelected] = useState("");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [ping, setPing] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/jobs", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "โหลดไม่สำเร็จ");
      setRows(d.rows || []);
      setRole(d.role || "");
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function create(e) {
    e.preventDefault();
    setMsg("");
    setErr("");
    setBusy(true);
    try {
      const payload = {};
      if (type === "announce.collection") {
        payload.collection = collection;
        if (selected.trim()) {
          payload.selected = selected
            .split(/[\n,]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        }
        if (title.trim()) payload.title = title;
        if (text.trim()) payload.text = text;
        payload.ping = ping;
      }
      const r = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, payload }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "สร้างงานไม่สำเร็จ");
      setMsg(`ส่งงานเข้าคิวแล้ว (${d.job.id.slice(0, 8)})`);
      setCollection("");
      setSelected("");
      setTitle("");
      setText("");
      load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>คิวงาน / ประกาศ</h1>
      {err && <p className="error">⚠️ {err}</p>}

      {role === "admin" ? (
        <form className="card" onSubmit={create}>
          <label>ประเภทงาน</label>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="announce.collection">ประกาศคอลแลกชั่น (announce.collection)</option>
            <option value="bot.ping">ทดสอบว่าบอทออนไลน์ (bot.ping)</option>
            <option value="sync.catalog">ซิงก์สินค้า/ต้นทุนจากบอท (sync.catalog)</option>
            <option value="sync.orders">ซิงก์ออเดอร์จากบอท (sync.orders)</option>
          </select>

          {type === "announce.collection" && (
            <>
              <label>ชื่อคอลแลกชั่น</label>
              <input
                value={collection}
                onChange={(e) => setCollection(e.target.value)}
                placeholder="เช่น Winter Hello Kitty And Friends"
                required
              />
              <label>SKU ที่จะเลือก (ไม่ต้องกรอก = ทุกบันเดิลในคอลแลกชั่น)</label>
              <textarea
                rows={2}
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
                placeholder="คั่นด้วย , หรือขึ้นบรรทัดใหม่"
              />
              <label>หัวข้อ (ไม่บังคับ)</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
              <label>ข้อความเสริม (ไม่บังคับ)</label>
              <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} />
              <label className="check">
                <input type="checkbox" checked={ping} onChange={(e) => setPing(e.target.checked)} />
                แท็กยศแจ้งเตือน
              </label>
            </>
          )}

          <button type="submit" disabled={busy}>
            {busy ? "กำลังส่ง..." : "ส่งงานเข้าคิว"}
          </button>
          <p className="muted">บอทจะรับงานไปทำภายในไม่กี่วินาที (ต้องมีบอทรันอยู่)</p>
          {msg && <p className="ok">{msg}</p>}
        </form>
      ) : (
        <p className="muted">ดูรายการได้อย่างเดียว — สร้างงานต้องเป็น admin</p>
      )}

      <div className="card">
        <div className="row">
          <strong>รายการล่าสุด ({rows.length})</strong>
          <button className="btn-small" type="button" onClick={load}>
            รีเฟรช
          </button>
        </div>
        {!rows.length && <p className="muted">ยังไม่มีงาน</p>}
        {rows.map((j) => (
          <div className="job" key={j.id}>
            <div className="row">
              <span>
                <b>{j.type}</b>{" "}
                <span className={`badge badge-${j.status}`}>{STATUS_LABEL[j.status] || j.status}</span>
              </span>
              <span className="muted">{fmtDate(j.createdAt)}</span>
            </div>
            <div className="muted">
              {j.id.slice(0, 8)} · โดย {j.createdBy || "-"}
              {j.finishedAt ? ` · จบ ${fmtDate(j.finishedAt)}` : ""}
            </div>
            <pre className="code">{JSON.stringify(j.payload)}</pre>
            {j.result && <pre className="code">ผล: {JSON.stringify(j.result)}</pre>}
            {j.error && <p className="error">ข้อผิดพลาด: {j.error}</p>}
          </div>
        ))}
      </div>
    </main>
  );
}
