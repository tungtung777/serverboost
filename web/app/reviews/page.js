"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

function fmtDate(v) {
  if (!v) return "";
  try { return new Date(v).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }); } catch { return String(v); }
}

export default function ReviewsPage() {
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/reviews/discord", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setRows(d.rows || []);
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>รีวิวจาก Discord</h1>
          <div className="sub">รีวิวจริงจากลูกค้าในห้องรีวิว Discord</div>
        </div>
        <Link className="btn btn-sm btn-ghost" href="/shop">ไปร้านค้า</Link>
      </div>
      {err && <p className="error">⚠️ {err}</p>}
      {loading && <div className="empty">กำลังโหลด...</div>}
      {!loading && !rows.length && !err && <div className="empty"><div className="big">⭐</div>ยังไม่มีรีวิว</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
        {rows.map((r) => (
          <div className="card" key={r.id}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              {r.avatar ? <img src={r.avatar} alt="" style={{ width: 36, height: 36, borderRadius: "50%" }} /> : <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#cfe4ff", display: "flex", alignItems: "center", justifyContent: "center" }}>👤</div>}
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{r.author}</div>
                <div className="muted" style={{ fontSize: 11 }}>{fmtDate(r.timestamp)}</div>
              </div>
            </div>
            {r.content && <div style={{ lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{r.content}</div>}
            {r.attachments?.length > 0 && (
              <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
                {r.attachments.map((a, i) => (
                  a.type?.startsWith("image") ? (
                    <img key={i} src={a.url} alt={a.name} style={{ maxWidth: "100%", borderRadius: 8 }} />
                  ) : (
                    <a key={i} href={a.url} target="_blank" rel="noreferrer" className="btn btn-sm btn-ghost">{a.name}</a>
                  )
                ))}
              </div>
            )}
            {r.reactions?.length > 0 && (
              <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
                {r.reactions.map((rx, i) => (
                  <span key={i} className="badge">{rx.emoji} {rx.count}</span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}