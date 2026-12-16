// ════════════════════════════════════════════════════════════
//  announceImage.js — สร้างภาพรวมประกาศคอลแลกชั่น (PNG)
//    แบนเนอร์หัว (hero_banner_url + โลโก้คอลแลกชั่นจาก discord_shop.json)
//    + การ์ดบันเดิลเรียงตาราง (fg_static/bg_static ของแต่ละบันเดิล)
//    + แถบลิงก์เชิญ Discord ด้านล่าง
// ════════════════════════════════════════════════════════════
const sharp = require('sharp');

const W = 1200;
const HEADER_H = 230;
const PAD_X = 32;
const GAP = 16;
const COLS = 3;
const CARD_W = Math.floor((W - PAD_X * 2 - GAP * (COLS - 1)) / COLS);   // 3 การ์ดต่อแถว
const CARD_H = Math.round(CARD_W / 2);                                  // สัดส่วน 2:1 เหมือน fg_static
const FONT = "'Leelawadee UI','Tahoma','Segoe UI','Noto Sans Thai','DejaVu Sans',sans-serif";

const assetCache = new Map();   // url → { buf, at }
const CACHE_TTL = 30 * 60 * 1000;

async function fetchAsset(url) {
    const hit = assetCache.get(url);
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.buf;
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error(`โหลดรูปไม่ได้ (${r.status}) ${url.slice(0, 80)}`);
    const buf = Buffer.from(await r.arrayBuffer());
    assetCache.set(url, { buf, at: Date.now() });
    return buf;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** พื้นหลังหัวเรื่องเมื่อไม่มีแบนเนอร์ */
function gradientHeader() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${HEADER_H}">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1e1b4b"/><stop offset="55%" stop-color="#3b2f7a"/><stop offset="100%" stop-color="#0ea5e9"/>
        </linearGradient></defs>
        <rect width="${W}" height="${HEADER_H}" fill="url(#g)"/>
    </svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}

/** การ์ด 1 ใบ: bg_static + fg_static ครอบมุมมน */
async function makeCard(shot) {
    let base;
    if (shot.bg) {
        try { base = await sharp(await fetchAsset(shot.bg)).resize(CARD_W, CARD_H, { fit: 'cover' }).png().toBuffer(); } catch (_) { base = null; }
    }
    if (!base) {
        base = await sharp({ create: { width: CARD_W, height: CARD_H, channels: 4, background: { r: 26, g: 28, b: 34, alpha: 1 } } }).png().toBuffer();
    }
    const layers = [];
    if (shot.fg) {
        try {
            const fg = await sharp(await fetchAsset(shot.fg)).resize(CARD_W, CARD_H, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
            layers.push({ input: fg, left: 0, top: 0 });
        } catch (e) { console.error('[ประกาศ] รูปบันเดิลโหลดไม่ได้:', e.message); }
    }
    const merged = await sharp(base).composite(layers).png().toBuffer();
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}"><rect width="${CARD_W}" height="${CARD_H}" rx="18" fill="#fff"/></svg>`);
    return sharp(merged).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}

/**
 * สร้างภาพรวมประกาศคอลแลกชั่น
 * @param {object} o
 * @param {string} o.collectionName
 * @param {string|null} o.bannerUrl
 * @param {string|null} o.logoUrl
 * @param {{fg?:string|null,bg?:string|null,name?:string}[]} o.cards
 * @param {string} o.inviteUrl
 * @returns {Promise<{buffer: Buffer, name: string}>}
 */
