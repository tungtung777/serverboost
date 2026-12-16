'use strict';
/**
 * dashboard.js — เว็บแดชบอร์ดสรุปยอดขาย/เครดิต/ออเดอร์ค้าง (เปิดจากมือถือผ่านเน็ตได้)
 *
 * - ใช้ http ของ Node ล้วน (ไม่ต้องติดตั้ง express)
 * - อ่านข้อมูลจากไฟล์จริงตอนเรียก: sales.json, customer_wallet.json, ออเดอร์เกม, melody_orders.json
 * - บังคับตั้งรหัสผ่านทาง ENV DASHBOARD_PASSWORD ใน .env (ไม่เก็บรหัสเป็นไฟล์ plain text)
 * - ถ้าไม่ได้ตั้ง DASHBOARD_PASSWORD → ปิดแดชบอร์ดและไม่เปิด tunnel
 * - เปิด tunnel ผ่าน cloudflared.exe (quick tunnel ฟรี) ให้ได้ลิงก์ https://….trycloudflare.com
 *
 * ENV (ไม่บังคับ):
 *   DASHBOARD_PORT       — พอร์ตในเครื่อง (ดีฟอลต์ 8787)
 *   DASHBOARD_PASSWORD   — รหัสผ่านเข้าแดชบอร์ด (จำเป็น — ไม่ตั้ง = ปิดแดชบอร์ด/tunnel)
 *   DASHBOARD_TUNNEL     — 1 = เปิด tunnel (ดีฟอลต์) / 0 = เปิดแค่ในเครื่อง
 *   CLOUDFLARED_BIN      — ตำแหน่งไฟล์ cloudflared (ดีฟอลต์ ./cloudflared.exe)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const { spawn } = require('child_process');

try { require('dotenv').config(); } catch { /* ไม่มี dotenv ก็ใช้ env เดิม */ }

const ROOT = __dirname;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const loginAttempts = new Map(); // ip -> { count, until }
const sessions = new Map(); // sid -> expiry

const readJson = (file, fallback) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
};
const bkkDay = (ts) => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
const todayBkk = () => bkkDay(Date.now());
const shiftDay = (ymd, delta) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};
const fmtThaiDay = (ymd) => { const [y, m, d] = ymd.split('-'); return `${d}/${m}/${y}`; };
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const envPath = (name, def) => path.resolve(ROOT, (process.env[name] || '').trim() || def);

function resolvePassword(given) {
  return String(given || process.env.DASHBOARD_PASSWORD || '').trim();
}

// ───────────────────────── ข้อมูล ─────────────────────────
function loadSales() {
  const raw = readJson(envPath('SALES_FILE', 'sales.json'), []);
  return Array.isArray(raw) ? raw.filter((s) => s && typeof s === 'object') : [];
}
function loadWallet() {
  const w = readJson(envPath('CUSTOMER_WALLET_FILE', 'customer_wallet.json'), {}) || {};
  return {
    txLog: Array.isArray(w.txLog) ? w.txLog : [],
    orders: w.orders && typeof w.orders === 'object' ? Object.values(w.orders) : [],
    inflight: w.inflight && typeof w.inflight === 'object' ? Object.values(w.inflight) : [],
  };
}
const CLOSED = new Set(['completed', 'partial', 'failed', 'refunded', 'cancelled', 'canceled', 'done', 'closed']);
function loadOpenOrders(file, game, extra = {}) {
  const raw = readJson(file, {});
  const map = raw && typeof raw === 'object' && raw.orders && typeof raw.orders === 'object' ? raw.orders : raw;
  const arr = Array.isArray(map) ? map : Object.values(map && typeof map === 'object' ? map : {});
  return arr
    .filter((o) => o && typeof o === 'object' && !CLOSED.has(String(o.status || '').toLowerCase()))
    .map((o) => ({
      game,
      id: o.id || o.ref || '-',
      status: o.status || '-',
      userId: o.userId || null,
      item: o.packLabel || (o.robux ? `${o.robux} Robux` : o.pack || o.tier || '-'),
      price: Number(o.price ?? o.charged ?? 0) || 0,
      at: o.createdAt || o.at || null,
      ...extra,
    }));
}
const TOPUP_SOURCE_TEXT = {
  truemoney: 'TrueMoney (ซองของขวัญ)',
  slipok: 'พร้อมเพย์ (สลิป)',
  admin: 'แอดมินเติมให้',
};

