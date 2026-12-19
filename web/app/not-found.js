import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card" style={{ textAlign: "center", padding: "56px 24px" }}>
      <div className="hero-eyebrow" style={{ background: "var(--accent-soft)", color: "var(--accent-deep)", borderColor: "var(--border)" }}>
        404
      </div>
      <h1 style={{ margin: "14px 0 8px", fontSize: 26, fontWeight: 800 }}>ไม่พบหน้าที่คุณต้องการ</h1>
      <p className="muted" style={{ margin: "0 auto 18px", maxWidth: 420 }}>
        ลิงก์อาจไม่ถูกต้อง หรือหน้านี้ถูกย้ายไปแล้ว
      </p>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
        <Link className="btn btn-sm" href="/shop">ไปหน้าร้านค้า</Link>
        <Link className="btn btn-sm btn-ghost" href="/">กลับหน้าแรก</Link>
      </div>
    </div>
  );
}
