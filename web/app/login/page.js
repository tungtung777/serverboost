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

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error: err } = await authClient.signIn.email({ email, password });
        if (err) throw new Error(err.message || "เข้าสู่ระบบไม่สำเร็จ");
      } else {
        const { error: err } = await authClient.signUp.email({ name, email, password });
        if (err) throw new Error(err.message || "สมัครไม่สำเร็จ");
      }
      router.push("/");
      router.refresh();
    } catch (e) {
      setError(e.message || "เกิดข้อผิดพลาด");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>{mode === "signin" ? "เข้าสู่ระบบ" : "สมัครสมาชิก"}</h1>
      <form className="card" onSubmit={submit}>
        {mode === "signup" && (
          <>
            <label htmlFor="name">ชื่อ</label>
            <input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </>
        )}
        <label htmlFor="email">อีเมล</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <label htmlFor="password">รหัสผ่าน</label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
        />
        <button type="submit" disabled={busy}>
          {busy ? "กำลังดำเนินการ..." : mode === "signin" ? "เข้าสู่ระบบ" : "สมัคร"}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
      <p className="muted">
        {mode === "signin" ? "ยังไม่มีบัญชี? " : "มีบัญชีแล้ว? "}
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setError("");
            setMode(mode === "signin" ? "signup" : "signin");
          }}
        >
          {mode === "signin" ? "สมัครสมาชิก" : "เข้าสู่ระบบ"}
        </a>
      </p>
    </main>
  );
}
