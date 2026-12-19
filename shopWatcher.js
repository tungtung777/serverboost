// ════════════════════════════════════════════════════════════
//  shopWatcher.js — ดึงข้อมูลร้าน Discord Shop (ไม่ยิงเองเป็นรอบ)
//  แอดมินสั่งเช็คผ่านคำสั่ง /checkshop เท่านั้น
//
//  .env:
//    DISCORD_USER_TOKEN      (จำเป็น) token สำหรับเรียก API ร้านค้า
//    SHOP_FILE               (ไม่บังคับ) ชื่อไฟล์ฐานข้อมูลร้าน ค่าเริ่มต้น discord_shop.json
//    SHOP_APPLICATION_ID     (ไม่บังคับ) ค่าเริ่มต้น 1096190356233670716
// ════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');

const KIND = { 0: 'กรอบรูป', 1: 'เอฟเฟกต์โปรไฟล์', 2: 'ป้ายชื่อ', 1000: 'Bundles' };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function thb(prices, tier) {
    const e = prices?.[tier]?.country_prices?.prices?.find(p => String(p.currency).toLowerCase() === 'thb');
    return e ? e.amount / Math.pow(10, e.exponent ?? 2) : null;
}

function toItem(prod, col) {
    const sku0 = prod.skus?.[0] || {};
    const meta = sku0.tenant_metadata?.collectibles || {};
    const type = meta.type;
    const item = {
        sku: String(sku0.id || prod.id),
        productId: String(prod.id),
        name: prod.name,
        kind: KIND[type] ?? 'สินค้า',
        collection: col.name,
        price: thb(sku0.prices, '0'),
        priceNitro: thb(sku0.prices, '4'),
        bundle: type === 1000 ? Math.max(1, (sku0.bundled_skus || []).length) : 1,
    };
    if ((prod.skus || []).length > 1) item.variants = prod.skus.map(s => s.name);
    item.createdAt = prod.created_at || '';

    if (type === 1000) {
        item.contents = (sku0.bundled_skus || []).map(b => {
            const m = b.tenant_metadata?.collectibles || {};
            let image = null;
            if (m.type === 0 && m.item?.asset) image = `https://cdn.discordapp.com/avatar-decoration-presets/${m.item.asset}.png`;
            else if (m.type === 1) image = m.item?.thumbnailPreviewSrc || null;
            return { name: b.name, kind: KIND[m.type] ?? 'สินค้า', image };
        });
    }

    const pa = sku0.preview_asset_paths || {};
    if (type === 1000) {
        item.image = pa.fg_static || null;
        item.video = pa.fg_video || null;
    }
    else if (type === 1) {
        item.image = meta.item?.thumbnailPreviewSrc || meta.item?.reducedMotionSrc || null;
        const eff = Array.isArray(meta.item?.effects) ? meta.item.effects[0] : null;
        item.video = eff?.src || null;
    }
    else if (type === 0 && meta.item?.asset) {
        item.asset = meta.item.asset;
        item.fallbackImage = `https://cdn.discordapp.com/avatar-decoration-presets/${meta.item.asset}.png`;
    }
    else if (type === 2 && sku0.id) {
        // ป้ายชื่อ: Discord ไม่ส่ง URL รูปในข้อมูลร้าน แต่มีรูปนิ่งที่ predictable ตาม sku
        item.image = `https://cdn.discordapp.com/media/v1/collectibles-shop/${sku0.id}/static`;
    }
    return item;
}

function flatten(collections) {
    const map = new Map();
    for (const col of collections || []) {
        for (const prod of col.products || []) {
            map.set(String(prod.id), { prod, col });
        }
    }
    return map;
}

function diffProducts(oldCollections, newCollections) {
    const oldMap = flatten(oldCollections);
    const newMap = flatten(newCollections);
    const added = [];
    const removed = [];
    for (const [id, { prod, col }] of newMap) if (!oldMap.has(id)) added.push(toItem(prod, col));
    for (const [id, { prod, col }] of oldMap) if (!newMap.has(id)) removed.push({ id, name: prod.name, collection: col.name });
    return { added, removed };
}

