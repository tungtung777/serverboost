"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { addToCart } from "@/lib/cart";
import { productMedia, sellPrices } from "@/lib/product-badges";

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
  const [reviews, setReviews] = useState([]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);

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
          fetch(`/api/reviews?productId=${encodeURIComponent(d.row.id)}`, { cache: "no-store" })
            .then((r) => r.json())
            .then((dd) => setReviews(dd.rows || []))
            .catch(() => {});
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
  if (err) return <p className="error">{err}</p>;
  if (!product) return null;

  const sp = sellPrices(product);
  const price = fmtBaht(sp.main);
  const priceNitro = fmtBaht(sp.nitro);
  const priceGift = fmtBaht(sp.gift);
  const media = productMedia(product);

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

      {msg && <p className="ok">{msg}</p>}

      <div className="grid2">
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="product-thumb" style={{ height: 320, fontSize: 72 }}>
            {media ? (
              media.type === "video" ? (
                <video src={media.src} poster={media.poster} autoPlay muted loop playsInline controls={false} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <img src={media.src} alt={product.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              )
            ) : (
              <span className="thumb-fallback">{product.kind || "สินค้า"}</span>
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
            {priceGift && <span className="old">กิฟต์ {priceGift}</span>}
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn"
              style={{ width: "auto", minWidth: 180 }}
              disabled={!price}
              onClick={() => {
                if (!price) {
                  setMsg(`สินค้านี้ยังไม่มีราคา — สอบถามแอดมิน`);
                  return;
                }
                addToCart(product);
                setMsg(`เพิ่ม "${product.name}" ลงตะกร้าแล้ว`);
              }}
            >
              {price ? "ซื้อสินค้า" : "สอบถามราคา"}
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

      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-title"><strong>รีวิวสินค้า</strong></div>
        {!reviews.length ? (
          <div className="empty">ยังไม่มีรีวิว</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {reviews.map((r) => (
              <div key={r.id} style={{ borderBottom: "1px solid var(--border-soft)", paddingBottom: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{r.user_name || "ผู้ใช้"} <span style={{ color: "#d9a400" }}>{"★".repeat(Number(r.rating) || 0)}</span></div>
                {r.comment && <div className="muted" style={{ marginTop: 4 }}>{r.comment}</div>}
                <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{r.created_at ? new Date(r.created_at).toLocaleString("th-TH") : ""}</div>
              </div>
            ))}
          </div>
        )}
        <form style={{ marginTop: 14 }} onSubmit={async (e) => {
          e.preventDefault();
          setReviewBusy(true);
          try {
            const r = await fetch("/api/reviews", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ productId: product.id, rating, comment }),
            });
            const d = await r.json();
            if (!r.ok) throw new Error(d.error || "ส่งรีวิวไม่สำเร็จ");
            setComment("");
            const rr = await fetch(`/api/reviews?productId=${encodeURIComponent(product.id)}`, { cache: "no-store" });
            const dd = await rr.json();
            setReviews(dd.rows || []);
          } catch (e2) {
            alert(e2.message);
          } finally {
            setReviewBusy(false);
          }
        }}>
          <label>ให้คะแนน</label>
          <select value={rating} onChange={(e) => setRating(Number(e.target.value))}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ดาว</option>)}
          </select>
          <label>ความคิดเห็น (ไม่บังคับ)</label>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} />
          <button type="submit" disabled={reviewBusy} className="btn btn-sm" style={{ width: "auto", minWidth: 120 }}>
            {reviewBusy ? "กำลังส่ง..." : "ส่งรีวิว"}
          </button>
        </form>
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
              const pr = fmtBaht(sellPrices(p).main);
              return (
                <Link key={p.id} href={`/shop/${p.id}`} className="product-card">
                  <div className="product-thumb" style={{ height: 120 }}>
                    {(() => {
                      const md = productMedia(p);
                      if (!md) return <span className="thumb-fallback">{p.kind || "สินค้า"}</span>;
                      return md.type === "video" ? (
                        <video src={md.src} poster={md.poster} autoPlay muted loop playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        <img src={md.src} alt={p.name} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      );
                    })()}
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