async function renderCollectionImage({ collectionName = '', bannerUrl = null, logoUrl = null, cards = [], inviteUrl = '', maxCards = 12 } = {}) {
    const shown = (cards || []).filter(c => c && (c.fg || c.bg)).slice(0, maxCards);
    const rows = Math.max(1, Math.ceil(shown.length / COLS));
    const gridH = shown.length ? rows * CARD_H + (rows - 1) * GAP : 0;
    const footerH = 64;
    const H = HEADER_H + 28 + gridH + (gridH ? 28 : 12) + footerH + 30;

    const layers = [];

    // ── แบนเนอร์หัวเรื่อง ──
    let header;
    if (bannerUrl) {
        try {
            header = await sharp(await fetchAsset(bannerUrl)).resize(W, HEADER_H, { fit: 'cover', position: 'centre' }).png().toBuffer();
        } catch (e) { console.error('[ประกาศ] แบนเนอร์หัวโหลดไม่ได้:', e.message); header = null; }
    }
    if (!header) header = await gradientHeader();
    layers.push({ input: header, left: 0, top: 0 });

    // ไล่สีมืดด้านซ้าย/ล่างของแบนเนอร์ให้โลโก้/ตัวอักษรอ่านง่าย
    const fade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${HEADER_H}">
        <defs>
            <linearGradient id="f" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#0b0c10" stop-opacity="0.78"/>
                <stop offset="55%" stop-color="#0b0c10" stop-opacity="0.18"/>
                <stop offset="100%" stop-color="#0b0c10" stop-opacity="0"/>
            </linearGradient>
            <linearGradient id="b" x1="0" y1="0" x2="0" y2="1">
                <stop offset="70%" stop-color="#0f1013" stop-opacity="0"/>
                <stop offset="100%" stop-color="#0f1013" stop-opacity="0.95"/>
            </linearGradient>
        </defs>
        <rect width="${W}" height="${HEADER_H}" fill="url(#f)"/>
        <rect width="${W}" height="${HEADER_H}" fill="url(#b)"/>
    </svg>`);
    layers.push({ input: fade, left: 0, top: 0 });

    // โลโก้คอลแลกชั่น (ถ้ามี) · ไม่มี → ชื่อคอลแลกชั่น
    let logoDone = false;
    if (logoUrl) {
        try {
            const logo = await sharp(await fetchAsset(logoUrl)).resize({ height: 96, width: 520, fit: 'inside' }).png().toBuffer();
            const meta = await sharp(logo).metadata();
            layers.push({ input: logo, left: 36, top: Math.max(16, HEADER_H - 24 - meta.height) });
            logoDone = true;
        } catch (e) { console.error('[ประกาศ] โลโก้โหลดไม่ได้:', e.message); }
    }
    if (!logoDone && !bannerUrl) {
        const title = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${HEADER_H}">
            <text x="40" y="${HEADER_H - 54}" font-family="${FONT}" font-size="50" font-weight="800" fill="#ffffff" stroke="#00000055" stroke-width="2">${esc(String(collectionName).slice(0, 45))}</text>
        </svg>`);
        layers.push({ input: title, left: 0, top: 0 });
    }

    // ── การ์ดบันเดิล ──
    const gridTop = HEADER_H + 28;
    for (let i = 0; i < shown.length; i++) {
        const r = Math.floor(i / COLS), c = i % COLS;
        const card = await makeCard(shown[i]);
        layers.push({ input: card, left: PAD_X + c * (CARD_W + GAP), top: gridTop + r * (CARD_H + GAP) });
    }

    // ── แถบลิงก์เชิญด้านล่าง ──
    const urlText = String(inviteUrl || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    if (urlText) {
        const fontSize = 25;
        const textW = Math.ceil(urlText.length * fontSize * 0.57);
        const pillW = Math.min(W - 80, textW + 44 + 44 + 30);   // โลโก้ + ระยะ + ข้อความ + ขอบ
        const pillX = Math.round((W - pillW) / 2);
        const pillY = H - 30 - footerH;
        const cy = pillY + footerH / 2;
        const ix = pillX + 38, tx = pillX + 68;
        const footer = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
            <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${footerH}" rx="${footerH / 2}" fill="#ffffff" stroke="#e5484d" stroke-width="4"/>
            <circle cx="${ix}" cy="${cy}" r="19" fill="#5865F2"/>
            <path d="M ${ix - 11} ${cy + 0} q 1.5 -9 11 -9 q 9.5 0 11 9 q 1 5.5 -2.8 6.4 q -2.6.6 -4.4 -2.6 l -1 -1.8 h -5.6 l -1 1.8 q -1.8 3.2 -4.4 2.6 q -3.8 -.9 -2.8 -6.4 z" fill="#ffffff"/>
            <circle cx="${ix - 4.2}" cy="${cy - 0.5}" r="1.8" fill="#5865F2"/>
            <circle cx="${ix + 4.2}" cy="${cy - 0.5}" r="1.8" fill="#5865F2"/>
            <text x="${tx}" y="${cy + 9}" font-family="${FONT}" font-size="${fontSize}" font-weight="700" fill="#111214">${esc(urlText)}</text>
        </svg>`);
        layers.push({ input: footer, left: 0, top: 0 });
    }

    const base = sharp({ create: { width: W, height: H, channels: 4, background: { r: 15, g: 16, b: 19, alpha: 1 } } });
    const buffer = await base.composite(layers).png({ compressionLevel: 9 }).toBuffer();
    return { buffer, name: 'collection_preview.png' };
}

module.exports = { renderCollectionImage };
