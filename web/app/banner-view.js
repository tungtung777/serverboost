"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

function useCountdown(endsAt) {
  const [left, setLeft] = useState("");
  useEffect(() => {
    if (!endsAt) return;
    const tick = () => {
      const diff = new Date(endsAt).getTime() - Date.now();
      if (diff <= 0) { setLeft("สิ้นสุดแล้ว"); return; }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      setLeft(`${d}ว ${h}ชม ${m}น`);
    };
    tick();
    const t = setInterval(tick, 60000);
    return () => clearInterval(t);
  }, [endsAt]);
  return left;
}

function BannerCard({ b }) {
  const cd = useCountdown(b.endsAt);
  return (
    <div className="banner" style={{ marginBottom: 0 }}>
      {b.imageUrl && (
        <img src={b.imageUrl} alt={b.title} style={{ width: 120, height: 70, objectFit: "cover", borderRadius: 12, flexShrink: 0 }} />
      )}
      <div style={{ flex: 1 }}>
        <h2>{b.title}</h2>
        {b.subtitle && <p>{b.subtitle}</p>}
        {b.endsAt && cd && <p style={{ marginTop: 4, fontWeight: 700 }}>⏳ เหลือ {cd}</p>}
      </div>
      {b.linkUrl && <span className="btn btn-sm">ดูเพิ่มเติม →</span>}
    </div>
  );
}

export default function BannerView() {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    fetch("/api/banners", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setRows(d.rows || []))
      .catch(() => {});
  }, []);

  if (!rows.length) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 18 }}>
      {rows.map((b) => {
        const inner = <BannerCard b={b} />;
        return b.linkUrl ? (
          <Link key={b.id} href={b.linkUrl} style={{ textDecoration: "none" }}>
            {inner}
          </Link>
        ) : (
          <div key={b.id}>{inner}</div>
        );
      })}
    </div>
  );
}
