"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState("signin"); // signin | signup
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [socialBusy, setSocialBusy] = useState("");

  async function social(provider) {
    setError("");
    setSocialBusy(provider);
    try {
      await authClient.signIn.social({ provider, callbackURL: "/" });
    } catch (e) {
      setError(String(e?.message || "เข้าสู่ระบบไม่สำเร็จ"));
      setSocialBusy("");
    }
  }
  const isSignup = mode === "signup";

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error: err } = await authClient.signIn.email({ email, password });
        if (err) throw new Error(err.message || "อีเมลหรือรหัสผ่านไม่ถูกต้อง");
      } else {
        const { error: err } = await authClient.signUp.email({ name, email, password });
        if (err) throw new Error(err.message || "สมัครไม่สำเร็จ");
      }
      router.push("/");
      router.refresh();
    } catch (e) {
      const msg = String(e?.message || "เกิดข้อผิดพลาด");
      setError(msg === "Invalid origin" ? "โดเมนนี้ไม่ได้รับอนุญาตให้เข้าสู่ระบบ" : msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-logo">
          <img className="logo-img" src="/logo.jpg" alt="Comet New" />
          <div>
            <h1>{isSignup ? "สมัครสมาชิก" : "เข้าสู่ระบบ"}</h1>
            <div className="sub">SERVERBOOST — ศูนย์จัดการร้านและคำสั่งซื้อ</div>
          </div>
        </div>

        {isSignup && (
          <>
            <label htmlFor="name">ชื่อที่แสดง</label>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อของคุณ" required />
          </>
        )}
        <label htmlFor="email">อีเมล</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          required
        />
        <label htmlFor="password">รหัสผ่าน</label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={isSignup ? "อย่างน้อย 8 ตัวอักษร" : "••••••••"}
          autoComplete={isSignup ? "new-password" : "current-password"}
          required
          minLength={8}
        />
        <button type="submit" disabled={busy}>
          {busy ? "กำลังดำเนินการ..." : isSignup ? "สร้างบัญชีลูกค้า" : "เข้าสู่ระบบ"}
        </button>
        {error && <p className="error">⚠️ {error}</p>}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button type="button" className="btn btn-sm btn-ghost" style={{ flex: 1 }} disabled={!!socialBusy} onClick={() => social("discord")}>
            {socialBusy === "discord" ? "กำลัง..." : "Discord"}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" style={{ flex: 1 }} disabled={!!socialBusy} onClick={() => social("google")}>
            {socialBusy === "google" ? "กำลัง..." : "Google"}
          </button>
        </div>
        <div className="auth-foot">
          {isSignup ? "มีบัญชีแล้ว? " : "ยังไม่มีบัญชี? "}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              setError("");
              setMode(isSignup ? "signin" : "signup");
            }}
          >
            {isSignup ? "เข้าสู่ระบบ" : "สมัครสมาชิก (สำหรับลูกค้า)"}
          </a>
        </div>
      </form>
    </div>
  );
}
