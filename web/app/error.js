"use client";

import Link from "next/link";

export default function GlobalError({ reset }) {
  return (
    <div className="card" style={{ textAlign: "center", padding: "56px 24px" }}>
      <h1 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 800 }}>หน้านี้โหลดไม่สำเร็จ</h1>
      <p className="muted" style={{ margin: "0 auto 18px", maxWidth: 420 }}>
        ระบบขัดข้องชั่วคราว ลองโหลดใหม่อีกครั้ง หรือกลับไปหน้าแรก
      </p>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
        <button type="button" className="btn btn-sm" style={{ width: "auto" }} onClick={() => reset()}>
          ลองอีกครั้ง
        </button>
        <Link className="btn btn-sm btn-ghost" href="/">
          กลับหน้าแรก
        </Link>
      </div>
    </div>
  );
}
