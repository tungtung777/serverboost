// บอท → เว็บ (ซิงก์ข้อมูลจริง): แคตตาล็อกสินค้า (sku_costs) + ออเดอร์ (orders)
// ใช้คีย์เดียวกับ job queue (header x-bot-key) — ใช้ fetch ของ Node เอง ไม่มีไลบรารีเพิ่ม
const fs = require('fs');
const path = require('path');

const CATALOG_CHUNK = 300;
const ORDERS_CHUNK = 200;
const ORDERS_EVERY_MS = 10 * 60 * 1000;

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const toNum = (v) => {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};
const toIso = (v) => {
    if (v == null || v === '') return null;
    const d = typeof v === 'number' ? new Date(v) : new Date(String(v));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const readJson = (file, fallback) => {
    try {
        if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
        console.error(`[data-sync] อ่าน ${path.basename(file)} ไม่ได้:`, e.message);
    }
    return fallback;
};
const firstExisting = (...candidates) => candidates.find((p) => p && fs.existsSync(p)) || candidates[candidates.length - 1];

/** รายการสินค้าจาก loadFrames() → แถวสำหรับ sku_costs (ไม่แตะต้นทุนที่แก้ไว้) */
function collectCatalog(items, getPrices) {
    const out = new Map();
    for (const f of Array.isArray(items) ? items : []) {
        if (!f || !f.name) continue;
        const sku = str(f.sku || f.productId || '', 200);
        if (!sku) continue;
        const units = f.kind === 'Bundles' ? Math.max(1, Math.trunc(Number(f.bundle)) || 1) : 1;
        let sell = null;
        try { sell = typeof getPrices === 'function' ? getPrices(f) : null; } catch (e) { sell = null; }
        const sellNum = (v) => { const n = toNum(v); return n != null && n > 0 ? n : null; };
        let image = f.image || f.fallbackImage || f.imageUrl
            || (f.asset ? `https://cdn.discordapp.com/avatar-decoration-presets/${f.asset}.png` : null);
        if (!image && f.kind === 'ป้ายชื่อ' && f.sku) image = `https://cdn.discordapp.com/media/v1/collectibles-shop/${f.sku}/static`;
        const video = f.video || f.videoUrl || null;
        out.set(sku, {
            skuId: sku,
            productId: str(f.productId || f.id || '', 200) || null,
            name: str(f.name, 300),
            collectionId: str(f.collection || '', 200) || null,
            units,
            kind: str(f.kind || '', 80) || null,
            price: toNum(f.price),
            priceNitro: toNum(f.priceNitro),
            priceMail: sellNum(sell?.mailNo),
            priceMailNitro: sellNum(sell?.mailNitro),
            priceGift: sellNum(sell?.gift),
            imageUrl: image ? str(image, 500) : null,
            videoUrl: video ? str(video, 500) : null,
        });
    }
    return [...out.values()];
}

/** รวมออเดอร์จากไฟล์ของบอท → แถวสำหรับ orders (id มี prefix ตามบริการ กันชนกัน) */
function collectOrders(env = process.env) {
    const root = __dirname;
    const walletFile = path.resolve(root, (env.CUSTOMER_WALLET_FILE || '').trim() || 'customer_wallet.json');
    const fileOf = (envKey, def, besideWallet = false) => firstExisting(
        (env[envKey] || '').trim() ? path.resolve(root, env[envKey].trim()) : null,
        path.join(root, def),
        besideWallet ? path.join(path.dirname(walletFile), def) : null,
    );

    const out = new Map();
    const put = (o) => { if (o && o.id && !out.has(o.id)) out.set(o.id, o); };

    // 1) ยอดขายที่ปิดตั๋วแล้ว (sales.json)
    const sales = readJson(fileOf('SALES_FILE', 'sales.json'), []);
    for (const s of Array.isArray(sales) ? sales : []) {
        if (!s || !s.key) continue;
        const cancelled = String(s.productType || '').toLowerCase() === 'cancel';
        put({
            id: str(`shop:${s.key}`, 200),
            service: 'shop',
            status: cancelled ? 'cancelled' : 'done',
            title: str(s.productName || (s.ticketNo ? `ตั๋ว #${s.ticketNo}` : 'ออเดอร์ร้าน'), 300),
            customerId: s.userId ? str(s.userId, 100) : null,
            customerName: null,
            amount: toNum(s.price),
            createdAt: toIso(s.ts),
            payload: s,
        });
    }

    // 2) ออเดอร์บูสต์ที่ยังเปิดอยู่ (customer_wallet.json orders)
    const w = readJson(walletFile, {});
    for (const [ref, o] of Object.entries(w?.orders || {})) {
        if (!o || typeof o !== 'object') continue;
        put({
            id: str(`boost:${ref}`, 200),
            service: 'boost',
            status: str(o.status || 'open', 40).toLowerCase(),
            title: str(`${o.tier || 'บูสต์'}${o.qty ? ` · ${o.qty} บูสต์` : ''}`, 300),
            customerId: o.userId ? str(o.userId, 100) : null,
            customerName: null,
            amount: toNum(o.charged),
            createdAt: toIso(o.createdAt),
            payload: o,
        });
    }

    // 3) Melody Boost (melody_orders.json orders)
    const m = readJson(fileOf('MELODY_ORDERS_FILE', 'melody_orders.json', true), {});
    for (const [ref, o] of Object.entries(m?.orders || {})) {
        if (!o || typeof o !== 'object') continue;
        const snap = o.last_snapshot || {};
        const amt = o.amount != null ? `${o.amount} บูสต์` : '';
        put({
            id: str(`melody:${ref}`, 200),
            service: 'melody',
            status: str(snap.status || o.state || 'pending', 40).toLowerCase(),
            title: str(`Melody Boost ${o.server || ''}${amt ? ` · ${amt}` : ''}`.replace(/\s+/g, ' ').trim(), 300),
            customerId: (o.userId || o.discordId) ? str(o.userId || o.discordId, 100) : null,
            customerName: o.nickTxt ? null : (o.nick ? str(o.nick, 200) : null),
            amount: null, // amount ของ melody = จำนวนบูสต์ ไม่ใช่เงิน
            createdAt: toIso(o.created_at),
            payload: o,
        });
    }

    // 4) ออเดอร์เกม/โรบัค (ROV / Free Fire / Roblox)
    for (const [service, envKey, def] of [
        ['rov', 'ROV_ORDERS_FILE', 'rov_orders.json'],
        ['ff', 'FF_ORDERS_FILE', 'ff_orders.json'],
        ['robux', 'ROBUX_ORDERS_FILE', 'robux_orders.json'],
    ]) {
        const raw = readJson(fileOf(envKey, def, true), {});
        const map = raw && typeof raw === 'object' && raw.orders && typeof raw.orders === 'object' ? raw.orders : raw;
        const arr = Array.isArray(map) ? map : Object.values(map && typeof map === 'object' ? map : {});
        for (const o of arr) {
            if (!o || typeof o !== 'object' || !o.id) continue;
            put({
                id: str(`${service}:${o.id}`, 200),
                service,
                status: str(o.status || 'open', 40).toLowerCase(),
                title: str(o.packLabel || (o.robux ? `${o.robux} Robux` : o.pack || o.tier || 'ออเดอร์'), 300),
                customerId: o.userId ? str(o.userId, 100) : null,
                customerName: o.discordName ? str(o.discordName, 200) : null,
                amount: toNum(o.price),
                createdAt: toIso(o.createdAt),
                payload: o,
            });
        }
    }

    return [...out.values()];
}

function setupDataSync({ baseUrl, apiKey, getCatalog, getPrices, env = process.env, log = console.log, ordersEveryMs = ORDERS_EVERY_MS } = {}) {
    const base = String(baseUrl || '').trim().replace(/\/+$/, '');
    const key = String(apiKey || '').trim();
    if (!base || !key) {
        console.log('[data-sync] ปิดใช้งาน: ยังไม่ได้ตั้ง WEB_BASE_URL หรือ BOT_API_KEY ใน .env');
        return { disabled: true, pushCatalog: async () => ({ skipped: true }), pushOrders: async () => ({ skipped: true }), start() {}, stop() {} };
    }
    const headers = { 'content-type': 'application/json', 'x-bot-key': key };
    let stopped = false;
    let timer = null;

    async function post(pathname, body) {
        const r = await fetch(`${base}${pathname}`, {
            method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
        });
        const txt = await r.text();
        let data = null;
        try { data = JSON.parse(txt); } catch { /* ไม่ใช่ JSON */ }
        if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
        return data || {};
    }

    async function pushCatalog() {
        if (stopped) return { skipped: true };
        let list = [];
        try { list = typeof getCatalog === 'function' ? getCatalog() : []; } catch (e) { console.error('[data-sync] อ่านแคตตาล็อกไม่ได้:', e.message); }
        const items = collectCatalog(list, getPrices);
        let upserted = 0;
        for (let i = 0; i < items.length; i += CATALOG_CHUNK) {
            const r = await post('/api/bot/sync/catalog', { items: items.slice(i, i + CATALOG_CHUNK) });
            upserted += Number(r.upserted) || 0;
        }
        log(`[data-sync] ซิงก์สินค้า ${upserted}/${items.length} รายการ`);
        return { items: items.length, upserted };
    }

    async function pushOrders() {
        if (stopped) return { skipped: true };
        const rows = collectOrders(env);
        let upserted = 0;
        for (let i = 0; i < rows.length; i += ORDERS_CHUNK) {
            const r = await post('/api/bot/sync/orders', { orders: rows.slice(i, i + ORDERS_CHUNK) });
            upserted += Number(r.upserted) || 0;
        }
        if (rows.length) log(`[data-sync] ซิงก์ออเดอร์ ${upserted}/${rows.length} รายการ`);
        return { orders: rows.length, upserted };
    }

    function start() {
        if (stopped || timer) return;
        timer = setInterval(() => {
            pushOrders().catch((e) => console.error('[data-sync] ซิงก์ออเดอร์ไม่สำเร็จ:', e.message));
        }, ordersEveryMs);
        if (timer.unref) timer.unref();
        pushCatalog().catch((e) => console.error('[data-sync] ซิงก์สินค้าไม่สำเร็จ:', e.message));
        pushOrders().catch((e) => console.error('[data-sync] ซิงก์ออเดอร์ไม่สำเร็จ:', e.message));
        log(`[data-sync] เริ่มซิงก์ข้อมูลกับเว็บ → ${base} (ออเดอร์ทุก ${Math.max(1, Math.round(ordersEveryMs / 60000))} นาที)`);
    }

    function stop() {
        stopped = true;
        if (timer) clearInterval(timer);
        timer = null;
    }

    return { start, stop, pushCatalog, pushOrders };
}

module.exports = { setupDataSync, collectCatalog, collectOrders };
