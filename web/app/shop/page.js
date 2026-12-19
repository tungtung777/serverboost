"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import BannerView from "../banner-view";
import { addToCart } from "@/lib/cart";
import { toggleWishlist, readWishlist } from "@/lib/wishlist";
import { stockInfo, productMedia, sellPrices } from "@/lib/product-badges";

function fallbackLabel(kind) {
  return kind || "สินค้า";
}
function fmtBaht(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return `${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })} ฿`;
}

const EMPTY_FORM = { id: "", sku: "", name: "", collection: "", kind: "", price: "", priceNitro: "", imageUrl: "", videoUrl: "", stock: "", active: true };

export default function ShopPage() {
  const [rows, setRows] = useState([]);
  const [collections, setCollections] = useState([]);
  const [kinds, setKinds] = useState([]);
  const [role, setRole] = useState("");
  const [collection, setCollection] = useState("");
  const [kind, setKind] = useState("");
  const [sort, setSort] = useState("newest");
  const [q, setQ] = useState("");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [wishIds, setWishIds] = useState(new Set());
  const [reviews, setReviews] = useState([]);
  const [featured, setFeatured] = useState([]);
  const [visible, setVisible] = useState(36);

  const load = useCallback(async (f = {}) => {
    setLoading(true);
    setErr("");
    try {
      const p = new URLSearchParams();
      if (f.collection) p.set("collection", f.collection);
      if (f.kind) p.set("kind", f.kind);
      if (f.sort) p.set("sort", f.sort);
      if (f.q) p.set("q", f.q);
      if (f.priceMin) p.set("priceMin", f.priceMin);
      if (f.priceMax) p.set("priceMax", f.priceMax);
      const r = await fetch(`/api/products?${p.toString()}`, { cache: "no-store" });
      const text = await r.text();
      let d = {};
      try { d = text ? JSON.parse(text) : {}; } catch { throw new Error("เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง"); }
      if (!r.ok) throw new Error(d.error || "โหลดสินค้าไม่สำเร็จ");
      setRows(d.rows || []);
      setVisible(36);
      setCollections(d.collections || []);
      setKinds(d.kinds || []);
      setRole(d.role || "");
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load({ collection, kind, sort, q, priceMin, priceMax });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collection, kind, sort]);

  useEffect(() => {
    fetch("/api/reviews/featured?limit=3", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setReviews(d.rows || []))
      .catch(() => {});
    fetch("/api/products?sort=newest", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const list = (d.rows || []).filter((x) => x.active !== false);
        setFeatured(list.slice(0, 4));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const update = () => setWishIds(new Set(readWishlist().map((x) => x.id)));
    update();
    window.addEventListener("sb_wishlist_change", update);
    return () => window.removeEventListener("sb_wishlist_change", update);
  }, []);

  const isAdmin = role === "admin";

  function openEdit(r) {
    setMsg("");
    setErr("");
    setForm({
      id: r.id,
      sku: r.sku || "",
      name: r.name || "",
      collection: r.collection || "",
      kind: r.kind || "",
      price: r.price ?? "",
      priceNitro: r.priceNitro ?? "",
      imageUrl: r.imageUrl ?? "",
      videoUrl: r.videoUrl ?? "",
      stock: r.stock ?? "",
      active: !!r.active,
    });
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openNew() {
    setMsg("");
    setErr("");
    setForm(EMPTY_FORM);
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(e) {
    e.preventDefault();
    setMsg("");
    setErr("");
    setBusy(true);
    try {
      const r = await fetch("/api/products", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          price: form.price === "" ? null : Number(form.price),
          priceNitro: form.priceNitro === "" ? null : Number(form.priceNitro),
          stock: form.stock === "" ? null : Number(form.stock),
          imageUrl: form.imageUrl,
          videoUrl: form.videoUrl,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
      setMsg(`บันทึกสินค้า "${d.row.name}" แล้ว`);
      setFormOpen(false);
      setForm(EMPTY_FORM);
      load({ collection, kind, q, priceMin, priceMax });
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(r) {
    setMsg("");
    setErr("");
    try {
      const res = await fetch("/api/products", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...r, active: !r.active, price: r.price, priceNitro: r.priceNitro }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "เปลี่ยนสถานะไม่สำเร็จ");
      setMsg(`${r.active ? "ซ่อน" : "เปิดขาย"} "${r.name}" แล้ว`);
      load({ collection, kind, q, priceMin, priceMax });
    } catch (e) {
      setErr(e.message);
    }
  }

  async function remove(r) {
    if (!confirm(`ลบสินค้า "${r.name}" ออกจากระบบ?`)) return;
    setMsg("");
    setErr("");
    try {
      const res = await fetch(`/api/products?id=${encodeURIComponent(r.id)}`, { method: "DELETE" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "ลบไม่สำเร็จ");
      setMsg(`ลบ "${r.name}" แล้ว`);
      load({ collection, kind, q, priceMin, priceMax });
    } catch (e) {
      setErr(e.message);
    }
  }

  return (
    <>
      <BannerView />
      <div className="hero">
        <div>
          <span className="hero-eyebrow">SERVERBOOST SHOP</span>
          <h1>ร้านค้า SERVERBOOST</h1>
          <p>
            {isAdmin ? "จัดการสินค้าและราคาที่แสดงให้ลูกค้าเห็น" : "เลือกสินค้าที่ชอบ ใส่ตะกร้า แล้วชำระเงินได้เลย"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {isAdmin && (
            <button type="button" className="btn btn-sm" onClick={openNew}>
              ＋ เพิ่มสินค้า
            </button>
          )}
          <Link className="btn btn-sm" href="/cart">ดูตะกร้า →</Link>
        </div>
      </div>

      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}

      {featured.length > 0 && (
        <div className="card">
          <div className="card-title">
            <strong>สินค้าแนะนำ / มาใหม่</strong>
            <span className="muted">เลือกจากสินค้าที่เพิ่งเพิ่มล่าสุด</span>
          </div>
          <div className="product-grid">
            {featured.map((p) => {
              const st = stockInfo(p.stock);
              return (
                <Link key={`feat-${p.id}`} href={`/shop/${p.id}`} className="product-card">
                  <div className="product-thumb" style={{ height: 120 }}>
                    {(p.isNew || st) && (
                      <div className="thumb-badges">
                        {p.isNew && <span className="new-badge">ใหม่</span>}
                        {st && <span className={st.cls}>{st.text}</span>}
                      </div>
                    )}
                    {(() => {
                      const md = productMedia(p);
                      if (!md) return <span className="thumb-fallback">{fallbackLabel(p.kind)}</span>;
                      return <img src={md.poster || md.src} alt={p.name} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />;
                    })()}
                  </div>
                  <div className="product-body">
                    <div className="product-name">{p.name}</div>
                    <div className="product-price">
                      <span className="now">{fmtBaht(sellPrices(p).main) || "สอบถามราคา"}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {isAdmin && formOpen && (
        <form className="card" onSubmit={save}>
          <div className="card-title">
            <strong>{form.id && rows.some((x) => x.id === form.id) ? "แก้ไขสินค้า" : "เพิ่มสินค้าใหม่"}</strong>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setFormOpen(false)}>
              ปิด
            </button>
          </div>
          <div className="grid2">
            <div>
              <label>รหัสสินค้า (id) — ใช้ระบุตัวสินค้า</label>
              <input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} required placeholder="เช่น 1574562395852898455" />
              <label>SKU (ไม่บังคับ)</label>
              <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
              <label>ชื่อสินค้า</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              <label>คอลแลกชั่น</label>
              <input value={form.collection} onChange={(e) => setForm({ ...form, collection: e.target.value })} placeholder="เช่น Winter Hello Kitty And Friends" />
            </div>
            <div>
              <label>ประเภท</label>
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                <option value="">— เลือก —</option>
                {["กรอบรูป", "เอฟเฟกต์โปรไฟล์", "ป้ายชื่อ", "Bundles", ...kinds.filter((k) => !["กรอบรูป", "เอฟเฟกต์โปรไฟล์", "ป้ายชื่อ", "Bundles"].includes(k))].map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
              <label>ราคา Discord (ไม่มี Nitro) — ใช้เทียบเรทพาเนล</label>
              <input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              <label>ราคา Discord (มี Nitro) — ใช้เทียบเรทพาเนล</label>
              <input type="number" min="0" step="0.01" value={form.priceNitro} onChange={(e) => setForm({ ...form, priceNitro: e.target.value })} />
              <label>URL รูป (gif/jpg/png) — ไม่บังคับ</label>
              <input value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://..." />
              <label>URL วิดีโอ (mp4/webm) — ไม่บังคับ</label>
              <input value={form.videoUrl} onChange={(e) => setForm({ ...form, videoUrl: e.target.value })} placeholder="https://..." />
              <label>สต็อก (ว่าง = ไม่จำกัด)</label>
              <input type="number" min="0" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
              <label className="check">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                เปิดขาย (แสดงให้ลูกค้าเห็น)
              </label>
            </div>
          </div>
          <div className="btn-row">
            <button type="submit" disabled={busy} style={{ width: "auto", minWidth: 140 }}>
              {busy ? "กำลังบันทึก..." : "บันทึกสินค้า"}
            </button>
          </div>
        </form>
      )}

      <div className="card">
        <div className="toolbar">
          <div className="search">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && load({ collection, kind, q })}
              placeholder="ค้นหาชื่อสินค้า / คอลแลกชั่น / SKU (ไทย/English)"
            />
            <button type="button" className="btn btn-sm" onClick={() => load({ collection, kind, q })}>
              ค้นหา
            </button>
          </div>
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
            }}
          >
            <option value="">ทุกประเภท</option>
            {kinds.map((k) => (
              <option key={k} value={k}>{k}</option>
            ))}
          </select>
          <input type="number" min="0" placeholder="ราคาต่ำสุด" value={priceMin} onChange={(e) => setPriceMin(e.target.value)} style={{ width: 110 }} />
          <input type="number" min="0" placeholder="ราคาสูงสุด" value={priceMax} onChange={(e) => setPriceMax(e.target.value)} style={{ width: 110 }} />
          <button type="button" className="btn btn-sm" onClick={() => load({ collection, kind, q, priceMin, priceMax })}>
            กรอง
          </button>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">ใหม่ล่าสุด</option>
            <option value="price_asc">ราคา: ต่ำ → สูง</option>
            <option value="price_desc">ราคา: สูง → ต่ำ</option>
            <option value="name">ชื่อ A-Z</option>
          </select>
        </div>
        {collections.length > 0 && (
          <>
            <div className="divider" />
            <div className="collection-pills">
              <button type="button" className={`pill${collection === "" ? " active" : ""}`} onClick={() => setCollection("")}>
                ทั้งหมด
              </button>
              {collections.slice(0, 18).map((c) => (
                <button
                  type="button"
                  key={c.name}
                  className={`pill${collection === c.name ? " active" : ""}`}
                  onClick={() => setCollection(c.name)}
                >
                  {c.name} ({c.n})
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {loading && <div className="empty">กำลังโหลดสินค้า...</div>}
      {!loading && !rows.length && (
        <div className="card">
          <div className="empty">
            <div className="big">SH</div>
            {isAdmin ? "ยังไม่มีสินค้า — กด “เพิ่มสินค้า” หรือรันสคริปต์นำเข้าสินค้า" : "ไม่พบสินค้าที่ค้นหา"}
          </div>
        </div>
      )}

      {!loading && rows.length > 0 && (
        <>
          <div className="row" style={{ marginBottom: 10 }}>
            <span className="muted">
              แสดง {rows.length} รายการ{collection ? ` ในคอลแลกชั่น ${collection}` : ""} (สูงสุด 300 รายการ)
            </span>
          </div>
          <div className="product-grid">
            {rows.slice(0, visible).map((p) => {
              const sp = sellPrices(p);
              const price = fmtBaht(sp.main);
              const priceNitro = fmtBaht(sp.nitro);
              const priceGift = fmtBaht(sp.gift);
              return (
                <div className={`product-card${!p.active ? " off" : ""}`} key={p.id}>
                  <div className="product-thumb">
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleWishlist(p); }}
                      style={{ position: "absolute", top: 8, right: 8, width: 34, height: 34, borderRadius: "50%", border: "none", background: "rgba(255,255,255,0.9)", color: wishIds.has(p.id) ? "#e2586e" : "#7591b8", fontSize: 16, cursor: "pointer", zIndex: 2, boxShadow: "0 2px 6px rgba(0,0,0,0.15)" }}
                      aria-label="wishlist"
                    >
                      {wishIds.has(p.id) ? "♥" : "♡"}
                    </button>
                    {(() => {
                      const st = stockInfo(p.stock);
                      return (p.isNew || st) ? (
                        <div className="thumb-badges">
                          {p.isNew && <span className="new-badge">ใหม่</span>}
                          {st && <span className={st.cls}>{st.text}</span>}
                        </div>
                      ) : null;
                    })()}
                    {(() => {
                      const md = productMedia(p);
                      if (!md) return <span className="thumb-fallback">{fallbackLabel(p.kind)}</span>;
                      return md.type === "video" ? (
                        <video src={md.src} poster={md.poster} autoPlay muted loop playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        <img src={md.src} alt={p.name} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      );
                    })()}
                  </div>
                  <div className="product-body">
                    <div className="product-name">
                      {p.name}
                    </div>
                    <div className="product-meta">{p.collection || "—"}</div>
                    <div className="product-meta">
                      {p.kind || "สินค้า"}
                      {!p.active && " · ซ่อนอยู่"}
                    </div>
                    <Link href={`/shop/${p.id}`} className="muted" style={{ fontSize: 12 }}>
                      ดูรายละเอียด →
                    </Link>
                    <div className="product-price">
                      <span className="now">{price || "สอบถามราคา"}</span>
                      {priceNitro && <span className="old">Nitro {priceNitro}</span>}
                      {priceGift && <span className="old">กิฟต์ {priceGift}</span>}
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ marginTop: 8, width: "100%" }}
                      disabled={stockInfo(p.stock)?.canBuy === false || !price}
                      onClick={() => {
                        if (!p.active) {
                          setMsg(`สินค้า "${p.name}" ยังซ่อนอยู่`);
                          return;
                        }
                        if (!price) {
                          setMsg(`สินค้า "${p.name}" ยังไม่มีราคา — สอบถามแอดมิน`);
                          return;
                        }
                        addToCart(p);
                        setMsg(`เพิ่ม "${p.name}" ลงตะกร้าแล้ว`);
                      }}
                    >
                      {stockInfo(p.stock)?.canBuy === false ? "สินค้าหมด" : "ซื้อสินค้า"}
                    </button>
                  </div>
                  {isAdmin && (
                    <div className="product-actions">
                      <button type="button" className="btn btn-sm btn-ghost" style={{ flex: 1 }} onClick={() => openEdit(p)}>
                        แก้ไข
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => toggleActive(p)}>
                        {p.active ? "ซ่อน" : "เปิดขาย"}
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" style={{ color: "#fca5a5" }} onClick={() => remove(p)}>
                        ลบ
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {rows.length > visible && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginTop: 18 }}>
              <button type="button" className="btn btn-sm" style={{ width: "auto", minWidth: 200 }} onClick={() => setVisible((v) => v + 36)}>
                แสดงสินค้าเพิ่มเติม ({rows.length - visible} รายการที่เหลือ)
              </button>
              <span className="muted">
                แสดงแล้ว {Math.min(visible, rows.length)} จาก {rows.length} รายการ
              </span>
            </div>
          )}
        </>
      )}

      {!loading && rows.length > 0 && reviews.length > 0 && (
        <div className="card" style={{ marginTop: 18 }}>
          <div className="card-title">
            <strong>รีวิวจากลูกค้าจริง</strong>
            <Link className="btn btn-sm btn-ghost" href="/reviews">
              ดูรีวิวทั้งหมด
            </Link>
          </div>
          <div className="review-strip">
            {reviews.map((rv) => (
              <div className="review-card" key={rv.id}>
                <div className="review-head">
                  {rv.avatar ? (
                    <img src={rv.avatar} alt="" className="review-avatar" />
                  ) : (
                    <span className="review-avatar fallback">{(rv.author || "ล").slice(0, 1).toUpperCase()}</span>
                  )}
                  <div>
                    <div className="review-author">{rv.author}</div>
                    <div className="product-meta">
                      {rv.rating ? `ให้คะแนน ${rv.rating}/5 ดาว · ` : ""}
                      {rv.date}
                    </div>
                  </div>
                </div>
                {rv.productName && <div className="product-meta">สินค้า: {rv.productName}</div>}
                <p className="review-text">{rv.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {!isAdmin && !loading && rows.length > 0 && (
        <p className="muted" style={{ marginTop: 18, textAlign: "center" }}>
          สนใจสั่งซื้อหรือมีคำถามเกี่ยวกับสินค้า ติดต่อทีมงานได้ใน Discord ของ SERVERBOOST
        </p>
      )}
    </>
  );
}