function summarizeRange(sales, txLog, fromDay, toDay) {
  const inRange = (ts) => { const d = bkkDay(ts); return d >= fromDay && d <= toDay; };
  const list = sales.filter((s) => s.ts && inRange(s.ts));
  let revenue = 0, cost = 0, profit = 0, missing = 0;
  for (const s of list) {
    const price = Number(s.price) || 0;
    revenue += price;
    if (s.cost == null) missing++;
    else { const c = Number(s.cost) || 0; cost += c; profit += price - c; }
  }
  const tx = txLog.filter((t) => t && t.at && inRange(t.at));
  const credits = tx.filter((t) => t.type === 'credit');
  const topups = credits.reduce((a, t) => a + (Number(t.amount) || 0), 0);
  const sources = {};
  for (const c of credits) {
    const k = TOPUP_SOURCE_TEXT[c.source] || c.source || 'อื่นๆ';
    sources[k] = round2((sources[k] || 0) + (Number(c.amount) || 0));
  }
  const debits = tx.filter((t) => t.type === 'debit');
  const spent = debits.reduce((a, t) => a + (Number(t.amount) || 0), 0);
  return {
    sales: { count: list.length, revenue: round2(revenue), cost: round2(cost), profit: round2(profit), missing },
    topups: { total: round2(topups), count: credits.length, sources },
    spent: { total: round2(spent), count: debits.length },
  };
}

function buildSummary() {
  const today = todayBkk();
  const sales = loadSales();
  const wallet = loadWallet();
  const weekFrom = (() => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
  const monthFrom = `${today.slice(0, 7)}-01`;

  const periods = {
    today: { label: 'วันนี้', from: today, to: today, ...summarizeRange(sales, wallet.txLog, today, today) },
    week: { label: 'สัปดาห์นี้', from: weekFrom, to: today, ...summarizeRange(sales, wallet.txLog, weekFrom, today) },
    month: { label: 'เดือนนี้', from: monthFrom, to: today, ...summarizeRange(sales, wallet.txLog, monthFrom, today) },
  };

  const daily = [];
  for (let i = 13; i >= 0; i--) {
    const day = shiftDay(today, -i);
    const s = summarizeRange(sales, wallet.txLog, day, day);
    daily.push({
      day,
      label: `${day.slice(8, 10)}/${day.slice(5, 7)}`,
      revenue: s.sales.revenue,
      profit: s.sales.profit,
      topups: s.topups.total,
      spent: s.spent.total,
      orders: s.sales.count,
    });
  }

  const todaySales = sales.filter((s) => s.ts && bkkDay(s.ts) === today);
  const prodMap = {};
  for (const s of todaySales) {
    const k = String(s.productName || 'ไม่ระบุ');
    if (!prodMap[k]) prodMap[k] = { name: k, count: 0, revenue: 0 };
    prodMap[k].count++;
    prodMap[k].revenue = round2(prodMap[k].revenue + (Number(s.price) || 0));
  }
  const topProducts = Object.values(prodMap).sort((a, b) => b.revenue - a.revenue).slice(0, 5);

  const recentSales = [...sales]
    .filter((s) => s.ts)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 15)
    .map((s) => ({
      ts: s.ts,
      day: bkkDay(s.ts),
      productName: s.productName || '-',
      price: Number(s.price) || 0,
      cost: s.cost == null ? null : Number(s.cost) || 0,
      employee: s.employee || null,
      ticketNo: s.ticketNo ?? null,
    }));

  const boostOrders = wallet.orders.map((o) => ({
    id: o.ref || o.id || '-',
    status: o.status || 'open',
    userId: o.userId || null,
    price: Number(o.charged ?? o.price ?? 0) || 0,
    tier: o.tier || '-',
    qty: o.qty ?? null,
    at: o.createdAt || null,
  }));
  const inflight = wallet.inflight.map((f) => ({
    id: f.id || '-',
    kind: f.kind || '-',
    status: f.status || '-',
    amount: f.amount ?? null,
    userId: f.userId || null,
    at: f.startedAt || null,
  }));
  const gamePending = [
    ...loadOpenOrders(envPath('ROV_ORDERS_FILE', 'rov_orders.json'), 'ROV'),
    ...loadOpenOrders(envPath('FF_ORDERS_FILE', 'ff_orders.json'), 'Free Fire'),
    ...loadOpenOrders(envPath('ROBUX_ORDERS_FILE', 'robux_orders.json'), 'Roblox'),
  ];
  const melodyPending = loadOpenOrders(envPath('MELODY_ORDERS_FILE', 'melody_orders.json'), 'Melody Boost');

  return {
    generatedAt: Date.now(),
    today,
    todayLabel: fmtThaiDay(today),
    periods,
    daily,
    topProducts,
    recentSales,
    pending: { boostOrders, inflight, games: gamePending, melody: melodyPending },
  };
}

