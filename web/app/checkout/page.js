"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { readCart, clearCart, cartTotal } from "@/lib/cart";

export default function CheckoutPage() {
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [mounted, setMounted] = useState(false);
  const [me, setMe] = useState(null);
  const [method, setMethod] = useState("bank");
  const [couponCode, setCouponCode] = useState("");
  const [coupon, setCoupon] = useState(null);
  const [couponErr, setCouponErr] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setMounted(true);
    setItems(readCart());
    fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.user) setMe(d.user);
        else setErr(d.error || "กรุณาเข้าสู่ระบบ");
      })
      .catch((e) => setErr(e.message));
  }, []);

  async function submit(e) {
    e.preventDefault();
    setErr("");
    setMsg("");
    if (!items.length) {
      setErr("ตะกร้าว่าง");
      return;
    }
    if (!me) {
      setErr("กรุณาเข้าสู่ระบบก่อน");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((it) => ({
            id: it.id,
            name: it.name,
            price: it.price,
            qty: it.qty,
            imageUrl: it.imageUrl,
          })),
          paymentMethod: method,
          couponCode: coupon?.code || couponCode.trim() || null,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "สร้างออเดอร์ไม่สำเร็จ");
      clearCart();
      setMsg("สร้างออเดอร์สำเร็จ");
      setTimeout(() => router.push("/orders"), 800);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const total = cartTotal(items);

  async function applyCoupon() {
    setCouponErr("");
    setCoupon(null);
    const code = couponCode.trim();
    if (!code) return;
    setCouponBusy(true);
    try {
      const r = await fetch(`/api/coupons?code=${encodeURIComponent(code)}&amount=${total}`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok || !d.valid) throw new Error(d.error || "คูปองไม่ถูกต้อง");
      setCoupon(d);
    } catch (e) {
      setCouponErr(e.message);
    } finally {
      setCouponBusy(false);
    }
  }

  const finalTotal = coupon ? Math.max(0, total - (coupon.discount || 0)) : total;

  if (!mounted) return <div className="empty">กำลังโหลด...</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ชำระเงิน</h1>
          <div className="sub">ตรวจสอบรายการก่อนยืนยันคำสั่งซื้อ</div>
        </div>
        <Link className="btn btn-sm btn-ghost" href="/cart">
          ← กลับตะกร้า
        </Link>
      </div>

      {err && <p className="error">⚠️ {err}</p>}
      {msg && <p className="ok">✅ {msg}</p>}

      {!items.length ? (
        <div className="card">
          <div className="empty">
            <div className="big">🧾</div>
            ไม่มีรายการในตะกร้า
            <div style={{ marginTop: 14 }}>
              <Link className="btn btn-sm" href="/shop">
                ไปหน้าร้านค้า
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <form className="card" onSubmit={submit}>
          <div className="card-title">
            <strong>รายการสินค้า ({items.length})</strong>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>สินค้า</th>
                  <th>ราคา</th>
                  <th>จำนวน</th>
                  <th>รวม</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id}>
                    <td>{it.name}</td>
                    <td>{it.price.toLocaleString("th-TH")} ฿</td>
                    <td>{it.qty}</td>
                    <td style={{ fontWeight: 700 }}>
                      {(it.price * it.qty).toLocaleString("th-TH")} ฿
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <div className="muted">ยอดรวม</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: "var(--accent-deep)" }}>
                {total.toLocaleString("th-TH")} ฿
              </div>
              {coupon && (
                <div className="muted" style={{ color: "var(--ok)" }}>
                  คูปอง {coupon.code}: ลด {coupon.discount.toLocaleString("th-TH")} ฿ → {finalTotal.toLocaleString("th-TH")} ฿
                </div>
              )}
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>คูปอง (ไม่บังคับ)</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="ใส่โค้ด" />
              <button type="button" className="btn btn-sm" style={{ width: "auto" }} onClick={applyCoupon} disabled={couponBusy}>
                {couponBusy ? "กำลังตรวจสอบ..." : "ใช้คูปอง"}
              </button>
            </div>
            {couponErr && <p className="error" style={{ marginTop: 6 }}>⚠️ {couponErr}</p>}
          </div>

          <div style={{ marginTop: 14 }}>
            <label>วิธีชำระเงิน</label>
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="bank">โอนเงิน (รอตรวจสอบ)</option>
              <option value="discord">ชำระผ่าน Discord</option>
            </select>
          </div>

          <div className="btn-row" style={{ marginTop: 14 }}>
            <button type="submit" disabled={busy} style={{ width: "auto", minWidth: 160 }}>
              {busy ? "กำลังสร้างออเดอร์..." : "ยืนยันคำสั่งซื้อ"}
            </button>
          </div>
        </form>
      )}
    </>
  );
}
