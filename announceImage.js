// ════════════════════════════════════════════════════════════
//  announceImage.js — สร้างภาพรวมประกาศคอลแลกชั่น (PNG)
//    แบนเนอร์หัว (hero_banner_url + โลโก้คอลแลกชั่นจาก discord_shop.json)
//    + การ์ดบันเดิลเรียงตาราง (fg_static/bg_static ของแต่ละบันเดิล)
//    + แถบลิงก์เชิญ Discord ด้านล่าง
// ════════════════════════════════════════════════════════════
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

// ฟอนต์ URL เป็นภาพ (atlas) — วาดข้อความได้แม้เครื่องที่รันบอทไม่มีฟอนต์ติดตั้ง
let atlasCache = null;
function loadAtlas() {
    if (atlasCache) return atlasCache;
    try {
        const meta = JSON.parse(fs.readFileSync(path.join(__dirname, 'announceUrlFont.json'), 'utf8'));
        const png  = fs.readFileSync(path.join(__dirname, 'announceUrlFont.png'));
        atlasCache = { meta, png };
    } catch (e) {
        console.error('[ประกาศ] โหลดฟอนต์ URL ไม่ได้:', e.message);
        atlasCache = { meta: null, png: null };
    }
    return atlasCache;
}
const glyphBufCache = new Map();
async function glyphBuf(ch) {
    if (glyphBufCache.has(ch)) return glyphBufCache.get(ch);
    const { meta, png } = loadAtlas();
    const g = meta?.glyphs?.[ch];
    if (!g) return null;
    const buf = await sharp(png).extract({ left: g.x, top: 0, width: g.w, height: g.h }).png().toBuffer();
    glyphBufCache.set(ch, buf);
    return buf;
}