// ───────────────────────── หน้าเว็บ ─────────────────────────
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loginPage(error = '') {
  return `<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>เข้าสู่แดชบอร์ด</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#0d1117;color:#e6edf3;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
.box{width:100%;max-width:360px;background:#161b22;border:1px solid #30363d;border-radius:16px;padding:24px}
h1{font-size:19px;margin:0 0 6px}p{color:#8b949e;font-size:13px;margin:0 0 18px}
input{width:100%;padding:12px;border-radius:10px;border:1px solid #30363d;background:#0d1117;color:#e6edf3;font-size:16px;margin-bottom:12px}
button{width:100%;padding:12px;border:0;border-radius:10px;background:#238636;color:#fff;font-size:16px;font-weight:600}
.err{background:#3d1b1b;color:#ff7b72;padding:10px;border-radius:10px;font-size:13px;margin-bottom:12px}
</style></head><body><form class="box" method="POST" action="/login">
<h1>📊 แดชบอร์ดสรุปยอด</h1><p>ใส่รหัสผ่านเพื่อดูข้อมูลการเงิน</p>
${error ? `<div class="err">${esc(error)}</div>` : ''}
<input type="password" name="password" placeholder="รหัสผ่าน" autocomplete="current-password" autofocus required>
<button type="submit">เข้าสู่ระบบ</button></form></body></html>`;
}

