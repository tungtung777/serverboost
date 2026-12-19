"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";

const SERVICE_LABEL = {
  shop: "ร้าน (ตั๋ว)",
  boost: "บูสต์",
  melody: "Melody Boost",
  rov: "ROV",
  ff: "Free Fire",
  robux: "Roblox",
};
const DONE = new Set(["done", "completed", "paid"]);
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
function csvCell(v) {
  const s = v === null || v === undefined ? "" : String(v);
  return `"${s.replace(/"/g, '""')}"`;
}

export default function OrdersPage() {
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [statuses, setStatuses] = useState([]);
  const [role, setRole] = useState("");
  const [needDiscordId, setNeedDiscordId] = useState(false);
  const [service, setService] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState("");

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
      setRole(d.role || "");
      setNeedDiscordId(!!d.needDiscordId);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load({ service, status, q });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, status]);

  const isStaff = role === "admin" || role === "staff";
  const total = Object.values(counts).reduce((a, b) => a + Number(b || 0), 0);

  function exportCsv() {
    const head = ["id", "service", "status", "title", "customerId", "customerName", "amount", "createdAt"];
    const lines = [head.join(",")];
    for (const o of rows) {
      lines.push([o.id, o.service, o.status, o.title, o.customerId, o.customerName, o.amount, o.createdAt].map(csvCell).join(","));
    }
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{isStaff ? "ออเดอร์ทั้งหมด" : "ออเดอร์ของฉัน"}</h1>
          <div className="sub">
            {isStaff ? "ข้อมูลซิงก์จากบอท Discord อัตโนมัติ" : "แสดงเฉพาะออเดอร์ที่ผูกกับ Discord ID ของคุณ"}
          </div>
        </div>
        {isStaff && rows.length > 0 && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={exportCsv}>
            ⬇️ ส่งออก CSV
          </button>
        )}
      </div>

      {err && <p className="error">⚠️ {err}</p>}

      {needDiscordId ? (
        <div className="card">
          <div className="empty">
            <div className="big">🔗</div>
            ยังไม่ได้ผูก Discord ID — ผูกก่อนเพื่อดูออเดอร์ของคุณ
            <div style={{ marginTop: 14 }}>
              <Link className="btn btn-sm" href="/account">
                ไปผูก Discord ID
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="toolbar">
              <div className="search">
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && load({ service, status, q })}
                  placeholder="ค้นหา ชื่อสินค้า / ลูกค้า / รหัสออเดอร์"
                />
                <button type="button" className="btn btn-sm" onClick={() => load({ service, status, q })}>
                  ค้นหา
                </button>
              </div>
              <select value={service} onChange={(e) => setService(e.target.value)}>
                <option value="">ทุกบริการ ({total})</option>
                {Object.entries(counts).map(([k, n]) => (
                  <option key={k} value={k}>
                    {SERVICE_LABEL[k] || k} ({n})
                  </option>
                ))}
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">ทุกสถานะ</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="card">
            <div className="card-title">
              <strong>รายการล่าสุด ({rows.length})</strong>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => load({ service, status, q })}>
                รีเฟรช
              </button>
            </div>
            {loading && <div className="empty">กำลังโหลด...</div>}
            {!loading && !rows.length && !err && (
              <div className="empty">
                <div className="big">🧾</div>
                ยังไม่มีออเดอร์{isStaff ? " — รอให้บอทซิงก์ หรือกดซิงก์ที่หน้าคิวงาน" : ""}
              </div>
            )}
            {!loading && rows.length > 0 && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>สินค้า / รายการ</th>
                      <th>บริการ</th>
                      <th>ลูกค้า</th>
                      <th>สถานะ</th>
                      <th>ยอดเงิน</th>
                      <th>เวลา</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((o) => (
                      <Fragment key={o.id}>
                        <tr onClick={() => setOpenId(openId === o.id ? "" : o.id)} style={{ cursor: "pointer" }}>
                          <td>
                            <b>{o.title || "-"}</b>
                            <div className="mono">{o.id}</div>
                          </td>
                          <td>
                            <span className="badge">{SERVICE_LABEL[o.service] || o.service}</span>
                          </td>
                          <td>
                            {o.customerName || "-"}
                            {o.customerId && <div className="mono">{o.customerId}</div>}
                          </td>
                          <td>
                            <span className={`badge ${badgeClass(o.status)}`}>{o.status}</span>
                          </td>
                          <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{fmtBaht(o.amount)}</td>
                          <td className="muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(o.createdAt)}</td>
                        </tr>
                        {openId === o.id && (
                          <tr>
                            <td colSpan={6}>
                              <div style={{ marginBottom: 8 }}>
                                <strong>Timeline:</strong>
                                {(() => {
                                  const flow = ["pending", "paid", "done"];
                                  const cur = String(o.status || "").toLowerCase();
                                  const idx = flow.indexOf(cur);
                                  const cancelled = cur === "cancelled" || cur === "canceled" || cur === "failed";
                                  return (
                                    <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                                      {flow.map((s, i) => {
                                        const done = !cancelled && idx >= i;
                                        return (
                                          <span key={s} className={`badge ${done ? "badge-done" : ""}`} style={{ opacity: done ? 1 : 0.4 }}>
                                            {i + 1}. {s}
                                          </span>
                                        );
                                      })}
                                      {cancelled && <span className="badge badge-failed">{cur}</span>}
                                    </div>
                                  );
                                })()}
                              </div>
                              <pre className="code">{JSON.stringify(o.payload, null, 2)}</pre>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
