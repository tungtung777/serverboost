"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { readWishlist, removeFromWishlist } from "@/lib/wishlist";
import { addToCart } from "@/lib/cart";

export default function WishlistPage() {
  const [items, setItems] = useState([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const update = () => setItems(readWishlist());
    update();
    window.addEventListener("sb_wishlist_change", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("sb_wishlist_change", update);
      window.removeEventListener("storage", update);
    };
  }, []);

  if (!mounted) return <div className="empty">กำลังโหลด...</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>รายการโปรด</h1>
          <div className="sub">สินค้าที่คุณบันทึกไว้ ({items.length} รายการ)</div>
        </div>
        <Link className="btn btn-sm btn-ghost" href="/shop">ไปหน้าร้านค้า</Link>
      </div>

      {!items.length ? (
        <div className="card">
          <div className="empty">
            <div className="big">♥</div>
            ยังไม่มีรายการโปรด
            <div style={{ marginTop: 14 }}>
              <Link className="btn btn-sm" href="/shop">ไปเลือกสินค้า</Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="product-grid">
          {items.map((it) => (
            <div className="product-card" key={it.id}>
              <Link href={`/shop/${it.id}`}>
                <div className="product-thumb" style={{ height: 140 }}>
                  {it.imageUrl ? (
                    <img src={it.imageUrl} alt={it.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : "🎁"}
                </div>
              </Link>
              <div className="product-body">
                <div className="product-name">{it.name}</div>
                <div className="product-meta">{it.collection || "—"}</div>
                <div className="product-price">
                  <span className="now">{it.price ? `${it.price.toLocaleString("th-TH")} ฿` : "สอบถามราคา"}</span>
                </div>
                <div className="btn-row" style={{ marginTop: 8 }}>
                  <button type="button" className="btn btn-sm" onClick={() => addToCart({ id: it.id, name: it.name, price: it.price, imageUrl: it.imageUrl })}>
                    🛒 ใส่ตะกร้า
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" style={{ color: "#fca5a5" }} onClick={() => { removeFromWishlist(it.id); setItems(readWishlist()); }}>
                    ลบ
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