function dashboardPage() {
  return `<!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>แดชบอร์ดสรุปยอด</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#0d1117;color:#e6edf3;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:15px}
.wrap{max-width:760px;margin:0 auto;padding:16px 14px 48px}
header{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px}
header h1{font-size:19px;margin:0}
header .sub{color:#8b949e;font-size:12px;margin-top:2px}
.logout{background:#21262d;border:1px solid #30363d;color:#e6edf3;border-radius:10px;padding:8px 12px;font-size:13px}
h2{font-size:15px;margin:22px 0 10px;color:#c9d1d9}
.cards{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
.card{background:#161b22;border:1px solid #30363d;border-radius:14px;padding:13px 14px}
.card .k{color:#8b949e;font-size:12px;margin-bottom:4px}
.card .v{font-size:22px;font-weight:700;line-height:1.2}
.card .s{color:#8b949e;font-size:12px;margin-top:4px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.pill{background:#161b22;border:1px solid #30363d;border-radius:12px;padding:10px;text-align:center}
.pill .k{font-size:11px;color:#8b949e}.pill .v{font-size:16px;font-weight:700;margin-top:3px}.pill .v.small{font-size:13px}
.chart{display:flex;align-items:flex-end;gap:4px;height:130px;background:#161b22;border:1px solid #30363d;border-radius:14px;padding:12px 10px}
.bar{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;gap:3px}
.bar .b1{background:#2ea043;border-radius:4px 4px 0 0;min-height:2px}
.bar .lbl{font-size:9px;color:#8b949e;text-align:center;white-space:nowrap}
.list{background:#161b22;border:1px solid #30363d;border-radius:14px;overflow:hidden}
.row{display:flex;justify-content:space-between;gap:10px;padding:11px 13px;border-bottom:1px solid #21262d;font-size:13px}
.row:last-child{border-bottom:0}
.row .r{text-align:right;white-space:nowrap;color:#7ee787;font-weight:600}
.row .m{color:#8b949e;font-size:11px;margin-top:2px}
.empty{color:#8b949e;font-size:13px;padding:13px}
.badge{display:inline-block;background:#1f6feb33;color:#79c0ff;border-radius:6px;padding:1px 6px;font-size:11px;margin-right:4px}
.warn{color:#f0883e}
footer{color:#8b949e;font-size:11px;text-align:center;margin-top:22px}
</style></head><body><div class="wrap">
<header><div><h1>📊 COMET NEW · แดชบอร์ด</h1><div class="sub" id="updated">กำลังโหลด…</div></div>
<form method="POST" action="/logout"><button class="logout">ออก</button></form></header>
<div id="app">กำลังโหลด…</div>
<footer>อัปเดตอัตโนมัติทุก 60 วินาที</footer>
</div>
<script>
const baht = n => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtTime = ts => ts ? new Date(ts).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '-';
function render(d) {
  const t = d.periods.today, w = d.periods.week, m = d.periods.month;
  const maxBar = Math.max(...d.daily.map(x => Math.max(x.revenue, x.topups)), 1);
  const barHtml = d.daily.map(x => {
    const h = Math.round((x.revenue / maxBar) * 82);
    return '<div class="bar" title="' + x.label + ' รายได้ ' + baht(x.revenue) + ' บาท · เติม ' + baht(x.topups) + ' บาท"><div class="b1" style="height:' + h + '%"></div><div class="lbl">' + x.label.slice(0,2) + '</div></div>';
  }).join('');
  const prodHtml = d.topProducts.length ? d.topProducts.map(p =>
    '<div class="row"><div>' + esc(p.name) + '</div><div class="r">' + baht(p.revenue) + ' ฿<div class="m">' + p.count + ' ออเดอร์</div></div></div>'
  ).join('') : '<div class="empty">วันนี้ยังไม่มียอดขาย</div>';
  const srcHtml = Object.entries(t.topups.sources).map(([k, v]) => '<div class="m">• ' + esc(k) + ': ' + baht(v) + ' บาท</div>').join('');
  const p = d.pending;
  const pendRows = [];
  for (const o of p.boostOrders) pendRows.push('<div class="row"><div><span class="badge">บูสต์</span>' + esc(o.id) + '<div class="m">' + esc(o.tier) + ' · ' + fmtTime(o.at) + '</div></div><div class="r warn">' + baht(o.price) + ' ฿</div></div>');
  for (const o of p.games) pendRows.push('<div class="row"><div><span class="badge">' + esc(o.game) + '</span>' + esc(o.item) + '<div class="m">' + esc(o.id) + ' · ' + esc(o.status) + ' · ' + fmtTime(o.at) + '</div></div><div class="r warn">' + baht(o.price) + ' ฿</div></div>');
  for (const o of p.melody) pendRows.push('<div class="row"><div><span class="badge">Melody</span>' + esc(o.item) + '<div class="m">' + esc(o.id) + ' · ' + esc(o.status) + ' · ' + fmtTime(o.at) + '</div></div><div class="r warn">' + baht(o.price) + ' ฿</div></div>');
  for (const f of p.inflight) pendRows.push('<div class="row"><div><span class="badge">เติมเครดิต</span>' + esc(f.kind) + '<div class="m">' + esc(f.id) + ' · ' + esc(f.status) + ' · ' + fmtTime(f.at) + '</div></div><div class="r warn">' + baht(f.amount) + ' ฿</div></div>');
  const recentHtml = d.recentSales.length ? d.recentSales.map(s =>
    '<div class="row"><div>' + esc(s.productName) + '<div class="m">' + fmtTime(s.ts) + (s.employee ? ' · ' + esc(s.employee) : '') + '</div></div><div class="r">' + baht(s.price) + ' ฿<div class="m">' + (s.cost == null ? '⚠️ ไม่มีต้นทุน' : 'กำไร ' + baht(s.price - s.cost)) + '</div></div></div>'
  ).join('') : '<div class="empty">ยังไม่มีรายการขาย</div>';

  document.getElementById('updated').textContent = 'ข้อมูลวันที่ ' + d.todayLabel + ' · อัปเดต ' + new Date(d.generatedAt).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
  document.getElementById('app').innerHTML =
    '<h2>วันนี้</h2><div class="cards">' +
    '<div class="card"><div class="k">🧾 รายได้จากตั๋ว</div><div class="v">' + baht(t.sales.revenue) + ' ฿</div><div class="s">' + t.sales.count + ' ออเดอร์</div></div>' +
    '<div class="card"><div class="k">💰 กำไรวันนี้</div><div class="v">' + baht(t.sales.profit) + ' ฿</div><div class="s">' + (t.sales.missing ? '⚠️ ' + t.sales.missing + ' รายการไม่มีต้นทุน' : 'ต้นทุน ' + baht(t.sales.cost) + ' ฿') + '</div></div>' +
    '<div class="card"><div class="k">💳 เติมเครดิตวันนี้</div><div class="v">' + baht(t.topups.total) + ' ฿</div><div class="s">' + t.topups.count + ' รายการ' + srcHtml + '</div></div>' +
    '<div class="card"><div class="k">🎮 ใช้เครดิตวันนี้</div><div class="v">' + baht(t.spent.total) + ' ฿</div><div class="s">' + t.spent.count + ' รายการ</div></div>' +
    '</div>' +
    '<h2>ภาพรวม</h2><div class="grid3">' +
    '<div class="pill"><div class="k">รายได้สัปดาห์นี้</div><div class="v">' + baht(w.sales.revenue) + ' ฿</div></div>' +
    '<div class="pill"><div class="k">รายได้เดือนนี้</div><div class="v">' + baht(m.sales.revenue) + ' ฿</div></div>' +
    '<div class="pill"><div class="k">กำไรเดือนนี้</div><div class="v">' + baht(m.sales.profit) + ' ฿</div></div>' +
    '</div>' +
    '<h2>รายได้ 14 วันล่าสุด</h2><div class="chart">' + barHtml + '</div>' +
    '<h2>สินค้าขายดีวันนี้</h2><div class="list">' + prodHtml + '</div>' +
    '<h2>⏳ ออเดอร์/รายการค้าง (' + pendRows.length + ')</h2><div class="list">' + (pendRows.length ? pendRows.join('') : '<div class="empty">ไม่มีงานค้าง</div>') + '</div>' +
    '<h2>🧾 รายการขายล่าสุด</h2><div class="list">' + recentHtml + '</div>';
}
async function load() {
  try {
    const r = await fetch('/api/summary', { credentials: 'same-origin' });
    if (r.status === 401) { location.href = '/login'; return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    render(await r.json());
  } catch (e) {
    document.getElementById('app').textContent = 'โหลดข้อมูลไม่สำเร็จ: ' + e.message;
  }
}
load(); setInterval(load, 60000);
</script></body></html>`;
}