const W = 1200;
const HEADER_H = 230;
const PAD_X = 32;
const GAP = 16;
const COLS = 3;
const CARD_W = Math.floor((W - PAD_X * 2 - GAP * (COLS - 1)) / COLS);   // 3 การ์ดต่อแถว
const CARD_H = Math.round(CARD_W / 2);                                  // สัดส่วน 2:1 เหมือน fg_static
const FONT = "'Leelawadee UI','Tahoma','Segoe UI','Noto Sans Thai','DejaVu Sans','Arial',sans-serif";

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
async function makeCard(shot, cw = CARD_W, ch = CARD_H) {
    let base;
    if (shot.bg) {
        try { base = await sharp(await fetchAsset(shot.bg)).resize(cw, ch, { fit: 'cover' }).png().toBuffer(); } catch (_) { base = null; }
    }
    if (!base) {
        base = await sharp({ create: { width: cw, height: ch, channels: 4, background: { r: 26, g: 28, b: 34, alpha: 1 } } }).png().toBuffer();
    }
    const layers = [];
    if (shot.fg) {
        try {
            const fg = await sharp(await fetchAsset(shot.fg)).resize(cw, ch, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
            layers.push({ input: fg, left: 0, top: 0 });
        } catch (e) { console.error('[ประกาศ] รูปบันเดิลโหลดไม่ได้:', e.message); }
    }
    const merged = await sharp(base).composite(layers).png().toBuffer();
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><rect width="${cw}" height="${ch}" rx="18" fill="#fff"/></svg>`);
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
async function renderCollectionImage({ collectionName = '', bannerUrl = null, logoUrl = null, cards = [], inviteUrl = '', maxCards = 60 } = {}) {
    const shown = (cards || []).slice(0, maxCards);
    // ปรับจำนวนคอลัมน์ตามจำนวนการ์ด: 1 ใบ = ใบใหญ่กลางภาพ, 2 ใบ = 2 คอลัมน์, 3+ ใบ = 3 คอลัมน์
    const cols = shown.length <= 1 ? 1 : shown.length === 2 ? 2 : COLS;
    const cardW = Math.floor((W - PAD_X * 2 - GAP * (cols - 1)) / cols);
    const cardH = Math.round(cardW / 2);
    const rows = Math.max(1, Math.ceil(shown.length / cols));
    const rowsArr = [];
    for (let i = 0; i < shown.length; i += cols) rowsArr.push(shown.slice(i, i + cols));
    const gridH = shown.length ? rows * cardH + (rows - 1) * GAP : 0;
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
    for (let r = 0; r < rowsArr.length; r++) {
        const rowItems = rowsArr[r];
        const rowW = rowItems.length * cardW + (rowItems.length - 1) * GAP;
        const startX = Math.floor((W - rowW) / 2);
        for (let c = 0; c < rowItems.length; c++) {
            const card = await makeCard(rowItems[c], cardW, cardH);
            layers.push({ input: card, left: startX + c * (cardW + GAP), top: gridTop + r * (cardH + GAP) });
        }
    }

    // ── แถบลิงก์เชิญด้านล่าง ──
    const urlText = String(inviteUrl || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    if (urlText) {
        const { meta } = loadAtlas();
        const pillY = H - 30 - footerH;
        const cy = pillY + footerH / 2;
        let fontSize = 25;
        let scale = meta ? fontSize / meta.fontSize : 0;
        const advOf = (ch) => {
            if (ch === ' ') return meta.fontSize * 0.28;
            const g = meta.glyphs[ch];
            return g ? g.w + 3 : meta.fontSize * 0.3;
        };
        let naturalW = 0;
        if (meta) for (const ch of urlText) naturalW += advOf(ch);
        const maxTextW = W - 80 - 68 - 30;   // โลโก้ + ระยะ + ขอบ
        let textW = naturalW * scale;
        if (meta && textW > maxTextW) { scale *= maxTextW / textW; fontSize *= maxTextW / textW; textW = maxTextW; }
        const pillW = meta ? Math.min(W - 80, Math.ceil(textW) + 68 + 30) : Math.min(W - 80, Math.ceil(urlText.length * fontSize * 0.57) + 44 + 44 + 30);
        const pillX = Math.round((W - pillW) / 2);
        const ix = pillX + 38, tx = pillX + 68;
        const footer = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
            <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${footerH}" rx="${footerH / 2}" fill="#ffffff" stroke="#e5484d" stroke-width="4"/>
            <circle cx="${ix}" cy="${cy}" r="19" fill="#5865F2"/>
            <path d="M ${ix - 11} ${cy + 0} q 1.5 -9 11 -9 q 9.5 0 11 9 q 1 5.5 -2.8 6.4 q -2.6.6 -4.4 -2.6 l -1 -1.8 h -5.6 l -1 1.8 q -1.8 3.2 -4.4 2.6 q -3.8 -.9 -2.8 -6.4 z" fill="#ffffff"/>
            <circle cx="${ix - 4.2}" cy="${cy - 0.5}" r="1.8" fill="#5865F2"/>
            <circle cx="${ix + 4.2}" cy="${cy - 0.5}" r="1.8" fill="#5865F2"/>
            ${meta ? '' : `<text x="${tx}" y="${cy + 9}" font-family="${FONT}" font-size="${fontSize}" font-weight="700" fill="#111214">${esc(urlText)}</text>`}
        </svg>`);
        layers.push({ input: footer, left: 0, top: 0 });

        if (meta) {
            const stripW = Math.max(1, Math.ceil(textW) + 6);
            const baseline = footerH / 2 + fontSize * 0.36;
            const glyphs = [];
            let cx = 0;
            for (const ch of urlText) {
                const adv = advOf(ch);
                if (ch !== ' ' && meta.glyphs[ch]) {
                    const g = meta.glyphs[ch];
                    const buf = await glyphBuf(ch);
                    if (buf) {
                        const w = Math.max(1, Math.round(g.w * scale));
                        const h = Math.max(1, Math.round(g.h * scale));
                        const resized = await sharp(buf).resize(w, h).png().toBuffer();
                        glyphs.push({ input: resized, left: Math.round(cx * scale), top: Math.round(baseline - (meta.base - g.top) * scale) });
                    }
                }
                cx += adv;
            }
            if (glyphs.length) {
                const strip = await sharp({ create: { width: stripW, height: footerH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
                    .composite(glyphs).png().toBuffer();
                layers.push({ input: strip, left: tx, top: pillY });
            }
        }
    }

    const base = sharp({ create: { width: W, height: H, channels: 4, background: { r: 15, g: 16, b: 19, alpha: 1 } } });
    const buffer = await base.composite(layers).png({ compressionLevel: 9 }).toBuffer();
    return { buffer, name: 'collection_preview.png' };
}

module.exports = { renderCollectionImage };
