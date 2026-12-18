"use client";

import { useCallback, useEffect, useState } from "react";

const ACTION_LABEL = {
  "job.create": "สร้างงาน",
  "job.done": "งานสำเร็จ",
  "job.failed": "งานล้มเหลว",
  "settings.update": "แก้ตั้งค่าต้นทุน",
  "cost.update": "แก้ต้นทุน SKU",
  "product.create": "เพิ่มสินค้า",
  "product.update": "แก้สินค้า",
  "product.delete": "ลบสินค้า",
  "user.role": "เปลี่ยนสิทธิ์ผู้ใช้",
  "account.update": "แก้ข้อมูลบัญชี",
};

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
    <>
      <div className="page-head">
        <div>
          <h1>ประวัติการแก้ไข</h1>
          <div className="sub">บันทึกทุกการแก้ไขจากเว็บ (audit log)</div>
        </div>
        <button className="btn btn-sm btn-ghost" type="button" onClick={load}>
          รีเฟรช
        </button>
      </div>
      {err && <p className="error">⚠️ {err}</p>}
      <div className="card">
        <div className="card-title">
          <strong>ล่าสุด ({rows.length})</strong>
        </div>
        {loading && <div className="empty">กำลังโหลด...</div>}
        {!loading && !rows.length && !err && <div className="empty">ยังไม่มีประวัติ</div>}
        {rows.map((r) => (
          <div key={r.id} style={{ padding: "12px 0", borderTop: "1px solid var(--border-soft)" }}>
            <div className="row wrap">
              <span>
                <b>{ACTION_LABEL[r.action] || r.action}</b>{" "}
                <span className="badge">{r.action}</span>
                {r.entity ? (
                  <span className="muted">
                    {" "}· {r.entity}
                    {r.entityId ? `: ${r.entityId}` : ""}
                  </span>
                ) : null}
              </span>
              <span className="muted">{new Date(r.createdAt).toLocaleString("th-TH")}</span>
            </div>
            <div className="muted" style={{ marginTop: 3 }}>
              โดย {r.userEmail || "-"}
              {r.ip ? ` · ${r.ip}` : ""}
            </div>
            {r.detail && <pre className="code">{JSON.stringify(r.detail, null, 2)}</pre>}
          </div>
        ))}
      </div>
    </>
  );
}
