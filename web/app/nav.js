import Link from "next/link";
import { getSessionUser } from "@/lib/session";
import LogoutButton from "./logout-button";

export default async function Nav() {
  const user = await getSessionUser();
  if (!user) return null;
  return (
    <nav className="nav">
      <Link href="/">หน้าแรก</Link>
      <Link href="/jobs">คิวงาน / ประกาศ</Link>
      <Link href="/settings">ตั้งค่าต้นทุน</Link>
      <Link href="/costs">ต้นทุน SKU</Link>
      <Link href="/orders">ออเดอร์</Link>
      <Link href="/audit">ประวัติการแก้ไข</Link>
      <span className="nav-spacer" />
      <span className="muted">
        {user.email} · {user.role === "admin" ? "admin" : "staff"}
      </span>
      <LogoutButton />
    </nav>
  );
}
