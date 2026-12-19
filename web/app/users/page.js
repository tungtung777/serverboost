"use client";

import { useCallback, useEffect, useState } from "react";

const ROLES = [
  { value: "admin", label: "ผู้ดูแลระบบ (admin)" },
  { value: "staff", label: "พนักงาน (staff)" },
  { value: "customer", label: "ลูกค้า (customer)" },
];
const TIERS = [
  { value: "member", label: "สมาชิก (member)" },
  { value: "vip", label: "VIP" },
  { value: "vvip", label: "VVIP" },
];

function fmtDate(v) {
  if (!v) return "-";
  try {
    return new Date(v).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return String(v);
  }
}

export default function UsersPage() {
  const [rows, setRows] = useState([]);
  const [me, setMe] = useState(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ru, rm] = await Promise.all([
        fetch("/api/users", { cache: "no-store" }),
        fetch("/api/me", { cache: "no-store" }),
      ]);
      const du = await ru.json();
      const dm = await rm.json();
      if (!ru.ok) throw new Error(du.error || "โหลดไม่สำเร็จ");
      setRows(du.rows || []);
      setMe(dm.user || null);
      setErr("");
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function changeRole(row, role) {
    setMsg("");
    setErr("");
    setBusyId(row.id);
    try {
      const r = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, role }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "เปลี่ยนสิทธิ์ไม่สำเร็จ");
      setMsg(`เปลี่ยนสิทธิ์ของ ${row.email} เป็น ${role} แล้ว`);
      load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId("");
    }
  }
  async function changeTier(row, tier) {
    setMsg("");
    setErr("");
    setBusyId(row.id);
    try {
      const r = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, role: row.role, tier }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "เปลี่ยน tier ไม่สำเร็จ");
      setMsg(`เปลี่ยน tier ของ ${row.email} เป็น ${tier} แล้ว`);
      load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId("");
    }
  }

  const filtered = rows.filter((r) => {
    if (!q.trim()) return true;
    const s = q.trim().toLowerCase();
    return (
      String(r.email || "").toLowerCase().includes(s) ||
      String(r.name || "").toLowerCase().includes(s) ||
      String(r.discordId || "").includes(s)
    );
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ผู้ใช้ & สิทธิ์</h1>
          <div className="sub">กำหนดสิทธิ์ admin / staff / customer ให้ผู้ใช้แต่ละคน</div>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={load} type="button">
          รีเฟรช
        </button>
      </div>

      {err && <p className="error">⚠️ {err}</p>}
      {msg && <p className="ok">✅ {msg}</p>}

      <div className="card">
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <div className="search">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา ชื่อ / อีเมล / Discord ID" />
          </div>
        </div>
        {loading && <div className="empty">กำลังโหลด...</div>}
        {!loading && !filtered.length && <div className="empty">ไม่พบผู้ใช้</div>}
        {!loading && filtered.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ผู้ใช้</th>
                  <th>Discord ID</th>
                  <th>สมัครเมื่อ</th>
                  <th>สิทธิ์</th>
                  <th>Tier</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const isSelf = me && me.id === r.id;
                  return (
                    <tr key={r.id}>
                      <td>
                        <b>{r.name || "-"}</b>
                        <div className="muted">{r.email}</div>
                      </td>
                      <td className="mono">{r.discordId || "-"}</td>
                      <td className="muted">{fmtDate(r.createdAt)}</td>
                      <td style={{ minWidth: 210 }}>
                        <select
                          value={r.role}
                          disabled={isSelf || busyId === r.id}
                          onChange={(e) => changeRole(r, e.target.value)}
                          style={{ marginBottom: 0 }}
                        >
                          {ROLES.map((x) => (
                            <option key={x.value} value={x.value}>
                              {x.label}
                            </option>
                          ))}
                        </select>
                        {isSelf && <div className="muted" style={{ marginTop: 4 }}>บัญชีของคุณเอง</div>}
                      </td>
                      <td style={{ minWidth: 120 }}>
                        <select
                          value={r.tier || "member"}
                          disabled={busyId === r.id}
                          onChange={(e) => changeTier(r, e.target.value)}
                          style={{ marginBottom: 0 }}
                        >
                          {TIERS.map((x) => (
                            <option key={x.value} value={x.value}>
                              {x.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
