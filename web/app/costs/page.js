"use client";

import { useCallback, useEffect, useState } from "react";

export default function CostsPage() {
  const [role, setRole] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [edits, setEdits] = useState({});
  const [form, setForm] = useState({
    skuId: "",
    name: "",
    collectionId: "",
    units: "1",
    costWithNitro: "",
    costWithoutNitro: "",
  });

  const load = useCallback(async (query) => {
    setErr("");
    try {
      const r = await fetch(`/api/sku-costs?q=${encodeURIComponent(query || "")}`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "โหลดไม่สำเร็จ");
      setRows(d.rows || []);
      setEdits({});
      const me = await fetch("/api/me", { cache: "no-store" }).then((x) => x.json());
      setRole(me?.user?.role || "");
    } catch (e) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    load("");
  }, [load]);

  async function syncCatalog() {
    setMsg("");
    setErr("");
    try {
      const r = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "sync.catalog", payload: {} }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "ส่งงานซิงก์ไม่สำเร็จ");
      setMsg("ส่งงานซิงก์สินค้าเข้าคิวแล้ว — บอทจะอัปเดตข้อมูลภายในไม่กี่วินาที");
    } catch (e2) {
      setErr(e2.message);
    }
  }

  function edit(skuId, field, value) {
    setEdits((s) => ({ ...s, [skuId]: { ...(s[skuId] || {}), [field]: value } }));
  }

  async function saveRow(skuId) {
    setMsg("");
    setErr("");
    const row = rows.find((r) => r.skuId === skuId);
    const e = edits[skuId] || {};
    try {
      const r = await fetch("/api/sku-costs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skuId,
          name: row?.name || "",
          collectionId: row?.collectionId || "",
          units: e.units ?? row?.units ?? 1,
          costWithNitro: e.costWithNitro ?? row?.costWithNitro ?? null,
          costWithoutNitro: e.costWithoutNitro ?? row?.costWithoutNitro ?? null,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
      setMsg(`บันทึก ${skuId} แล้ว`);
      load(q);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function addNew(e) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      const r = await fetch("/api/sku-costs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
      setMsg(`บันทึก ${form.skuId} แล้ว`);
      setForm({ skuId: "", name: "", collectionId: "", units: "1", costWithNitro: "", costWithoutNitro: "" });
      load(q);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  const isAdmin = role === "admin";

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ต้นทุน SKU</h1>
          <div className="sub">ค้นหาและกำหนดต้นทุนรายชิ้น (มี / ไม่มี Nitro)</div>
        </div>
        {isAdmin && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={syncCatalog}>
            🔄 ซิงก์สินค้าจากบอท
          </button>
        )}
      </div>

      {err && <p className="error">⚠️ {err}</p>}
      {msg && <p className="ok">✅ {msg}</p>}

      <div className="card">
        <div className="toolbar">
          <div className="search">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && load(q)}
              placeholder="ค้นหาชื่อ / SKU / คอลแลกชั่น"
            />
            <button type="button" className="btn btn-sm" onClick={() => load(q)}>
              ค้นหา
            </button>
          </div>
        </div>
      </div>

      {isAdmin && (
        <form className="card" onSubmit={addNew}>
          <div className="card-title">
            <strong>เพิ่ม / แก้ SKU</strong>
          </div>
          <div className="grid2">
            <div>
              <label>SKU ID</label>
              <input value={form.skuId} onChange={(e) => setForm({ ...form, skuId: e.target.value })} required />
              <label>ชื่อสินค้า</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <label>Collection ID</label>
              <input value={form.collectionId} onChange={(e) => setForm({ ...form, collectionId: e.target.value })} />
            </div>
            <div>
              <label>จำนวนชิ้น (units)</label>
              <input type="number" min="1" step="1" value={form.units} onChange={(e) => setForm({ ...form, units: e.target.value })} />
              <label>ต้นทุน มี Nitro (บาท)</label>
              <input type="number" min="0" step="0.01" value={form.costWithNitro} onChange={(e) => setForm({ ...form, costWithNitro: e.target.value })} />
              <label>ต้นทุน ไม่มี Nitro (บาท)</label>
              <input type="number" min="0" step="0.01" value={form.costWithoutNitro} onChange={(e) => setForm({ ...form, costWithoutNitro: e.target.value })} />
            </div>
          </div>
          <div className="btn-row">
            <button type="submit" style={{ width: "auto", minWidth: 140 }}>
              บันทึก SKU
            </button>
          </div>
        </form>
      )}

      <div className="card">
        <div className="card-title">
          <strong>ผลลัพธ์ ({rows.length})</strong>
        </div>
        {!rows.length && <div className="empty">ไม่พบข้อมูล — ค้นหาหรือเพิ่ม SKU ใหม่</div>}
        {rows.map((r) => {
          const e = edits[r.skuId] || {};
          return (
            <div key={r.skuId} style={{ padding: "12px 0", borderTop: "1px solid var(--border-soft)" }}>
              <b>{r.name || "(ไม่มีชื่อ)"}</b>
              <div className="muted">
                SKU {r.skuId} · col {r.collectionId || "-"} · แก้ล่าสุดโดย {r.updatedBy || "-"}
              </div>
              <div className="cost-row">
                <input
                  type="number"
                  min="1"
                  step="1"
                  title="จำนวนชิ้น (units)"
                  placeholder="units"
                  disabled={!isAdmin}
                  value={e.units ?? r.units ?? 1}
                  onChange={(ev) => edit(r.skuId, "units", ev.target.value)}
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  title="ต้นทุน มี Nitro"
                  placeholder="มี Nitro"
                  disabled={!isAdmin}
                  value={e.costWithNitro ?? r.costWithNitro ?? ""}
                  onChange={(ev) => edit(r.skuId, "costWithNitro", ev.target.value)}
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  title="ต้นทุน ไม่มี Nitro"
                  placeholder="ไม่มี Nitro"
                  disabled={!isAdmin}
                  value={e.costWithoutNitro ?? r.costWithoutNitro ?? ""}
                  onChange={(ev) => edit(r.skuId, "costWithoutNitro", ev.target.value)}
                />
                {isAdmin && (
                  <button type="button" className="btn btn-sm" onClick={() => saveRow(r.skuId)} disabled={!edits[r.skuId]}>
                    บันทึก
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
