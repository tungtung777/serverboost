import Link from "next/link";
import BannerView from "./banner-view";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { count, desc, eq, ne, sql, and, or, ilike } from "drizzle-orm";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/db";
import { jobs, orders as ordersTable, products, user as userTable } from "@/db/schema";
import { getFeaturedReviews } from "@/lib/featured-reviews";
import { stockInfo, isNewProduct, productMedia, sellPrices } from "@/lib/product-badges";
import Faq from "./faq";

export const dynamic = "force-dynamic";

const SERVICE_LABEL = {
  shop: "ร้าน (ตั๋ว)",
  boost: "บูสต์",
  melody: "Melody Boost",
  rov: "ROV",
  ff: "Free Fire",
  robux: "Roblox",
};
const BAD_STATUS = ["failed", "cancelled", "canceled", "refunded"];

function fmtBaht(v) {
  if (v === null || v === undefined || v === "") return "-";
  const n = Number(v);
  if (!Number.isFinite(n)) return "-";
  return `${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })} ฿`;
}
function fmtDate(v) {
  try {
    return new Date(v).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return "-";
  }
}

export default async function HomePage() {
  const session = await getAuth().api.getSession({ headers: await headers() }).catch(() => null);
  const user = session?.user || null;
  if (!user) redirect("/login");

  const db = getDb();
  const role = user.role || "customer";
  const isStaff = role === "admin" || role === "staff";

  if (!isStaff) {
    const discordId = String(user.discordId || "").trim();
    const rows = discordId
      ? await db
          .select()
          .from(ordersTable)
          .where(eq(ordersTable.customerId, discordId))
          .orderBy(desc(ordersTable.createdAt))
          .limit(8)
      : [];
    const active = rows.filter((o) => !BAD_STATUS.includes(String(o.status))).length;
    const spent = rows
      .filter((o) => !BAD_STATUS.includes(String(o.status)))
      .reduce((a, o) => a + (Number(o.amount) || 0), 0);

    const [newProducts, featuredReviews] = await Promise.all([
      db
        .select()
        .from(products)
        .where(eq(products.active, true))
        .orderBy(sql`${products.id}::bigint desc`)
        .limit(12),
      getFeaturedReviews(3),
    ]);

    return (
      <>
        <BannerView />
        <div className="hero">
          <div>
            <span className="hero-eyebrow">SERVERBOOST STORE</span>
            <h1>สวัสดี {user.name || "ลูกค้า"}</h1>
            <p>ติดตามคำสั่งซื้อและเลือกซื้อสินค้าดิจิทัลของ SERVERBOOST ได้ที่นี่</p>
          </div>
          <Link className="btn" href="/shop">
            ไปหน้าร้านค้า →
          </Link>
        </div>

        {!discordId && (
          <div className="card" style={{ borderColor: "rgba(251,191,36,.4)" }}>
            <strong>ยังไม่ได้ผูก Discord ID</strong>
            <p className="muted" style={{ margin: "6px 0 10px" }}>
              ผูก Discord ID เพื่อให้ระบบแสดงออเดอร์ของคุณจากบอทโดยอัตโนมัติ
            </p>
            <Link className="btn btn-sm" href="/account">
              ไปผูก Discord ID
            </Link>
          </div>
        )}

        <div className="steps">
          <div className="step">
            <span className="step-no">1</span>
            <div>
              <strong>เลือกสินค้า</strong>
              <span className="muted">เลือกจากคอลแลกชั่นหรือสินค้าแนะนำ แล้วใส่ตะกร้า</span>
            </div>
          </div>
          <div className="step">
            <span className="step-no">2</span>
            <div>
              <strong>ชำระเงิน</strong>
              <span className="muted">ใช้คูปองได้ในหน้าชำระเงิน แล้วยืนยันคำสั่งซื้อ</span>
            </div>
          </div>
          <div className="step">
            <span className="step-no">3</span>
            <div>
              <strong>รับของใน Discord</strong>
              <span className="muted">ทีมงานและบอทดำเนินการและส่งสินค้าให้คุณ</span>
            </div>
          </div>
        </div>

        <div className="stats">
          <div className="stat accent">
            <div className="label">ออเดอร์ทั้งหมดของฉัน</div>
            <div className="value">{rows.length > 8 ? "8+" : rows.length}</div>
            <div className="hint">จากบอท Discord</div>
          </div>
          <div className="stat ok">
            <div className="label">กำลังดำเนินการ</div>
            <div className="value">{active}</div>
            <div className="hint">รอชำระ / กำลังทำ</div>
          </div>
          <div className="stat">
            <div className="label">ยอดใช้จ่าย (ล่าสุด)</div>
            <div className="value">{fmtBaht(spent)}</div>
            <div className="hint">ไม่รวมรายการยกเลิก</div>
          </div>
        </div>

        <div className="card">
          <div className="card-title">
            <strong>สินค้าแนะนำ / มาใหม่</strong>
            <Link className="btn btn-sm btn-ghost" href="/shop">
              ดูทั้งหมด
            </Link>
          </div>
          {!newProducts.length ? (
            <div className="empty">ยังไม่มีสินค้า</div>
          ) : (
            <div className="product-grid">
              {newProducts.map((p) => {
                const st = stockInfo(p.stock);
                const fresh = isNewProduct(p.id);
                return (
                  <Link key={p.id} href={`/shop/${p.id}`} className="product-card">
                    <div className="product-thumb" style={{ height: 140 }}>
                      {(fresh || st) && (
                        <div className="thumb-badges">
                          {fresh && <span className="new-badge">ใหม่</span>}
                          {st && <span className={st.cls}>{st.text}</span>}
                        </div>
                      )}
                      {(() => {
                        const md = productMedia(p);
                        if (!md) return <span className="thumb-fallback">สินค้า</span>;
                        return md.type === "video" ? (
                          <video src={md.src} poster={md.poster} autoPlay muted loop playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        ) : (
                          <img src={md.src} alt={p.name} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        );
                      })()}
                    </div>
                    <div className="product-body">
                      <div className="product-name">{p.name}</div>
                      <div className="product-meta">{p.collection || "—"}</div>
                      <div className="product-price">
                        <span className="now">{sellPrices(p).main ? `${Number(sellPrices(p).main).toLocaleString("th-TH")} ฿` : "สอบถามราคา"}</span>
                      </div>
                      <span className="btn btn-sm" style={{ marginTop: 8, width: "100%", pointerEvents: "none" }}>
                        {st && !st.canBuy ? "สินค้าหมด" : "ซื้อสินค้า"}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <strong>รีวิวจากลูกค้าจริง</strong>
            <Link className="btn btn-sm btn-ghost" href="/reviews">
              ดูรีวิวทั้งหมด
            </Link>
          </div>
          {!featuredReviews.length ? (
            <div className="empty">ยังไม่มีรีวิว</div>
          ) : (
            <div className="review-strip">
              {featuredReviews.map((rv) => (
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
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <strong>คำถามที่พบบ่อย</strong>
            <Link className="btn btn-sm btn-ghost" href="/support">
              ติดต่อทีมงาน
            </Link>
          </div>
          <Faq />
        </div>

        <div className="card">
          <div className="card-title">
            <strong>ออเดอร์ล่าสุดของฉัน</strong>
            <Link className="btn btn-sm btn-ghost" href="/orders">
              ดูทั้งหมด
            </Link>
          </div>
          {!rows.length ? (
            <div className="empty">
              {discordId ? "ยังไม่มีออเดอร์ในระบบ" : "ผูก Discord ID ก่อนเพื่อดูออเดอร์ของคุณ"}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>สินค้า</th>
                    <th>บริการ</th>
                    <th>สถานะ</th>
                    <th>ยอด</th>
                    <th>เวลา</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => (
                    <tr key={o.id}>
                      <td>{o.title || "-"}</td>
                      <td>{SERVICE_LABEL[o.service] || o.service}</td>
                      <td>
                        <span className={`badge badge-${o.status}`}>{o.status}</span>
                      </td>
                      <td>{fmtBaht(o.amount)}</td>
                      <td className="muted">{fmtDate(o.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </>
    );
  }

  // ── admin / staff ──
  const badCond = or(
    eq(ordersTable.status, "failed"),
    eq(ordersTable.status, "cancelled"),
    eq(ordersTable.status, "canceled"),
    eq(ordersTable.status, "refunded"),
  );

  const [
    [ordersCount],
    [revenueRow],
    [queuedJobs],
    [productsCount],
    [usersCount],
    recentOrders,
    recentJobs,
    serviceGroups,
  ] = await Promise.all([
    db.select({ n: count() }).from(ordersTable),
    db
      .select({ total: sql`coalesce(sum(${ordersTable.amount}), 0)` })
      .from(ordersTable)
      .where(sql`${ordersTable.amount} is not null and (${ordersTable.status} is null or not (${badCond}))`),
    db.select({ n: count() }).from(jobs).where(eq(jobs.status, "queued")),
    db.select({ n: count() }).from(products).where(eq(products.active, true)),
    db.select({ n: count() }).from(userTable),
    db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)).limit(7),
    db.select().from(jobs).orderBy(desc(jobs.createdAt)).limit(4),
    db.select({ service: ordersTable.service, n: count(), total: sql`coalesce(sum(${ordersTable.amount}),0)` }).from(ordersTable).groupBy(ordersTable.service),
  ]);

  const quick = [
    { href: "/orders", ico: "OD", title: "ออเดอร์ทั้งหมด", sub: "ค้นหา กรอง และส่งออก CSV" },
    { href: "/shop", ico: "SH", title: "จัดการสินค้า", sub: `สินค้าที่เปิดขาย ${productsCount?.n ?? 0} รายการ` },
    { href: "/jobs", ico: "JB", title: "คิวงาน / ประกาศ", sub: `รอคิว ${queuedJobs?.n ?? 0} งาน` },
    { href: "/users", ico: "US", title: "ผู้ใช้ & สิทธิ์", sub: `ผู้ใช้ทั้งหมด ${usersCount?.n ?? 0} คน` },
  ];

  return (
    <>
      <BannerView />
      <div className="page-head">
        <div>
          <h1>ภาพรวมร้าน</h1>
          <div className="sub">
            {role === "admin" ? "ผู้ดูแลระบบ" : "พนักงาน"} · ข้อมูลซิงก์จากบอทอัตโนมัติ
          </div>
        </div>
      </div>

      <div className="stats">
        <div className="stat accent">
          <div className="label">ออเดอร์ทั้งหมด</div>
          <div className="value">{Number(ordersCount?.n ?? 0).toLocaleString("th-TH")}</div>
          <div className="hint">ทุกบริการจากบอท</div>
        </div>
        <div className="stat ok">
          <div className="label">ยอดขายรวม (ไม่รวมยกเลิก)</div>
          <div className="value">{fmtBaht(revenueRow?.total)}</div>
          <div className="hint">จากออเดอร์ที่มียอดเงิน</div>
        </div>
        <div className="stat warn">
          <div className="label">งานรอคิว</div>
          <div className="value">{Number(queuedJobs?.n ?? 0)}</div>
          <div className="hint">ส่งไปให้บอททำ</div>
        </div>
        <div className="stat">
          <div className="label">สินค้าเปิดขาย</div>
          <div className="value">{Number(productsCount?.n ?? 0)}</div>
          <div className="hint">แสดงในหน้าร้านค้า</div>
        </div>
      </div>

      <div className="stats">
        {quick.map((q) => (
          <Link className="link-card" href={q.href} key={q.href}>
            <span className="ico">{q.ico}</span>
            <span>
              <strong style={{ display: "block", fontSize: 14 }}>{q.title}</strong>
              <span className="muted">{q.sub}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className="card">
        <div className="card-title"><strong>ยอดขายตามบริการ</strong></div>
        {(!serviceGroups || !serviceGroups.length) ? (
          <div className="empty">ยังไม่มีข้อมูล</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {serviceGroups.map((g) => {
              const max = Math.max(...serviceGroups.map((x) => Number(x.n) || 0), 1);
              const pct = ((Number(g.n) || 0) / max) * 100;
              return (
                <div key={g.service}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span>{SERVICE_LABEL[g.service] || g.service}</span>
                    <span className="muted">{g.n} รายการ · {fmtBaht(g.total)}</span>
                  </div>
                  <div style={{ background: "var(--surface-2)", borderRadius: 6, height: 10, marginTop: 4 }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: "var(--accent)", borderRadius: 6 }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid2">
        <div className="card">
          <div className="card-title">
            <strong>ออเดอร์ล่าสุด</strong>
            <Link className="btn btn-sm btn-ghost" href="/orders">
              ดูทั้งหมด
            </Link>
          </div>
          {!recentOrders.length ? (
            <div className="empty">ยังไม่มีออเดอร์</div>
          ) : (
            <table>
              <tbody>
                {recentOrders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <b>{o.title || "-"}</b>
                      <div className="muted">
                        {SERVICE_LABEL[o.service] || o.service} · {fmtDate(o.createdAt)}
                      </div>
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <span className={`badge badge-${o.status}`}>{o.status}</span>
                      <div style={{ fontWeight: 700, marginTop: 4 }}>{fmtBaht(o.amount)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <strong>งานล่าสุดในคิว</strong>
            <Link className="btn btn-sm btn-ghost" href="/jobs">
              ดูทั้งหมด
            </Link>
          </div>
          {!recentJobs.length ? (
            <div className="empty">ยังไม่มีงาน</div>
          ) : (
            <table>
              <tbody>
                {recentJobs.map((j) => (
                  <tr key={j.id}>
                    <td>
                      <b>{j.type}</b>
                      <div className="muted">
                        {fmtDate(j.createdAt)} · {j.createdBy || "-"}
                      </div>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <span className={`badge badge-${j.status}`}>{j.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}