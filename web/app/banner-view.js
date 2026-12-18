"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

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
        const inner = (
          <div className="banner" style={{ marginBottom: 0 }}>
            {b.imageUrl && (
              <img src={b.imageUrl} alt={b.title} style={{ width: 120, height: 70, objectFit: "cover", borderRadius: 12, flexShrink: 0 }} />
            )}
            <div style={{ flex: 1 }}>
              <h2>{b.title}</h2>
              {b.subtitle && <p>{b.subtitle}</p>}
            </div>
            {b.linkUrl && <span className="btn btn-sm">ดูเพิ่มเติม →</span>}
          </div>
        );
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
