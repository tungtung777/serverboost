"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { readCart, cartCount } from "@/lib/cart";
import { DICT, getLang, setLang } from "@/lib/i18n";

const GROUPS = [
  {
    title: "ทั่วไป",
    items: [
      { href: "/", key: "overview", ico: "OV", roles: ["admin", "staff", "customer"] },
      { href: "/shop", key: "shop", ico: "SH", roles: ["admin", "staff", "customer"] },
      { href: "/cart", key: "cart", ico: "CT", roles: ["admin", "staff", "customer"] },
      { href: "/wishlist", key: "wishlist", ico: "WL", roles: ["admin", "staff", "customer"] },
      { href: "/orders", key: "orders", customerKey: "myOrders", ico: "OR", roles: ["admin", "staff", "customer"] },
      { href: "/reviews", key: "reviews", ico: "RV", roles: ["admin", "staff", "customer"] },
    ],
  },
  {
    title: "จัดการร้าน",
    items: [
      { href: "/jobs", label: "คิวงาน / ประกาศ", ico: "JB", roles: ["admin", "staff"] },
      { href: "/costs", label: "ต้นทุน SKU", ico: "CS", roles: ["admin", "staff"] },
      { href: "/settings", label: "ตั้งค่าต้นทุน", ico: "ST", roles: ["admin", "staff"] },
      { href: "/banners", label: "แบนเนอร์", ico: "BN", roles: ["admin"] },
      { href: "/coupons", label: "คูปอง", ico: "CP", roles: ["admin"] },
      { href: "/users", label: "ผู้ใช้ & สิทธิ์", ico: "US", roles: ["admin"] },
      { href: "/audit", label: "ประวัติการแก้ไข", ico: "AU", roles: ["admin"] },
    ],
  },
  {
    title: "บัญชี",
    items: [
      { href: "/account", key: "account", ico: "AC", roles: ["admin", "staff", "customer"] },
      { href: "/support", key: "support", ico: "SP", roles: ["admin", "staff", "customer"] },
    ],
  },
];

export default function SideLinks({ role }) {
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  const [lang, setLangState] = useState("th");
  useEffect(() => {
    const update = () => setLangState(getLang());
    update();
    window.addEventListener("sb_lang_change", update);
    return () => window.removeEventListener("sb_lang_change", update);
  }, []);
  const t = DICT[lang] || DICT.th;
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
            <div className="nav-title">{lang === "en" ? g.title : g.title}</div>
            {items.map((it) => {
              const active = it.href === "/" ? pathname === "/" : pathname.startsWith(it.href);
              const label = it.key
                ? (role === "customer" && it.customerKey ? t[it.customerKey] : t[it.key]) || it.label
                : it.label;
              return (
                <Link key={it.href} href={it.href} className={`side-link${active ? " active" : ""}`}>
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
      <div style={{ padding: "8px 4px" }}>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setLang(lang === "th" ? "en" : "th")} style={{ width: "100%" }}>
          {lang === "th" ? "English" : "ไทย"}
        </button>
      </div>
    </>
  );
}
