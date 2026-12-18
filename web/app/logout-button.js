"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export default function LogoutButton() {
  const router = useRouter();
  async function logout() {
    try {
      await authClient.signOut();
    } catch {}
    router.push("/login");
    router.refresh();
  }
  return (
    <button className="btn-sm btn-ghost" onClick={logout} type="button">
      ออกจากระบบ
    </button>
  );
}
