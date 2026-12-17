"use client";

import { useEffect, useState, useCallback } from "react";

const SERVICE_LABEL = {
  shop: "ร้าน (ตั๋ว)",
  boost: "บูสต์",
  melody: "Melody Boost",
  rov: "ROV",
  ff: "Free Fire",
  robux: "Roblox",
};

const DONE = new Set(["done", "completed"]);
const BAD = new Set(["failed", "cancelled", "canceled", "refunded"]);

function badgeClass(status) {
  if (DONE.has(status)) return "badge-done";
  if (BAD.has(status)) return "badge-failed";
  return "badge-running";
}

function fmtDate(v) {
  if (!v) return "-";
  try {
    return new Date(v).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return String(v);
  }
}

function fmtBaht(v) {
  if (v === null || v === undefined || v === "") return "-";
  const n = Number(v);
  if (!Number.isFinite(n)) return "-";
  return `${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })} ฿`;
}

export default function OrdersPage() {
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [statuses, setStatuses] = useState([]);
  const [service, setService] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (f = {}) => {
    setLoading(true);
    setErr("");
    try {
      const params = new URLSearchParams();
      if (f.service) params.set("service", f.service);
      if (f.status) params.set("status", f.status);
      if (f.q) params.set("q", f.q);
      const r = await fetch(`/api/orders?${params.toString()}`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "โหลดไม่สำเร็จ");
      setRows(d.rows || []);
      setCounts(d.counts || {});
      setStatuses(d.statuses || []);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load({ service, status, q });
  }, [load, service, status]);

  const total = Object.values(counts).reduce((a, b) => a + Number(b || 0), 0);

  return (
    <main>
      <h1>ออเดอร์ที่ซิงก์จากบอท</h1>
      {err && <p className="error">⚠️ {err}</p>}

      <div className="card">
        <div className="row" style={{ flexWrap: "wrap" }}>
          <select value={service} onChange={(e) => setService(e.target.value)} style={{ maxWidth: 220 }}>
            <option value="">ทุกบริการ ({total})</option>
            {Object.entries(counts).map(([k, n]) => (
              <option key={k} value={k}>
                {SERVICE_LABEL[k] || k} ({n})
              </option>
            ))}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 200 }}>
            <option value="">ทุกสถานะ</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            load({ service, status, q });
          }}
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ค้นหา ชื่อสินค้า / ลูกค้า / รหัส"
            style={{ marginBottom: 0 }}
          />
          <button type="submit" className="btn-small">
            ค้นหา
          </button>
          <button type="button" className="btn-small" onClick={() => load({ service, status, q })}>
            รีเฟรช
          </button>
        </form>
      </div>

      <div className="card">
        <strong>รายการล่าสุด ({rows.length})</strong>
        {loading && <p className="muted">กำลังโหลด...</p>}
        {!loading && !rows.length && !err && (
          <p className="muted">ยังไม่มีออเดอร์ — กดซิงก์ออเดอร์จากหน้าคิวงาน (/jobs) หรือรอให้บอทซิงก์เอง</p>
        )}
        {rows.map((o) => (
          <div className="job" key={o.id}>
            <div className="row">
              <span>
                <b>{o.title || "-"}</b>{" "}
                <span className={`badge ${badgeClass(o.status)}`}>{o.status}</span>{" "}
                <span className="badge">{SERVICE_LABEL[o.service] || o.service}</span>
              </span>
              <span>{fmtBaht(o.amount)}</span>
            </div>
            <div className="muted">
              {fmtDate(o.createdAt)}
              {o.customerName ? ` · ${o.customerName}` : ""}
              {o.customerId ? ` · ${o.customerId}` : ""}
              {` · ${o.id}`}
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