// ───────────────────────── เซิร์ฟเวอร์ + auth ─────────────────────────
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isAuthed(req) {
  const sid = parseCookies(req).dash_sid;
  if (!sid) return false;
  const exp = sessions.get(sid);
  if (!exp || exp < Date.now()) { sessions.delete(sid); return false; }
  return true;
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}
function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('ใหญ่เกินไป')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
const baseHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};
function send(res, status, body, type = 'text/html; charset=utf-8', extra = {}) {
  res.writeHead(status, { ...baseHeaders, 'Content-Type': type, ...extra });
  res.end(body);
}

function startDashboard(opts = {}) {
  const port = Number(opts.port || process.env.DASHBOARD_PORT) || 8787;
  const password = resolvePassword(opts.password);
  const log = opts.log || console.log;
  const warn = opts.warn || console.error;

  // ไม่มีรหัสผ่านใน .env → ไม่เปิดเซิร์ฟเวอร์และไม่เปิด tunnel (กันข้อมูลการเงินหลุด)
  if (!password) {
    warn('[dashboard] ยังไม่ได้ตั้ง DASHBOARD_PASSWORD ใน .env — ปิดแดชบอร์ดและ tunnel ไว้ก่อน');
    return Promise.resolve({ disabled: true, port: null, url: null, password: '', server: null, publicUrl: null, tunnel: null });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://localhost');
      const ip = req.socket.remoteAddress || 'unknown';

      if (u.pathname === '/health') return send(res, 200, 'ok', 'text/plain; charset=utf-8');
      if (u.pathname === '/login' && req.method === 'GET') return send(res, 200, isAuthed(req) ? '<script>location.href="/"</script>' : loginPage());
      if (u.pathname === '/login' && req.method === 'POST') {
        const att = loginAttempts.get(ip);
        if (att && att.count >= 5 && att.until > Date.now()) return send(res, 429, loginPage('ลองผิดหลายครั้งเกินไป รอสักครู่แล้วลองใหม่'));
        let body = '';
        try { body = await readBody(req); } catch { return send(res, 413, loginPage('ข้อมูลใหญ่เกินไป')); }
        const pw = new URLSearchParams(body).get('password') || '';
        if (!password || !safeEqual(pw, password)) {
          const cur = att && att.until > Date.now() ? att : { count: 0, until: 0 };
          loginAttempts.set(ip, { count: cur.count + 1, until: Date.now() + 10 * 60 * 1000 });
          return send(res, 401, loginPage('รหัสผ่านไม่ถูกต้อง'));
        }
        loginAttempts.delete(ip);
        const sid = crypto.randomBytes(24).toString('hex');
        sessions.set(sid, Date.now() + SESSION_TTL_MS);
        return send(res, 302, '', 'text/plain', { Location: '/', 'Set-Cookie': `dash_sid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}` });
      }
      if (u.pathname === '/logout' && req.method === 'POST') {
        const sid = parseCookies(req).dash_sid;
        if (sid) sessions.delete(sid);
        return send(res, 302, '', 'text/plain', { Location: '/login', 'Set-Cookie': 'dash_sid=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0' });
      }
      if (u.pathname === '/') {
        if (!isAuthed(req)) return send(res, 302, '', 'text/plain', { Location: '/login' });
        return send(res, 200, dashboardPage());
      }
      if (u.pathname === '/api/summary') {
        if (!isAuthed(req)) return send(res, 401, JSON.stringify({ error: 'unauthorized' }), 'application/json; charset=utf-8');
        return send(res, 200, JSON.stringify(buildSummary()), 'application/json; charset=utf-8');
      }
      return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    } catch (err) {
      warn('[dashboard] request error:', err && err.message);
      try { send(res, 500, 'Internal error', 'text/plain; charset=utf-8'); } catch { /* ignore */ }
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', async () => {
      log(`🖥️ แดชบอร์ดในเครื่อง: http://127.0.0.1:${port}`);
      const info = { port, url: `http://127.0.0.1:${port}`, password, server, publicUrl: null, tunnel: null };
      const useTunnel = opts.tunnel !== false && String(process.env.DASHBOARD_TUNNEL ?? '1') !== '0';
      if (useTunnel) info.tunnel = await startTunnel(port, { log, warn, onUrl: (url) => { info.publicUrl = url; if (opts.onUrl) opts.onUrl(url); } });
      if (opts.password && opts.onPassword) opts.onPassword(password);
      resolve(info);
    });
  });
}

