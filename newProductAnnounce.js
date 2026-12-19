// ════════════════════════════════════════════════════════════
//  newProductAnnounce.js — แผงเลือกสินค้าใหม่ที่จะประกาศ (ปุ่ม + เมนูเลือก)
//
//  การทำงาน:
//    1) ระบบเช็คร้านเจอสินค้าใหม่  →  เรียก announcer.offer(items)
//    2) บอทส่ง "แผงเลือก" เข้าห้องแอดมิน (เมนูติ๊กสินค้า + ปุ่ม)
//    3) แอดมินติ๊กสินค้า แล้วกด "ประกาศที่เลือก" / "ประกาศทั้งหมด" / "ข้าม"
//    4) บอทโพสต์ประกาศสินค้าละ 1 ข้อความ เข้าห้องประกาศ
//
//  items = [{ sku, name, kind, collection, price, priceNitro, image... }]  (หน้าตาเดียวกับ frames.json)
// ════════════════════════════════════════════════════════════
const fs = require('fs');
const { renderCollectionImage } = require('./announceImage');
const {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, EmbedBuilder,
    ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize,
    MediaGalleryBuilder, MediaGalleryItemBuilder, AttachmentBuilder, MessageFlags,
    ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');

const PREFIX = 'npa';   // new product announce

function setupNewProductAnnounce(client, opts = {}) {
    const {
        panelChannelId,                 // ห้องแอดมินที่จะส่งแผงเลือก
        announceChannelId,              // ห้องที่จะโพสต์ประกาศจริง
        pingRoleIds = [],               // ยศที่แท็กท้ายหัวประกาศ (ว่าง = ไม่แท็ก)
        orderChannelId = '',            // ปุ่ม "สั่งซื้อกับแอดมิน" → ห้องเปิดตั๋ว
        autoChannelIds = [],            // ปุ่ม "สั่งซื้อออโต้" → ห้อง (ใส่ได้ 1-2 ห้อง [{label, id, emoji}])
        guildId = '',                   // string หรือ function คืนค่า string (เช่น () => client.guilds.cache.first()?.id)
        getPrices = () => null,         // (item) => { mailNo, mailNitro, gift, mailMissing, giftMissing }
        getImage = async () => null,    // (item) => { url } | { name, buffer } | null
        isAdmin = () => false,          // (member) => boolean
        file = './pending_products.json',
        shopFile = process.env.SHOP_FILE || './discord_shop.json',   // ไฟล์สินค้าที่ใช้ดึงชื่อของในบันเดิลทุกชิ้น
        onChange = () => {},            // เรียกหลังบันทึกไฟล์ (ใช้ต่อกับระบบสำรองข้อมูล)
        color = 0xFFB6C1,
        inviteUrl = process.env.NEW_PRODUCT_INVITE_URL || 'https://discord.gg/7d7sN2DVTC',   // ลิงก์เชิญท้ายภาพรวมประกาศคอลแลกชั่น
    } = opts;

    // ── state: batches[batchId] = { items: {sku: item}, selected: [sku], ping: bool, channelId, messageId } ──
    //          done = sku ที่เคยเสนอแล้ว (ประกาศ/ข้าม) กันเสนอซ้ำ
    let state = { batches: {}, done: [], colDrafts: {} };
    try { if (fs.existsSync(file)) state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { console.error('[ประกาศสินค้า] อ่านไฟล์ไม่ได้:', e.message); }
    const save = () => { try { fs.writeFileSync(file, JSON.stringify(state, null, 2)); onChange(); } catch (e) { console.error('[ประกาศสินค้า] บันทึกไม่ได้:', e.message); } };

    const gid     = () => (typeof guildId === 'function' ? guildId() : guildId) || '';
    const keyOf   = (it) => String(it.sku ?? it.id ?? it.name);
    const baht    = (n) => `${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} บาท`;
    const pendingKeys = () => new Set(Object.values(state.batches).flatMap(b => Object.keys(b.items)));

    // ───────────── ราคา (เรทอัตโนมัติ + ค่าที่แอดมินแก้เฉพาะประกาศนี้) ─────────────
    // รายการที่ไม่มีราคา/จำนวนชิ้น (เช่น ข้อมูลเก่าที่บันทึกไว้) → เติมจาก discord_shop.json ก่อนคิดเรท
    const priceItemOf = (item) => {
        if (!item || (item.price != null && item.priceNitro != null && item.bundle)) return item;
        const list = loadShopProducts();
        const ids = [item.sku, item.id, item.productId].filter(Boolean).map(String);
        const prod = list.find(p => ids.length && (ids.includes(String(p.id)) || (p.skus || []).some(s => ids.includes(String(s.id)))))
            || list.find(p => p.name === item.name);
        if (!prod) return item;
        const sku = (prod.skus || [])[0] || {};
        const thbOf = (tier) => {
            const arr = sku.prices?.[tier]?.country_prices?.prices || [];
            const e = arr.find(p => String(p.currency).toLowerCase() === 'thb');
            return e ? e.amount / 10 ** (e.exponent ?? 2) : null;
        };
        const bCount = Math.max(1, (sku.bundled_skus || []).length);
        const isBundle = sku.type === 4 || String(sku.tenant_metadata?.collectibles?.type) === '1000';
        return {
            ...item,
            sku: item.sku || String(sku.id || prod.id),
            price: item.price ?? thbOf('0'),
            priceNitro: item.priceNitro ?? thbOf('4'),
            bundle: isBundle ? (Number(item.bundle) >= 2 ? Number(item.bundle) : bCount) : (item.bundle || 1),
        };
    };
    const eff = (item) => {
        const base = getPrices(priceItemOf(item)) || {};
        const ov = item.override || {};
        return {
            mailNo:    ov.mailNo    ?? base.mailNo    ?? 0,
            mailNitro: ov.mailNitro ?? base.mailNitro ?? 0,
            gift:      ov.gift      ?? base.gift      ?? 0,
        };
    };
    const rate = (n) => (Number(n) > 0 ? baht(n) : 'รอเรท');
    const headWord = (kind) => ({ 'ป้ายชื่อ': 'ป้ายชื่อใหม่', 'เอฟเฟกต์โปรไฟล์': 'เอฟเฟกต์ใหม่' }[kind] || 'กรอบใหม่');
    const hasOverride = (it) => !!it.override && Object.keys(it.override).length > 0;
    const contentsOf = (it) => {
        const all = it.contents || [];
        const sel = Array.isArray(it.contentSel) ? it.contentSel : all.map((_, i) => i);
        return all.filter((_, i) => sel.includes(i));
    };

    // ชื่อของทุกชิ้นในบันเดิลจาก discord_shop.json (bundled_skus) — หาจาก sku / product id / ชื่อ · ไม่เจอ = null
    let shopCache = { mtime: 0, list: [], cols: [] };
    const loadShopProducts = () => {
        try {
            const path = require('path').resolve(shopFile);
            const mtime = fs.statSync(path).mtimeMs;
            if (mtime !== shopCache.mtime) {
                const raw = JSON.parse(fs.readFileSync(path, 'utf8'));
                const cols = raw.collections || raw.application_collections || [];
                shopCache = { mtime, cols, list: cols.flatMap(c => c.products || []) };
            }
        } catch (e) { if (e.code !== 'ENOENT') console.error('[ประกาศสินค้า] อ่านไฟล์ร้านไม่ได้:', e.message); }
        return shopCache.list;
    };
    const bundleNamesOf = (it) => {
        const list = loadShopProducts();
        const ids = [it.sku, it.id, it.productId].filter(Boolean).map(String);
        const prod = list.find(p => ids.includes(String(p.id)) || (p.skus || []).some(s => ids.includes(String(s.id))))
            || list.find(p => (p.skus || []).some(s => (s.bundled_skus || []).length) && p.name === it.name);
        const names = [];
        for (const s of prod?.skus || []) for (const b of s.bundled_skus || []) if (b?.name && !names.includes(b.name)) names.push(b.name);
        return names.length ? names : null;
    };

    // ───────────── ภาพรวมประกาศคอลแลกชั่น (ดึงรูปจาก discord_shop.json) ─────────────
    const collectionVisual = (name) => {
        loadShopProducts();
        const cols = shopCache.cols || [];
        const norm = (s) => String(s || '').toLowerCase().trim();
        const col = cols.find(c => c.name === name)
            || cols.find(c => norm(c.name) === norm(name))
            || (norm(name) ? cols.find(c => norm(c.name).includes(norm(name))) : null)
            || null;
        const m = col?.tenant_metadata?.collectibles || {};
        return {
            colName: col?.name || name,
            banner: m.hero_banner_url || m.wide_banner_url || m.catalog_banner_url || m.mobile_banner_url || m.mobile_hero_url || null,
            logo: m.hero_logo_url || m.logo_url || null,
        };
    };
    const bundleVisuals = (items) => {
        loadShopProducts();
        const cols = shopCache.cols || [];
        return items.map(it => {
            const ids = [it.sku, it.productId, it.id].filter(Boolean).map(String);
            const normName = (s) => String(s || '').toLowerCase().trim();
            let fg = null, bg = null;
            outer: for (const c of cols) for (const p of c.products || []) {
                const skus = p.skus || [];
                const byId = ids.includes(String(p.id)) || skus.some(s => ids.includes(String(s.id)));
                const byName = !byId && it.name && normName(p.name) === normName(it.name);
                if (!byId && !byName) continue;
                // หา fg/bg จาก sku ใดก็ได้ของสินค้านี้ (ไม่เอาแค่ sku แรก)
                for (const s of skus) {
                    const pa = s.preview_asset_paths || {};
                    if (!fg && pa.fg_static) fg = pa.fg_static;
                    if (!bg && pa.bg_static) bg = pa.bg_static;
                    if (fg && bg) break;
                }
                if (fg || bg) break outer;
            }
            return { fg, bg, name: it.name };
        });
    };
    const draftImage = async (draft, items) => {
        try {
            const vis = collectionVisual(draft.collection);
            const cards = bundleVisuals(items);
            // ไม่มีรูปการ์ดเลย (เช่นสินค้าเดี่ยวที่ไม่ใช่บันเดิล) → คืน null ให้ไปใช้รูปสินค้าเดิมแทน
            if (!cards.some(c => c.fg || c.bg)) return null;
            return await renderCollectionImage({
                collectionName: vis.colName, bannerUrl: vis.banner, logoUrl: vis.logo,
                cards, inviteUrl,
            });
        } catch (e) { console.error('[ประกาศคอลแลกชั่น] สร้างภาพรวมไม่ได้:', e.message); return null; }
    };

    // ───────────── แผงเลือก (ข้อความในห้องแอดมิน) ─────────────
    function panelPayload(batchId) {
        const b = state.batches[batchId];
        const items = Object.values(b.items);
        const sel = new Set(b.selected);

        const lines = items.slice(0, 25).map(it => {
            const p = eff(it);
            const price = `เมล ${rate(p.mailNo)} / มี Nitro ${rate(p.mailNitro)} · กิฟต์ ${rate(p.gift)}`;
            return `${sel.has(keyOf(it)) ? '☑️' : '⬜'} **${it.name}**${hasOverride(it) ? ' ✏️' : ''} — ${price}`;
        });
        if (items.length > 25) lines.push(`…และอีก ${items.length - 25} รายการ (กด "ประกาศทั้งหมด" จะรวมด้วย)`);

        const embed = new EmbedBuilder()
            .setColor(color)
            .setTitle(`🆕 พบสินค้าใหม่ ${items.length} รายการ`)
            .setDescription(lines.join('\n') || '—')
            .setFooter({ text: `เลือกแล้ว ${sel.size} รายการ · แท็กยศ: ${b.ping ? 'เปิด' : 'ปิด'}` });

        const menu = new StringSelectMenuBuilder()
            .setCustomId(`${PREFIX}_sel:${batchId}`)
            .setPlaceholder('เลือกสินค้าที่จะประกาศ (เลือกได้หลายอัน)')
            .setMinValues(0)
            .setMaxValues(Math.min(items.length, 25))
            .addOptions(items.slice(0, 25).map(it => ({
                label: String(it.name).slice(0, 100),
                description: [it.kind, it.collection].filter(Boolean).join(' · ').slice(0, 100) || undefined,
                value: keyOf(it).slice(0, 100),
                default: sel.has(keyOf(it)),
            })));

        const rows = [new ActionRowBuilder().addComponents(menu)];

        // เลือกบันเดิลแล้ว 1 อัน → ให้เลือกของในบันเดิลที่จะโชว์ในประกาศ
        const only = sel.size === 1 ? b.items[[...sel][0]] : null;
        if (only?.contents?.length > 1) {
            const cur = new Set(Array.isArray(only.contentSel) ? only.contentSel : only.contents.map((_, i) => i));
            rows.push(new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(`${PREFIX}_cont:${batchId}`)
                    .setPlaceholder('เลือกของในบันเดิลที่จะโชว์ในประกาศ')
                    .setMinValues(1).setMaxValues(only.contents.length)
                    .addOptions(only.contents.map((c, i) => ({ label: `${c.kind} · ${c.name}`.slice(0, 100), value: String(i), default: cur.has(i) })))
            ));
        }

        rows.push(new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`${PREFIX}_send:${batchId}`).setLabel(`ประกาศ (${sel.size})`).setEmoji('📢').setStyle(ButtonStyle.Success).setDisabled(sel.size === 0),
            new ButtonBuilder().setCustomId(`${PREFIX}_all:${batchId}`).setLabel('ประกาศทั้งหมด').setEmoji('📦').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`${PREFIX}_edit:${batchId}`).setLabel('แก้ไขข้อความ/เรท').setEmoji('✏️').setStyle(ButtonStyle.Secondary).setDisabled(sel.size === 0),
            new ButtonBuilder().setCustomId(`${PREFIX}_ping:${batchId}`).setLabel(b.ping ? 'แท็กยศ: เปิด' : 'แท็กยศ: ปิด').setEmoji('🔔').setStyle(ButtonStyle.Secondary).setDisabled(!pingRoleIds.length),
            new ButtonBuilder().setCustomId(`${PREFIX}_skip:${batchId}`).setLabel('ข้าม').setEmoji('✖️').setStyle(ButtonStyle.Danger),
        ));
        return { content: '', embeds: [embed], components: rows, allowedMentions: { parse: [] } };
    }

    // ───────────── ข้อความประกาศ (Components V2 สินค้าละ 1 ข้อความ) ─────────────
    async function announcementPayload(item, ping) {
        const sep  = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
        const text = (c) => new TextDisplayBuilder().setContent(c);
        const link = (label, url, emoji) => { const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url); if (emoji) b.setEmoji(emoji); return b; };

        const p  = eff(item);
        const ov = item.override || {};
        const shopUrl = item.sku ? `https://discord.com/shop#itemSkuId=${item.sku}` : 'https://discord.com/shop';

        const container = new ContainerBuilder().setAccentColor(color);
        container.addTextDisplayComponents(text(ov.title ? `## ${ov.title}` : `## — ${headWord(item.kind)} ${item.collection || item.name} <a:1476159050243637259:1564569682218848326> `));
        if (ping && pingRoleIds.length) container.addTextDisplayComponents(text(`<:Discord:1575733146714898462>  แจ้งเตือน ✨ ${pingRoleIds.map(r => `<@&${r}>`).join(' ')}`));
        container.addSeparatorComponents(sep());

        const priceText =
            `**เมลพาส** · <a:nqn:1575731613650784370>  ไม่มี Nitro Boost \`${rate(p.mailNo)}\` 
        **เมลพาส** · <a:nqn:1575731613650784370>  มี Nitro Boost \`${rate(p.mailNitro)}\`\n` +
            ` <a:Bnitro_Gift_melody:1576608383606198346> **ลิงก์ของขวัญ** \`${rate(p.gift)}\``;
        container.addTextDisplayComponents(text(`### » ${item.kind || 'สินค้าใหม่'}\n${priceText}\n[${item.name}](${shopUrl})`));

        // ชื่อของในบันเดิล: ดึงครบทุกชิ้นจาก discord_shop.json ก่อน · ไม่เจอในไฟล์ค่อยใช้ contents เดิม
        const allNames = bundleNamesOf(item);
        if (allNames) container.addTextDisplayComponents(text(`**สินค้าบันเดิล (${allNames.length} ชิ้น):** ${allNames.join(' · ')}`));
        else {
            const inside = contentsOf(item);
            if (inside.length) container.addTextDisplayComponents(text(`**สินค้าบันเดิล:** ${inside.map(c => `${c.kind} ${c.name}`).join(' · ')}`));
        }
        if (ov.text) container.addTextDisplayComponents(text(ov.text));

        // รูปสินค้า
        const files = [];
        let img = null;
        try { img = await getImage(item); } catch (e) { console.error('[ประกาศสินค้า] เตรียมรูปไม่ได้:', e.message); }
        if (img?.buffer) { files.push(new AttachmentBuilder(img.buffer, { name: img.name })); img = { url: `attachment://${img.name}` }; }
        if (img?.url) container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(img.url)));

        // ปุ่มลิงก์ใต้ประกาศ
        const btns = [];
        if (orderChannelId && gid()) btns.push(link('สั่งซื้อกับแอดมิน', `https://discord.com/channels/1554881838382579762/1554881839422906496`, '<a:1271420570311069759:1562679699489034331> '));
        for (const c of autoChannelIds) if (c.id && gid()) btns.push(link(c.label || 'ดูเรท', `https://discord.com/channels/1554881838382579762/1555201535774953595`, c.emoji || '<a:Bnitro_Gift_melody:1576608383606198346> '));
        btns.push(link('ดูตัวอย่าง', shopUrl, '<a:1557232356551688272:1561709072137326784> '));
        container.addSeparatorComponents(sep());
        container.addActionRowComponents(new ActionRowBuilder().addComponents(btns.slice(0, 5)));

        return {
            components: [container], files, flags: MessageFlags.IsComponentsV2,
            allowedMentions: ping && pingRoleIds.length ? { roles: pingRoleIds } : { parse: [] },
        };
    }

    // ───────────── ประกาศรวมหน้าเดียว: บันเดิลทั้งคอลแลกชั่นในการ์ดเดียว ─────────────
    //   header คอลแลกชั่น + แต่ละบันเดิล (ชื่อ + 3 ราคาจากพาเนลเรท) + รูปทุกชิ้นในแกลเลอรีเดียว (แบ่งชุดละ 10 รูป)
    async function combinedPayload(items, { ping = pingRoleIds.length > 0, collection = '' } = {}) {
        const sep  = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
        const text = (c) => new TextDisplayBuilder().setContent(c);
        const link = (label, url, emoji) => { const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url); if (emoji) b.setEmoji(emoji); return b; };

        const colName = collection || items[0]?.collection || '';
        const container = new ContainerBuilder().setAccentColor(color);
        container.addTextDisplayComponents(text(`## — บันเดิลใหม่ ${colName} <a:1476159050243637259:1564569682218848326> `));
        if (ping && pingRoleIds.length) container.addTextDisplayComponents(text(`<:Discord:1575733146714898462>  แจ้งเตือน ✨ ${pingRoleIds.map(r => `<@&${r}>`).join(' ')}`));
        container.addSeparatorComponents(sep());

        // ข้อความรายการ: แบบเต็มก่อน ถ้ารวมแล้วจะเกิน 3,800 ตัวอักษรเปลี่ยนเป็นแบบย่อ
        const buildBlocks = (compact) => items.map(item => {
            const p  = eff(item);
            const ov = item.override || {};
            const shopUrl = item.sku ? `https://discord.com/shop#itemSkuId=${item.sku}` : 'https://discord.com/shop';
            const nameLine = compact ? `### » ${item.name}` : `### » [${item.name}](${shopUrl})`;
            const priceText = compact
                ? `เมลพาส \`${rate(p.mailNo)}\` (ไม่มี Nitro) · \`${rate(p.mailNitro)}\` (มี Nitro) · ลิงก์ของขวัญ \`${rate(p.gift)}\``
                : `**เมลพาส** · <a:nqn:1575731613650784370>  ไม่มี Nitro Boost \`${rate(p.mailNo)}\` \n` +
                  `**เมลพาส** · <a:nqn:1575731613650784370>  มี Nitro Boost \`${rate(p.mailNitro)}\`\n` +
                  ` <a:Bnitro_Gift_melody:1576608383606198346> **ลิงก์ของขวัญ** \`${rate(p.gift)}\``;
            return `${nameLine}\n${priceText}${ov.text ? `\n${ov.text}` : ''}`;
        });
        let blocks = buildBlocks(false);
        if (blocks.join('\n\n').length > 3600) blocks = buildBlocks(true);
        let body = blocks.join('\n\n');
        if (body.length > 3600) body = body.slice(0, 3580) + '\n…';
        container.addTextDisplayComponents(text(body));

        // รูปทุกชิ้นในแกลเลอรีเดียว (Discord ใส่ได้สูงสุด 10 รูปต่อแกลเลอรี → เกินแบ่งแกลเลอรีถัดไป)
        const files = [];
        const urls = [];
        for (const item of items) {
            let img = null;
            try { img = await getImage(item); } catch (e) { console.error('[ประกาศสินค้า] เตรียมรูปไม่ได้:', e.message); }
            if (img?.buffer) {
                const name = img.name || `bundle_${urls.length + 1}.png`;
                if (!files.some(f => f.name === name)) files.push(new AttachmentBuilder(img.buffer, { name }));
                urls.push(`attachment://${name}`);
            } else if (img?.url) urls.push(img.url);
        }
        for (let i = 0; i < urls.length; i += 10) {
            const gallery = new MediaGalleryBuilder();
            for (const u of urls.slice(i, i + 10)) gallery.addItems(new MediaGalleryItemBuilder().setURL(u));
            container.addMediaGalleryComponents(gallery);
        }

        // ปุ่มลิงก์ท้ายการ์ด (เหมือนประกาศเดี่ยว)
        const btns = [];
        if (orderChannelId && gid()) btns.push(link('สั่งซื้อกับแอดมิน', `https://discord.com/channels/1554881838382579762/1554881839422906496`, '<a:1271420570311069759:1562679699489034331> '));
        for (const c of autoChannelIds) if (c.id && gid()) btns.push(link(c.label || 'ดูเรท', `https://discord.com/channels/1554881838382579762/1555201535774953595`, c.emoji || '<a:Bnitro_Gift_melody:1576608383606198346> '));
        btns.push(link('ดูตัวอย่าง', 'https://discord.com/shop', '<a:1557232356551688272:1561709072137326784> '));
        container.addSeparatorComponents(sep());
        container.addActionRowComponents(new ActionRowBuilder().addComponents(btns.slice(0, 5)));

        return {
            components: [container], files, flags: MessageFlags.IsComponentsV2,
            allowedMentions: ping && pingRoleIds.length ? { roles: pingRoleIds } : { parse: [] },
        };
    }

    // ───────────── ประกาศคอลแลกชั่น: ตัวอย่างจริง + แก้ไขก่อนส่ง ─────────────
    const draftItems = (d) => d.keys.filter(k => d.selected.includes(k)).map(k => d.items[k]).filter(Boolean);
    const draftLinkRow = () => {
        const link = (label, url, emoji) => { const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url); if (emoji) b.setEmoji(emoji); return b; };
        const btns = [];
        if (orderChannelId && gid()) btns.push(link('สั่งซื้อกับแอดมิน', `https://discord.com/channels/1554881838382579762/1554881839422906496`, '<a:1271420570311069759:1562679699489034331> '));
        for (const c of autoChannelIds) if (c.id && gid()) btns.push(link(c.label || 'ดูเรท', `https://discord.com/channels/1554881838382579762/1555201535774953595`, c.emoji || '<a:Bnitro_Gift_melody:1576608383606198346> '));
        btns.push(link('ดูตัวอย่าง', 'https://discord.com/shop', '<a:1557232356551688272:1561709072137326784> '));
        return btns.slice(0, 5);
    };

    async function collectionDraftPayload(draft, { admin = false } = {}) {
        const sep  = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
        const text = (c) => new TextDisplayBuilder().setContent(c);
        const items = draftItems(draft);

        const container = new ContainerBuilder().setAccentColor(color);
        container.addTextDisplayComponents(text(draft.title ? `## ${draft.title}` : `## — บันเดิลใหม่ ${draft.collection} <a:1476159050243637259:1564569682218848326> `));
        if (draft.ping && pingRoleIds.length) container.addTextDisplayComponents(text(`<:Discord:1575733146714898462>  แจ้งเตือน ✨ ${pingRoleIds.map(r => `<@&${r}>`).join(' ')}`));
        container.addSeparatorComponents(sep());

        // ข้อความรายการ: แบบเต็มก่อน ถ้ารวมแล้วจะเกินเปลี่ยนเป็นแบบย่อ (เหมือนประกาศรวมเดิม)
        const buildBlocks = (compact) => items.map(item => {
            const p  = eff(item);
            const ov = item.override || {};
            const shopUrl = item.sku ? `https://discord.com/shop#itemSkuId=${item.sku}` : 'https://discord.com/shop';
            const nameLine = compact ? `### » ${item.name}` : `### » [${item.name}](${shopUrl})`;
            const priceText = compact
                ? `เมลพาส \`${rate(p.mailNo)}\` (ไม่มี Nitro) · \`${rate(p.mailNitro)}\` (มี Nitro) · ลิงก์ของขวัญ \`${rate(p.gift)}\``
                : `**เมลพาส** · <a:nqn:1575731613650784370>  ไม่มี Nitro Boost \`${rate(p.mailNo)}\` \n` +
                  `**เมลพาส** · <a:nqn:1575731613650784370>  มี Nitro Boost \`${rate(p.mailNitro)}\`\n` +
                  ` <a:Bnitro_Gift_melody:1576608383606198346> **ลิงก์ของขวัญ** \`${rate(p.gift)}\``;
            return `${nameLine}\n${priceText}${ov.text ? `\n${ov.text}` : ''}`;
        });
        let blocks = buildBlocks(false);
        if (blocks.join('\n\n').length > 3400) blocks = buildBlocks(true);
        let body = blocks.length ? blocks.join('\n\n') : '— ยังไม่ได้เลือกบันเดิลที่จะประกาศ —';
        if (body.length > 3500) body = body.slice(0, 3480) + '\n…';
        if (draft.text) body += `\n\n${draft.text}`;
        container.addTextDisplayComponents(text(body));

        // ภาพรวมภาพเดียว (แบนเนอร์ + การ์ดบันเดิล + ลิงก์เชิญ) · ไม่ได้ → รูปสินค้าเดิมทีละใบ
        const files = [];
        let added = false;
        if (items.length) {
            const img = await draftImage(draft, items);
            if (img?.buffer) {
                files.push(new AttachmentBuilder(img.buffer, { name: img.name }));
                container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${img.name}`)));
                added = true;
            }
        }
        if (!added && items.length) {
            const urls = [];
            for (const item of items) {
                let img = null;
                try { img = await getImage(item); } catch (e) { console.error('[ประกาศสินค้า] เตรียมรูปไม่ได้:', e.message); }
                if (img?.buffer) {
                    const name = img.name || `bundle_${urls.length + 1}.png`;
                    if (!files.some(f => f.name === name)) files.push(new AttachmentBuilder(img.buffer, { name }));
                    urls.push(`attachment://${name}`);
                } else if (img?.url) urls.push(img.url);
            }
            for (let i = 0; i < urls.length; i += 10) {
                const gallery = new MediaGalleryBuilder();
                for (const u of urls.slice(i, i + 10)) gallery.addItems(new MediaGalleryItemBuilder().setURL(u));
                container.addMediaGalleryComponents(gallery);
            }
        }

        container.addSeparatorComponents(sep());
        const linkBtns = draftLinkRow();
        if (linkBtns.length) container.addActionRowComponents(new ActionRowBuilder().addComponents(linkBtns));

        if (admin) {
            const id = draft.id;
            const sel = new Set(draft.selected);
            const menu = new StringSelectMenuBuilder()
                .setCustomId(`${PREFIX}_csel:${id}`)
                .setPlaceholder('เลือกบันเดิลที่จะประกาศ')
                .setMinValues(0)
                .setMaxValues(Math.min(Math.max(draft.keys.length, 1), 25))
                .addOptions(draft.keys.slice(0, 25).map(k => ({
                    label: String(draft.items[k]?.name || k).slice(0, 100),
                    description: `${draft.items[k]?.kind || 'บันเดิล'}${draft.items[k]?.collection ? ` · ${draft.items[k].collection}` : ''}`.slice(0, 100),
                    value: k.slice(0, 100),
                    default: sel.has(k),
                })));
            container.addActionRowComponents(new ActionRowBuilder().addComponents(menu));
            container.addActionRowComponents(new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`${PREFIX}_csend:${id}`).setLabel(`ประกาศ (${items.length})`).setEmoji('📢').setStyle(ButtonStyle.Success).setDisabled(items.length === 0),
                new ButtonBuilder().setCustomId(`${PREFIX}_cedit:${id}`).setLabel('หัวข้อ/ข้อความ').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId(`${PREFIX}_cprice:${id}`).setLabel('แก้ราคา').setEmoji('💰').setStyle(ButtonStyle.Secondary).setDisabled(items.length === 0),
                new ButtonBuilder().setCustomId(`${PREFIX}_ccancel:${id}`).setLabel('ยกเลิก').setEmoji('✖️').setStyle(ButtonStyle.Danger),
            ));
        }

        return {
            components: [container], files, flags: MessageFlags.IsComponentsV2,
            allowedMentions: (!admin && draft.ping && pingRoleIds.length) ? { roles: pingRoleIds } : { parse: [] },
        };
    }

    /** เปิดแผงตัวอย่างประกาศคอลแลกชั่นในห้องแอดมิน (ยังไม่ส่งประกาศจริง) */
    async function openCollectionDraft(items, { collection = '' } = {}) {
        const channel = await client.channels.fetch(panelChannelId).catch(() => null);
        if (!channel) throw new Error(`หาห้องแอดมินไม่เจอ (${panelChannelId || 'ยังไม่ได้ตั้ง NEW_PRODUCT_PANEL_CHANNEL_ID'})`);
        const list = (items || []).map(it => priceItemOf(it));
        if (!list.length) throw new Error('ไม่มีสินค้าให้ประกาศ');
        const colName = collection || list[0].collection || '';
        const draftId = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        state.colDrafts = state.colDrafts || {};
        const keys = [...new Set(list.map(keyOf))];
        state.colDrafts[draftId] = {
            id: draftId, collection: colName,
            keys, items: Object.fromEntries(list.map(it => [keyOf(it), it])),
            selected: [...keys], title: '', text: '', ping: pingRoleIds.length > 0,
            channelId: channel.id,
        };
        const d = state.colDrafts[draftId];
        const msg = await channel.send(await collectionDraftPayload(d, { admin: true }));
        d.messageId = msg.id;
        save();
        return { draftId, channelId: msg.channelId, messageId: msg.id };
    }

    /** โพสต์ประกาศคอลแลกชั่นทันที (ใช้จากคิวงานเว็บ — ไม่เปิดแผง draft) */
    async function postCollectionNow(items, { collection = '', selected = [], title = '', text = '', ping = pingRoleIds.length > 0 } = {}) {
        const channel = await client.channels.fetch(announceChannelId).catch(() => null);
        if (!channel) throw new Error(`หาห้องประกาศไม่เจอ (${announceChannelId || 'ยังไม่ได้ตั้ง NEW_PRODUCT_ANNOUNCE_CHANNEL_ID'})`);
        const list = (items || []).map(it => priceItemOf(it));
        if (!list.length) throw new Error('ไม่มีสินค้าให้ประกาศ');
        const colName = collection || list[0].collection || '';
        const keys = [...new Set(list.map(keyOf))];
        const wanted = new Set((selected || []).map(String));
        const sel = wanted.size
            ? keys.filter(k => wanted.has(k) || wanted.has(String(list.find(it => keyOf(it) === k)?.sku ?? '')))
            : keys;
        const draft = {
            id: 'job', collection: colName, keys,
            items: Object.fromEntries(list.map(it => [keyOf(it), it])),
            selected: sel.length ? sel : keys,
            title: title || '', text: text || '', ping: !!ping,
        };
        const msg = await channel.send(await collectionDraftPayload(draft, { admin: false }));
        for (const k of draft.selected) { if (draft.items[k] && !state.done.includes(k)) state.done.push(k); }
        save();
        return { channelId: channel.id, messageId: msg.id, count: draft.selected.length, collection: colName };
    }

    /** โพสต์ประกาศรวมหน้าเดียวเข้าห้องประกาศ */
    async function postCombined(items, opts = {}) {
        const channel = await client.channels.fetch(announceChannelId).catch(() => null);
        if (!channel) throw new Error(`หาห้องประกาศไม่เจอ (${announceChannelId})`);
        return await channel.send(await combinedPayload(items, opts));
    }

    async function postItems(batchId, keys) {
        const b = state.batches[batchId];
        const channel = await client.channels.fetch(announceChannelId).catch(() => null);
        if (!channel) throw new Error(`หาห้องประกาศไม่เจอ (${announceChannelId})`);
        const posted = [], failed = [];
        for (const k of keys) {
            const item = b.items[k];
            if (!item) continue;
            try {
                await channel.send(await announcementPayload(item, b.ping));
                posted.push(item.name);
                delete b.items[k];
                b.selected = b.selected.filter(x => x !== k);
                if (!state.done.includes(k)) state.done.push(k);
            } catch (e) {
                console.error(`[ประกาศสินค้า] ส่ง ${item.name} ไม่สำเร็จ:`, e.message);
                failed.push(`${item.name} (${e.message})`);
            }
        }
        save();
        return { posted, failed };
    }

    // ───────────── เรียกจากระบบเช็คร้าน ─────────────
    /** ส่งแผงเลือกสินค้าใหม่เข้าห้องแอดมิน — คืนจำนวนที่เสนอจริง (ไม่นับที่เคยเสนอ/ประกาศแล้ว) */
    async function offer(items, { force = false, preselect = false } = {}) {
        const skip = new Set([...pendingKeys(), ...(force ? [] : state.done)]);
        const fresh = (items || []).filter(it => !skip.has(keyOf(it)));
        if (!fresh.length) return 0;

        const channel = await client.channels.fetch(panelChannelId).catch(() => null);
        if (!channel) throw new Error(`หาห้องแอดมินไม่เจอ (${panelChannelId || 'ยังไม่ได้ตั้ง NEW_PRODUCT_PANEL_CHANNEL_ID'})`);

        const batchId = Date.now().toString(36);
        state.batches[batchId] = { items: Object.fromEntries(fresh.map(it => [keyOf(it), it])), selected: preselect ? fresh.map(keyOf) : [], ping: pingRoleIds.length > 0 };
        const msg = await channel.send(panelPayload(batchId));
        state.batches[batchId].channelId = msg.channelId;
        state.batches[batchId].messageId = msg.id;
        save();
        return fresh.length;
    }

    // ───────────── กล่องแก้ไขข้อความ + เรท ─────────────
    function buildEditModal(batchId, key) {
        const it = state.batches[batchId].items[key];
        const p = eff(it), ov = it.override || {};
        const field = (id, label, value, o = {}) => new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(o.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
                .setRequired(false).setMaxLength(o.max || 20).setValue(String(value ?? '').slice(0, o.max || 20)).setPlaceholder(o.ph || ''));
        return new ModalBuilder().setCustomId(`${PREFIX}_modal:${batchId}:${key}`).setTitle(`แก้ไข: ${it.name}`.slice(0, 45)).addComponents(
            field('title', 'หัวข้อประกาศ (ว่าง = ใช้แบบมาตรฐาน)', ov.title || '', { max: 100, ph: `— ${headWord(it.kind)} ${it.collection || it.name} 🔔` }),
            field('text', 'ข้อความเพิ่มเติม (ว่าง = ไม่มี)', ov.text || '', { max: 1000, paragraph: true, ph: 'เช่น มาแล้ว! เปิดรับออเดอร์ได้เลย' }),
            field('mailNo', 'เมลพาส · ไม่มี Nitro Boost (บาท)', p.mailNo || '', { ph: 'เช่น 399' }),
            field('mailNitro', 'เมลพาส · มี Nitro Boost (บาท)', p.mailNitro || '', { ph: 'เช่น 350' }),
            field('gift', 'ลิงก์ของขวัญ (บาท)', p.gift || '', { ph: 'เช่น 420' }),
        );
    }


    // ── แผงตัวอย่างประกาศคอลแลกชั่น: รีเฟรช / กล่องแก้ไข ──
    async function refreshDraftPanel(draftId) {
        const d = state.colDrafts?.[draftId];
        if (!d) return;
        try {
            const ch = await client.channels.fetch(d.channelId);
            const msg = await ch.messages.fetch(d.messageId);
            await msg.edit(await collectionDraftPayload(d, { admin: true }));
        } catch (e) { console.error('[ประกาศคอลแลกชั่น] อัปเดตแผงตัวอย่างไม่ได้:', e.message); }
    }

    function buildDraftTextModal(d) {
        const field = (id, label, value, o = {}) => new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(o.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
                .setRequired(false).setMaxLength(o.max || 100).setValue(String(value ?? '').slice(0, o.max || 100)).setPlaceholder(o.ph || ''));
        return new ModalBuilder().setCustomId(`${PREFIX}_cmodaltext:${d.id}`).setTitle('แก้ไขหัวข้อประกาศ').addComponents(
            field('title', 'หัวข้อประกาศ (ว่าง = ใช้แบบมาตรฐาน)', d.title || '', { max: 100, ph: `— บันเดิลใหม่ ${d.collection}` }),
            field('text', 'ข้อความเพิ่มเติม (ว่าง = ไม่มี)', d.text || '', { max: 1000, paragraph: true, ph: 'เช่น มาแล้ว! เปิดรับออเดอร์ได้เลย' }),
        );
    }

    function buildDraftPriceModal(d, key) {
        const it = d.items[key];
        const p = eff(it);
        const field = (id, label, value, ph) => new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(20).setValue(String(value ?? '')).setPlaceholder(ph));
        return new ModalBuilder().setCustomId(`${PREFIX}_cmodalprice:${d.id}:${key}`).setTitle(`แก้ราคา: ${it.name}`.slice(0, 45)).addComponents(
            field('mailNo', 'เมลพาส · ไม่มี Nitro Boost (บาท)', p.mailNo || '', 'เช่น 399'),
            field('mailNitro', 'เมลพาส · มี Nitro Boost (บาท)', p.mailNitro || '', 'เช่น 350'),
            field('gift', 'ลิงก์ของขวัญ (บาท)', p.gift || '', 'เช่น 420'),
        );
    }

    async function refreshPanel(batchId) {
        const b = state.batches[batchId];
        try {
            const ch = await client.channels.fetch(b.channelId);
            const msg = await ch.messages.fetch(b.messageId);
            await msg.edit(panelPayload(batchId));
        } catch (e) { console.error('[ประกาศสินค้า] อัปเดตแผงไม่ได้:', e.message); }
    }

    // ───────────── จัดการปุ่ม/เมนู (คืน true ถ้าเป็นของระบบนี้) ─────────────
    async function handleInteraction(interaction) {
        const id = interaction.customId || '';
        if (!id.startsWith(`${PREFIX}_`)) return false;
        const [action, batchId] = id.split(':');
        if (!(interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit())) return false;

        if (!isAdmin(interaction.member)) {
            await interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นครับ', flags: MessageFlags.Ephemeral });
            return true;
        }
        // ── ประกาศคอลแลกชั่น: แผงตัวอย่างจริง + แก้ไขก่อนส่ง ──
        const draftActions = [`${PREFIX}_csel`, `${PREFIX}_csend`, `${PREFIX}_cedit`, `${PREFIX}_cprice`, `${PREFIX}_cpricesel`, `${PREFIX}_cmodaltext`, `${PREFIX}_cmodalprice`, `${PREFIX}_ccancel`];
        if (draftActions.includes(action)) {
            const did = batchId;
            const rawRest = id.split(':').slice(2);
            const d = state.colDrafts?.[did];
            if (!d) {
                await interaction.reply({ content: '⚠️ แผงตัวอย่างนี้หมดอายุแล้ว (ประกาศ/ยกเลิกไปแล้ว)', flags: MessageFlags.Ephemeral });
                return true;
            }

            if (action === `${PREFIX}_csel`) {
                d.selected = interaction.values.filter(v => d.items[v]);
                save();
                const payload = await collectionDraftPayload(d, { admin: true });
                payload.attachments = [];
                await interaction.update(payload);
                return true;
            }

            if (action === `${PREFIX}_cedit`) {
                await interaction.showModal(buildDraftTextModal(d));
                return true;
            }

            if (action === `${PREFIX}_cmodaltext`) {
                d.title = interaction.fields.getTextInputValue('title').trim();
                d.text  = interaction.fields.getTextInputValue('text').trim();
                save();
                if (interaction.isFromMessage() && interaction.message?.id === d.messageId) {
                    const payload = await collectionDraftPayload(d, { admin: true });
                    payload.attachments = [];
                    await interaction.update(payload);
                } else {
                    await refreshDraftPanel(d.id);
                    await interaction.reply({ content: '✅ บันทึกแล้ว', flags: MessageFlags.Ephemeral });
                }
                return true;
            }

            if (action === `${PREFIX}_cprice`) {
                await interaction.reply({
                    content: '💰 เลือกบันเดิลที่จะแก้ราคา',
                    flags: MessageFlags.Ephemeral,
                    components: [new ActionRowBuilder().addComponents(
                        new StringSelectMenuBuilder().setCustomId(`${PREFIX}_cpricesel:${d.id}`).setPlaceholder('เลือกบันเดิลที่จะแก้ราคา')
                            .addOptions(d.keys.slice(0, 25).map(k => ({
                                label: String(d.items[k]?.name || k).slice(0, 100),
                                description: d.selected.includes(k) ? 'อยู่ในประกาศ' : 'ไม่ได้เลือก',
                                value: k.slice(0, 100),
                            }))))],
                });
                return true;
            }

            if (action === `${PREFIX}_cpricesel`) {
                const key = interaction.values[0];
                if (!d.items[key]) { await interaction.reply({ content: '⚠️ ไม่พบบันเดิลนี้แล้ว', flags: MessageFlags.Ephemeral }); return true; }
                await interaction.showModal(buildDraftPriceModal(d, key));
                return true;
            }

            if (action === `${PREFIX}_cmodalprice`) {
                const key = rawRest.join(':');
                const it = d.items[key];
                if (!it) { await interaction.reply({ content: '⚠️ ไม่พบบันเดิลนี้แล้ว', flags: MessageFlags.Ephemeral }); return true; }
                const num = (s) => { s = String(s || '').trim().replace(/,/g, ''); if (!s) return null; const n = Number(s); return Number.isFinite(n) && n >= 0 ? n : NaN; };
                const vals = {};
                for (const k of ['mailNo', 'mailNitro', 'gift']) {
                    vals[k] = num(interaction.fields.getTextInputValue(k));
                    if (Number.isNaN(vals[k])) { await interaction.reply({ content: '❌ เรทต้องเป็นตัวเลข เช่น 399 หรือ 399.5 (ไม่บันทึก)', flags: MessageFlags.Ephemeral }); return true; }
                }
                const ov = { ...(it.override || {}) };
                const base = getPrices(it) || {};
                for (const k of ['mailNo', 'mailNitro', 'gift']) {
                    if (vals[k] != null && Number(base[k] || 0) !== vals[k]) ov[k] = vals[k]; else delete ov[k];
                }
                if (Object.keys(ov).length) it.override = ov; else delete it.override;
                save();
                await interaction.deferReply({ flags: MessageFlags.Ephemeral });
                await refreshDraftPanel(d.id);
                await interaction.editReply({ content: `✅ บันทึกราคา ${it.name} แล้ว` });
                return true;
            }

            if (action === `${PREFIX}_ccancel`) {
                delete state.colDrafts[d.id]; save();
                const done = new ContainerBuilder().setAccentColor(0xed4245).addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`### ✖️ ยกเลิกประกาศ “${d.collection}” แล้ว (โดย <@${interaction.user.id}>)`));
                try {
                    await interaction.update({ components: [done], flags: MessageFlags.IsComponentsV2, attachments: [], allowedMentions: { parse: [] } });
                } catch (e) {
                    await interaction.reply({ content: '✖️ ยกเลิกประกาศแล้ว', flags: MessageFlags.Ephemeral }).catch(() => {});
                }
                return true;
            }

            if (action === `${PREFIX}_csend`) {
                const items = draftItems(d);
                if (!items.length) { await interaction.reply({ content: 'ยังไม่ได้เลือกบันเดิลครับ', flags: MessageFlags.Ephemeral }); return true; }
                const channel = await client.channels.fetch(announceChannelId).catch(() => null);
                if (!channel) { await interaction.reply({ content: `❌ หาห้องประกาศไม่เจอ (${announceChannelId})`, flags: MessageFlags.Ephemeral }); return true; }
                await interaction.deferUpdate();
                try {
                    await channel.send(await collectionDraftPayload(d, { admin: false }));
                } catch (e) {
                    console.error('[ประกาศคอลแลกชั่น] ส่งประกาศไม่สำเร็จ:', e.message);
                    await interaction.followUp({ content: `❌ ประกาศไม่สำเร็จ: ${e.message}`, flags: MessageFlags.Ephemeral });
                    return true;
                }
                for (const k of d.selected) { if (d.items[k] && !state.done.includes(k)) state.done.push(k); }
                const colName = d.collection;
                const nItems = items.length;
                delete state.colDrafts[d.id]; save();
                const done = new ContainerBuilder().setAccentColor(0x57f287).addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`### ✅ ประกาศคอลแลกชั่น “${colName}” แล้ว (${nItems} บันเดิล) → <#${announceChannelId}>`));
                try {
                    await interaction.editReply({ components: [done], flags: MessageFlags.IsComponentsV2, attachments: [], allowedMentions: { parse: [] } });
                } catch (e) { console.error('[ประกาศคอลแลกชั่น] อัปเดตแผงหลังส่งไม่ได้:', e.message); }
                return true;
            }
            return true;
        }

        const b = state.batches[batchId];
        if (!b) {
            await interaction.update({ content: '⚠️ แผงนี้หมดอายุแล้ว (ประกาศ/ข้ามไปแล้ว หรือข้อมูลถูกล้าง)', embeds: [], components: [] });
            return true;
        }

        if (action === `${PREFIX}_sel`) {
            // เมนูมองเห็นแค่ 25 รายการ — ค่าเดิมที่ไม่อยู่ในเมนูไม่มี จึงแทนที่ทั้งชุดได้เลย
            b.selected = interaction.values.filter(v => b.items[v]);
            save();
            await interaction.update(panelPayload(batchId));
            return true;
        }

        // เลือกของในบันเดิลที่จะโชว์
        if (action === `${PREFIX}_cont`) {
            const it = b.items[b.selected[0]];
            if (it?.contents) { it.contentSel = interaction.values.map(Number).filter(i => i >= 0 && i < it.contents.length); save(); }
            await interaction.update(panelPayload(batchId));
            return true;
        }

        // ปุ่มแก้ไข: เลือกไว้ 1 อัน → เปิดกล่องเลย · หลายอัน → ให้เลือกก่อนว่าจะแก้อันไหน
        if (action === `${PREFIX}_edit`) {
            const keys = b.selected.filter(k => b.items[k]);
            if (!keys.length) { await interaction.reply({ content: 'เลือกสินค้าที่จะแก้ก่อนครับ', flags: MessageFlags.Ephemeral }); return true; }
            if (keys.length === 1) { await interaction.showModal(buildEditModal(batchId, keys[0])); return true; }
            await interaction.reply({
                content: 'เลือกสินค้าที่จะแก้ไข',
                flags: MessageFlags.Ephemeral,
                components: [new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder().setCustomId(`${PREFIX}_pick:${batchId}`).setPlaceholder('เลือกสินค้า')
                        .addOptions(keys.slice(0, 25).map(k => ({ label: String(b.items[k].name).slice(0, 100), value: k.slice(0, 100) }))))],
            });
            return true;
        }
        if (action === `${PREFIX}_pick`) {
            const key = interaction.values[0];
            if (!b.items[key]) { await interaction.update({ content: '⚠️ ไม่พบสินค้านี้แล้ว', components: [] }); return true; }
            await interaction.showModal(buildEditModal(batchId, key));
            return true;
        }

        // บันทึกจากกล่องแก้ไข
        if (action === `${PREFIX}_modal`) {
            const key = id.split(':').slice(2).join(':');
            const it = b.items[key];
            if (!it) { await interaction.reply({ content: '⚠️ ไม่พบสินค้านี้แล้ว (อาจประกาศไปแล้ว)', flags: MessageFlags.Ephemeral }); return true; }
            const num = (s) => { s = String(s || '').trim().replace(/,/g, ''); if (!s) return null; const n = Number(s); return Number.isFinite(n) && n >= 0 ? n : NaN; };
            const vals = {};
            for (const k of ['mailNo', 'mailNitro', 'gift']) {
                vals[k] = num(interaction.fields.getTextInputValue(k));
                if (Number.isNaN(vals[k])) { await interaction.reply({ content: '❌ เรทต้องเป็นตัวเลข เช่น 399 หรือ 399.5 (ไม่บันทึก)', flags: MessageFlags.Ephemeral }); return true; }
            }
            const ov = {};
            const title = interaction.fields.getTextInputValue('title').trim();
            const text  = interaction.fields.getTextInputValue('text').trim();
            if (title) ov.title = title;
            if (text)  ov.text  = text;
            const base = getPrices(it) || {};
            for (const k of ['mailNo', 'mailNitro', 'gift'])
                if (vals[k] != null && Number(base[k] || 0) !== vals[k]) ov[k] = vals[k];   // ค่าเท่าเรทอัตโนมัติ = ไม่ต้องล็อกไว้
            if (Object.keys(ov).length) it.override = ov; else delete it.override;
            save();
            if (interaction.isFromMessage() && interaction.message?.id === b.messageId) await interaction.update(panelPayload(batchId));
            else { await refreshPanel(batchId); await interaction.reply({ content: '✅ บันทึกแล้ว', flags: MessageFlags.Ephemeral }); }
            return true;
        }

        if (action === `${PREFIX}_ping`) {
            b.ping = !b.ping; save();
            await interaction.update(panelPayload(batchId));
            return true;
        }

        if (action === `${PREFIX}_skip`) {
            Object.keys(b.items).forEach(k => { if (!state.done.includes(k)) state.done.push(k); });
            delete state.batches[batchId]; save();
            await interaction.update({ content: `✖️ ข้ามแล้ว — ไม่ประกาศ (โดย <@${interaction.user.id}>)`, embeds: [], components: [], allowedMentions: { parse: [] } });
            return true;
        }

        if (action === `${PREFIX}_send` || action === `${PREFIX}_all`) {
            const keys = action === `${PREFIX}_all` ? Object.keys(b.items) : [...b.selected];
            if (!keys.length) { await interaction.reply({ content: 'ยังไม่ได้เลือกสินค้าครับ', flags: MessageFlags.Ephemeral }); return true; }

            await interaction.deferUpdate();   // โพสต์หลายอันใช้เวลา กัน interaction หมดอายุ
            let result;
            try { result = await postItems(batchId, keys); }
            catch (e) {
                await interaction.followUp({ content: `❌ ${e.message}`, flags: MessageFlags.Ephemeral });
                return true;
            }
            const { posted, failed } = result;
            const note = `${posted.length ? `✅ ประกาศแล้ว ${posted.length} รายการ: ${posted.join(', ')}` : ''}${failed.length ? `\n❌ ไม่สำเร็จ: ${failed.join(', ')}` : ''}`.slice(0, 1800);

            if (Object.keys(b.items).length === 0) {
                delete state.batches[batchId]; save();
                await interaction.editReply({ content: note || '✅ เสร็จแล้ว', embeds: [], components: [], allowedMentions: { parse: [] } });
            } else {
                // ยังเหลือสินค้า → คงแผงไว้ให้เลือกประกาศต่อ
                await interaction.editReply({ ...panelPayload(batchId), content: note });
            }
            return true;
        }
        return false;
    }

    return { offer, handleInteraction, combinedPayload, postCombined, postCollectionNow, openCollectionDraft, state: () => state };
}

module.exports = { setupNewProductAnnounce };
