import Link from "next/link";
import { getSessionUser } from "@/lib/session";
import LogoutButton from "./logout-button";
import SideLinks from "./side-links";
import Footer from "./footer";

const ROLE_LABEL = { admin: "ผู้ดูแลระบบ", staff: "พนักงาน", customer: "ลูกค้า" };

export default async function Shell({ children }) {
  const user = await getSessionUser();
  if (!user) return <>{children}</>;

  const role = user.role || "customer";
  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark"><img src="/logo.jpg" alt="Comet New" /></span>
          <span>
            SERVERBOOST
            <small>CONTROL CENTER</small>
          </span>
        </div>
        <SideLinks role={role} />
        <div className="side-user">
          <div className="who">
            <span className="avatar">{initial}</span>
            <span className="meta">
              <span className="name">{user.name || "ผู้ใช้"}</span>
              <span className="mail">{ROLE_LABEL[role] || role}</span>
            </span>
          </div>
          <div className="side-user-actions">
            <Link className="side-action" href="/account">บัญชี</Link>
            <Link className="side-action" href="/orders">ออเดอร์</Link>
            <Link className="side-action" href="/wishlist">Wishlist</Link>
            <Link className="side-action" href="/support">ซัพพอร์ต</Link>
          </div>
          <LogoutButton />
        </div>
      </aside>
      <div className="main">
        <div className="page">{children}</div>
        <div className="page"><Footer /></div>
      </div>
    </div>
  );
}