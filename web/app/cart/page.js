"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  readCart,
  removeFromCart,
  setQty,
  clearCart,
  cartTotal,
  cartCount,
} from "@/lib/cart";

export default function CartPage() {
  const [items, setItems] = useState([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const update = () => setItems(readCart());
    update();
    window.addEventListener("sb_cart_change", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("sb_cart_change", update);
      window.removeEventListener("storage", update);
    };
  }, []);

  if (!mounted) return <div className="empty">กำลังโหลด...</div>;

  const total = cartTotal(items);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ตะกร้าสินค้า</h1>
          <div className="sub">รายการที่คุณเลือกไว้ ({cartCount(items)} ชิ้น)</div>
        </div>
        <Link className="btn btn-sm btn-ghost" href="/shop">
          ← กลับไปเลือกสินค้า
        </Link>
      </div>

      {!items.length ? (
        <div className="card">
          <div className="empty">
            <div className="big">🛒</div>
            ตะกร้ายังว่าง — ไปเลือกสินค้าที่หน้าร้านค้า
            <div style={{ marginTop: 14 }}>
              <Link className="btn btn-sm" href="/shop">
                ไปหน้าร้านค้า
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>สินค้า</th>
                    <th>ราคา</th>
                    <th>จำนวน</th>
                    <th>รวม</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => (
                    <tr key={it.id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          {it.imageUrl && (
                            <img
                              src={it.imageUrl}
                              alt={it.name}
                              style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 8 }}
                            />
                          )}
                          <b>{it.name}</b>
                        </div>
                      </td>
                      <td>{it.price.toLocaleString("th-TH")} ฿</td>
                      <td>
                        <input
                          type="number"
                          min="1"
                          value={it.qty}
                          style={{ width: 60 }}
                          onChange={(e) => {
                            setQty(it.id, e.target.value);
                            setItems(readCart());
                          }}
                        />
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {(it.price * it.qty).toLocaleString("th-TH")} ฿
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          style={{ color: "#fca5a5" }}
                          onClick={() => {
                            removeFromCart(it.id);
                            setItems(readCart());
                          }}
                        >
                          ลบ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div className="muted">ยอดรวมทั้งหมด</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "var(--accent-deep)" }}>
                  {total.toLocaleString("th-TH")} ฿
                </div>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    clearCart();
                    setItems([]);
                  }}
                >
                  ล้างตะกร้า
                </button>
                <Link className="btn" href="/checkout">
                  ไปชำระเงิน →
                </Link>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