function setupShopWatcher(opts = {}) {
    const {
        file = path.join(__dirname, process.env.SHOP_FILE || 'discord_shop.json'),
        applicationId = process.env.SHOP_APPLICATION_ID || '1096190356233670716',
        token = (process.env.DISCORD_USER_TOKEN || '').trim(),
        onNewProducts = async () => {},
        notify = async () => {},
        log = console,
    } = opts;

    let running = false;

    function getFetchOptions() {
        return {
            method: 'GET',
            headers: {
                'Authorization': token,
                'Content-Type': 'application/json',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            },
        };
    }

    // 1. ดึงข้อมูลร้านค้าหลักทั้งหมด (กรอบโปรไฟล์, เอฟเฟกต์, ป้ายชื่อ, บันเดิล)
    async function fetchMainCategories() {
        const url = `https://discord.com/api/v9/collectibles-categories?country_code=TH&include_bundles=true&include_pricing=true&locale=th`;
        const r = await fetch(url, getFetchOptions());
        if (!r.ok) {
            console.warn(`⚠️ ดึงร้านค้าหลักไม่สำเร็จ (HTTP ${r.status})`);
            return [];
        }
        return await r.json();
    }

    // 2. ดึงคอลเลกชันทั้งหมดในร้าน
    async function fetchAppCollections() {
        const collectionMap = new Map();
        let offset = 0;
        const limit = 5;

        while (true) {
            const url = `https://discord.com/api/v9/storefront/collections/applications?country_code=TH&application_id=${applicationId}&use_shop_ordering=true&offset=${offset}&limit=${limit}&include_pricing=true&locale=th&with_bundled_skus=true&include_google_sku_ids=true&include_unpublished_products=false&include_unpublished_collections=false&ignore_cache=false`;

            const r = await fetch(url, getFetchOptions());
            if (!r.ok) {
                if (r.status === 400) break;
                throw new Error(`HTTP Status: ${r.status} ที่ offset ${offset}`);
            }

            const j = await r.json();
            if (!j.collections || j.collections.length === 0) break;

            for (const col of j.collections) collectionMap.set(col.id, col);
            offset += j.collections.length;
            await sleep(1000);
        }
        return Array.from(collectionMap.values());
    }

    /** ดึงข้อมูลร้านทั้งหมดแล้วบันทึกไฟล์ — เรียกจากคำสั่ง /checkshop เท่านั้น */
    async function check() {
        if (running) return { ok: false, busy: true, message: '⏳ กำลังเช็คข้อมูลร้านอยู่ กรุณารอสักครู่' };
        running = true;
        try {
            if (!token) return { ok: false, message: '❌ ยังไม่ได้ตั้ง `DISCORD_USER_TOKEN` ใน .env' };

            log.log(`[ร้านค้า] เริ่มกวาดข้อมูล Discord Shop (${new Date().toLocaleString()})`);
            const mainCategories = await fetchMainCategories();
            const appCollections = await fetchAppCollections();
            if (!appCollections.length) {
                return { ok: false, message: '❌ ดึงคอลเลกชันจากร้านไม่สำเร็จ (ได้ข้อมูลว่าง) — ไม่ทับไฟล์เดิม' };
            }

            const fullDatabase = {
                updated_at: new Date().toISOString(),
                summary: {
                    main_categories_count: mainCategories.length,
                    app_collections_count: appCollections.length,
                },
                main_shop_categories: mainCategories,
                application_collections: appCollections,
            };

            const isFirstRun = !fs.existsSync(file);
            let oldData = null;
            if (!isFirstRun) {
                try { oldData = JSON.parse(fs.readFileSync(file, 'utf8')); }
                catch (e) { log.warn?.('⚠️ อ่านไฟล์เก่าไม่ได้ จะสร้างไฟล์ใหม่ทับ'); }
            }
            const oldCols = oldData ? (oldData.application_collections || oldData.collections || []) : [];

            let added = [], removed = [];
            if (oldData) {
                try { ({ added, removed } = diffProducts(oldCols, appCollections)); } catch (e) { log.warn?.('⚠️ เทียบสินค้าใหม่ไม่สำเร็จ:', e.message); }
            }

            const oldCompare = oldData ? JSON.stringify({ m: oldData.main_shop_categories, a: oldData.application_collections || oldData.collections }) : '';
            const currentCompare = JSON.stringify({ m: mainCategories, a: appCollections });
            const changed = isFirstRun || oldCompare !== currentCompare;

            if (changed) {
                const tempPath = `${file}.tmp`;
                fs.writeFileSync(tempPath, JSON.stringify(fullDatabase, null, 2), 'utf8');
                fs.renameSync(tempPath, file);
            }

            if (removed.length) log.log(`[ร้านค้า] สินค้าถูกถอด ${removed.length} ชิ้น`);
            if (added.length) {
                log.log(`[ร้านค้า] พบสินค้าใหม่ ${added.length} ชิ้น → ส่งแผงเลือกประกาศ`);
                try { await onNewProducts(added); }
                catch (e) { log.error?.('[ร้านค้า] ส่งแผงเลือกไม่สำเร็จ:', e.message); }
            }

            if (isFirstRun) {
                log.log(`[ร้านค้า] กวาดฐานข้อมูลเริ่มต้นสำเร็จ (หมวดหลัก: ${mainCategories.length} | คอลเลกชัน: ${appCollections.length})`);
                return {
                    ok: true, firstRun: true, changed: true, added, removed,
                    message: `✅ กวาดฐานข้อมูลเริ่มต้นสำเร็จ (หมวดหลัก: ${mainCategories.length} | คอลเลกชัน: ${appCollections.length})`,
                };
            }
            if (!changed) {
                log.log(`[ร้านค้า] ข้อมูลเหมือนเดิม (หมวดหลัก: ${mainCategories.length} | คอลเลกชัน: ${appCollections.length})`);
                return {
                    ok: true, firstRun: false, changed: false, added, removed,
                    message: `💤 ข้อมูลเหมือนเดิม (หมวดหลัก: ${mainCategories.length} | คอลเลกชัน: ${appCollections.length})`,
                };
            }

            log.log(`[ร้านค้า] อัปเดตข้อมูลร้านแล้ว (เพิ่ม ${added.length} / ถอด ${removed.length})`);
            try { await notify(`🚨 อัปเดตฐานข้อมูล Discord Shop! หมวดหลัก: ${mainCategories.length} | คอลเลกชัน: ${appCollections.length}`); } catch {}
            return {
                ok: true, firstRun: false, changed: true, added, removed,
                message: `🎉 อัปเดตข้อมูลร้านแล้ว (หมวดหลัก: ${mainCategories.length} | คอลเลกชัน: ${appCollections.length})` +
                    (added.length ? `\n📦 พบสินค้าใหม่ ${added.length} ชิ้น → ส่งแผงเลือกประกาศแล้ว` : '') +
                    (removed.length ? `\n🗑️ สินค้าถูกถอด ${removed.length} ชิ้น` : ''),
            };
        } catch (err) {
            log.error?.('[ร้านค้า] ดึงข้อมูลไม่สำเร็จ:', err.message);
            return { ok: false, message: `❌ ดึงข้อมูลร้านไม่สำเร็จ: ${err.message}` };
        } finally {
            running = false;
        }
    }

    return { check, isRunning: () => running };
}

module.exports = { setupShopWatcher, toItem, diffProducts, thb };
