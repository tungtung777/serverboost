"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { addToCart } from "@/lib/cart";

function fmtBaht(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return `${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })} ฿`;
}

export default function ProductDetailPage() {
  const params = useParams();
  const id = params?.id;
  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setErr("");
    fetch(`/api/products/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.row) {
          setProduct(d.row);
          setRole(d.role || "");
          // load related by collection
          const col = d.row.collection;
          if (col) {
            const p = new URLSearchParams();
            p.set("collection", col);
            fetch(`/api/products?${p.toString()}`, { cache: "no-store" })
              .then((r) => r.json())
              .then((d2) => {
                setRelated((d2.rows || []).filter((x) => x.id !== d.row.id).slice(0, 8));
              })
              .catch(() => {});
          }
        } else {
          setErr(d.error || "ไม่พบสินค้า");
        }
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="empty">กำลังโหลด...</div>;
  if (err) return <p className="error">⚠️ {err}</p>;
  if (!product) return null;

  const price = fmtBaht(product.price);
  const priceNitro = fmtBaht(product.priceNitro);
  const isVideo = product.videoUrl && /\.(mp4|webm|mov|ogg)(\?|$)/i.test(product.videoUrl);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{product.name}</h1>
          <div className="sub">{product.collection || "—"} · {product.kind || "สินค้า"}</div>
        </div>
        <Link className="btn btn-sm btn-ghost" href="/shop">
          ← กลับร้านค้า
        </Link>
      </div>

      {msg && <p className="ok">✅ {msg}</p>}

      <div className="grid2">
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="product-thumb" style={{ height: 320, fontSize: 72 }}>
            {product.videoUrl && isVideo ? (
              <video src={product.videoUrl} autoPlay muted loop playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : product.videoUrl || product.imageUrl ? (
              <img src={product.videoUrl || product.imageUrl} alt={product.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              "🎁"
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-title">
            <strong>รายละเอียดสินค้า</strong>
            {product.isNew && <span className="badge" style={{ background: "#22c55e", color: "#fff" }}>ใหม่</span>}
          </div>
          <p className="muted" style={{ lineHeight: 1.7 }}>
            {product.name}
            <br />
            คอลแลกชั่น: {product.collection || "—"}
            <br />
            ประเภท: {product.kind || "—"}
            <br />
            สถานะ: {product.active ? "เปิดขาย" : "ซ่อนอยู่"}
          </p>
          <div className="product-price" style={{ marginTop: 10 }}>
            <span className="now" style={{ fontSize: 24 }}>{price || "สอบถามราคา"}</span>
            {priceNitro && <span className="old">Nitro {priceNitro}</span>}
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn"
              style={{ width: "auto", minWidth: 180 }}
              onClick={() => {
                addToCart(product);
                setMsg(`เพิ่ม "${product.name}" ลงตะกร้าแล้ว`);
              }}
            >
              🛒 ใส่ตะกร้า
            </button>
            <Link className="btn btn-ghost btn-sm" href="/cart">
              ดูตะกร้า
            </Link>
          </div>
          {role === "admin" && (
            <div style={{ marginTop: 14 }}>
              <Link className="btn btn-sm btn-ghost" href="/shop">
                แก้ไขในหน้าร้าน
              </Link>
            </div>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-title">
            <strong>สินค้าที่เกี่ยวข้อง</strong>
            <Link className="btn btn-sm btn-ghost" href={`/shop?collection=${encodeURIComponent(product.collection || "")}`}>
              ดูทั้งหมด
            </Link>
          </div>
          <div className="product-grid">
            {related.map((p) => {
              const pr = fmtBaht(p.price);
              return (
                <Link key={p.id} href={`/shop/${p.id}`} className="product-card">
                  <div className="product-thumb" style={{ height: 120 }}>
                    {p.videoUrl || p.imageUrl ? (
                      <img src={p.videoUrl || p.imageUrl} alt={p.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      "🎁"
                    )}
                  </div>
                  <div className="product-body">
                    <div className="product-name">{p.name}</div>
                    <div className="product-price">
                      <span className="now">{pr || "สอบถามราคา"}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