// ───────────────────────── public tunnel (cloudflared) ─────────────────────────
function cloudflaredAsset() {
  const p = process.platform, a = process.arch;
  if (p === 'win32') return { file: 'cloudflared.exe', asset: a === 'arm64' ? 'cloudflared-windows-arm64.exe' : 'cloudflared-windows-amd64.exe' };
  if (p === 'linux') return { file: 'cloudflared', asset: a === 'arm64' ? 'cloudflared-linux-arm64' : a === 'arm' ? 'cloudflared-linux-arm' : a === 'ia32' ? 'cloudflared-linux-386' : 'cloudflared-linux-amd64' };
  return { file: 'cloudflared', asset: '' };
}

function downloadFile(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'cloudflared-downloader' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(downloadFile(new URL(res.headers.location, url).toString(), dest, redirects - 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
      const tmp = `${dest}.part`;
      const out = fs.createWriteStream(tmp);
      res.pipe(out);
      out.on('finish', () => out.close(() => {
        try { fs.renameSync(tmp, dest); } catch (err) { return reject(err); }
        resolve(dest);
      }));
      out.on('error', (err) => { try { out.destroy(); } catch { /* ignore */ } reject(err); });
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('timeout')));
  });
}

// หา cloudflared: CLOUDFLARED_BIN → ไฟล์ในโปรเจกต์ → bin/ ที่เคยโหลดไว้ → ดาวน์โหลดอัตโนมัติตามระบบ
async function ensureCloudflared({ log, warn }) {
  const given = (process.env.CLOUDFLARED_BIN || '').trim();
  if (given && fs.existsSync(given)) return given;
  const { file, asset } = cloudflaredAsset();
  const local = path.join(ROOT, file);
  if (fs.existsSync(local)) return local;
  const binDir = path.join(ROOT, 'bin');
  const cached = path.join(binDir, file);
  if (fs.existsSync(cached)) return cached;
  if (!asset) return file; // ให้ spawn หาใน PATH เอง
  const url = `https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`;
  try {
    fs.mkdirSync(binDir, { recursive: true });
    log(`[dashboard] ยังไม่มี cloudflared — กำลังดาวน์โหลดอัตโนมัติ (${asset})...`);
    await downloadFile(url, cached);
    try { fs.chmodSync(cached, 0o755); } catch { /* ignore */ }
    log(`[dashboard] ดาวน์โหลด cloudflared สำเร็จ: ${cached}`);
    return cached;
  } catch (err) {
    warn(`[dashboard] ดาวน์โหลด cloudflared ไม่สำเร็จ: ${err.message} — ถ้าโฮสต์อัปโหลดไฟล์ไม่ได้ ให้สั่งใน Terminal ของโฮสต์: curl -L -o ${file} ${url} && chmod +x ${file}`);
    return file;
  }
}

async function startTunnel(port, { log, warn, onUrl }) {
  const bin = await ensureCloudflared({ log, warn });
  let child;
  try {
    child = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    warn(`[dashboard] เปิด tunnel ไม่ได้: ${err.message} — เปิดดูในเครื่องได้ที่ http://127.0.0.1:${port}`);
    return null;
  }
  let found = false;
  const onData = (buf) => {
    const text = String(buf);
    if (found) return;
    const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (m) {
      found = true;
      const url = m[0];
      try { fs.writeFileSync(path.join(ROOT, 'dashboard_url.txt'), url); } catch { /* ignore */ }
      log(`🌐 ลิงก์แดชบอร์ดสำหรับมือถือ (ผ่านเน็ต): ${url}`);
      onUrl?.(url);
    }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('error', (err) => {
    warn(`[dashboard] เปิด tunnel ไม่ได้ (${err.message}) — ตรวจว่ามี cloudflared.exe หรือติดตั้ง cloudflared แล้ว`);
  });
  child.on('exit', (code) => {
    if (!found) warn(`[dashboard] tunnel ปิดก่อนพร้อมใช้งาน (code ${code})`);
  });
  return child;
}

module.exports = { startDashboard, buildSummary };
