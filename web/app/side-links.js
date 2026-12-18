"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { readCart, cartCount } from "@/lib/cart";

const GROUPS = [
  {
    title: "ทั่วไป",
    items: [
      { href: "/", label: "ภาพรวม", ico: "📊", roles: ["admin", "staff", "customer"] },
      { href: "/shop", label: "ร้านค้า", ico: "🛍️", roles: ["admin", "staff", "customer"] },
      { href: "/cart", label: "ตะกร้า", ico: "🛒", roles: ["admin", "staff", "customer"] },
      { href: "/wishlist", label: "รายการโปรด", ico: "♥", roles: ["admin", "staff", "customer"] },
      { href: "/orders", label: "ออเดอร์", customerLabel: "ออเดอร์ของฉัน", ico: "🧾", roles: ["admin", "staff", "customer"] },
    ],
  },
  {
    title: "จัดการร้าน",
    items: [
      { href: "/jobs", label: "คิวงาน / ประกาศ", ico: "📣", roles: ["admin", "staff"] },
      { href: "/costs", label: "ต้นทุน SKU", ico: "🏷️", roles: ["admin", "staff"] },
      { href: "/settings", label: "ตั้งค่าต้นทุน", ico: "⚙️", roles: ["admin", "staff"] },
      { href: "/banners", label: "แบนเนอร์", ico: "🖼️", roles: ["admin"] },
      { href: "/coupons", label: "คูปอง", ico: "🎟️", roles: ["admin"] },
      { href: "/users", label: "ผู้ใช้ & สิทธิ์", ico: "👥", roles: ["admin"] },
      { href: "/audit", label: "ประวัติการแก้ไข", ico: "🕘", roles: ["admin"] },
    ],
  },
  {
    title: "บัญชี",
    items: [
      { href: "/account", label: "บัญชีของฉัน", ico: "🙋", roles: ["admin", "staff", "customer"] },
      { href: "/support", label: "ซัพพอร์ต", ico: "💬", roles: ["admin", "staff", "customer"] },
    ],
  },
];

export default function SideLinks({ role }) {
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  useEffect(() => {
    const update = () => setCount(cartCount(readCart()));
    update();
    window.addEventListener("sb_cart_change", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("sb_cart_change", update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return (
    <>
      {GROUPS.map((g) => {
        const items = g.items.filter((it) => it.roles.includes(role));
        if (!items.length) return null;
        return (
          <div className="nav-group" key={g.title}>
            <div className="nav-title">{g.title}</div>
            {items.map((it) => {
              const active = it.href === "/" ? pathname === "/" : pathname.startsWith(it.href);
              const label = role === "customer" && it.customerLabel ? it.customerLabel : it.label;
              return (
                <Link key={it.href} href={it.href} className={`side-link${active ? " active" : ""}`}>
                  <span className="ico">{it.ico}</span>
                  <span className="label-long">{label}</span>
                  {it.href === "/cart" && count > 0 && (
                    <span className="badge" style={{ marginLeft: "auto", background: "var(--accent)", color: "#fff" }}>
                      {count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        );
      })}
    </>
  );
}
