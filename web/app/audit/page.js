"use client";

import { useEffect, useState, useCallback } from "react";

export default function AuditPage() {
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/audit", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "โหลดไม่สำเร็จ");
      setRows(d.rows || []);
      setErr("");
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <main>
      <h1>ประวัติการแก้ไข (Audit log)</h1>
      {err && <p className="error">⚠️ {err}</p>}
      <div className="card">
        <div className="row">
          <strong>ล่าสุด ({rows.length})</strong>
          <button className="btn-small" type="button" onClick={load}>
            รีเฟรช
          </button>
        </div>
        {loading && <p className="muted">กำลังโหลด...</p>}
        {!loading && !rows.length && !err && <p className="muted">ยังไม่มีประวัติ</p>}
        {rows.map((r) => (
          <div className="job" key={r.id}>
            <div className="row">
              <span>
                <b>{r.action}</b>{" "}
                {r.entity ? <span className="muted">{r.entity}{r.entityId ? `:${r.entityId}` : ""}</span> : null}
              </span>
              <span className="muted">{new Date(r.createdAt).toLocaleString("th-TH")}</span>
            </div>
            <div className="muted">โดย {r.userEmail || "-"}{r.ip ? ` · ${r.ip}` : ""}</div>
            {r.detail && <pre className="code">{JSON.stringify(r.detail)}</pre>}
          </div>
        ))}
      </div>
    </main>
  );
}
