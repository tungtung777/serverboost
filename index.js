require('dotenv').config();

// ==========================================
// [ 1. Global Error Handlers ]
// ==========================================
process.on('unhandledRejection', (reason) => { console.error('❌ Unhandled Rejection:', reason); });
process.on('uncaughtException',  (err)    => { console.error('💥 Uncaught Exception:',  err);    });

// ==========================================
// [ 2. Imports ]
// ==========================================
const {
    Client, GatewayIntentBits, ActionRowBuilder, EmbedBuilder,
    PermissionFlagsBits, ButtonBuilder, ButtonStyle, Events,
    ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, AttachmentBuilder, SlashCommandBuilder, ChannelType, ContextMenuCommandBuilder, ApplicationCommandType, ChannelSelectMenuBuilder, MessageFlags
} = require('discord.js');

const BANNER_URL  = '';                      // ใส่ลิงก์รูปแบนเนอร์ตรงนี้ (เช่น https://...png)
const BANNER_FILE = './banner_points.png';   // หรือวางไฟล์นี้ไว้ข้าง index.js ถ้าไม่ใส่ลิงก์

/** แนบแบนเนอร์: ใช้ลิงก์ก่อน ถ้าไม่มีค่อยใช้ไฟล์ ถ้าไม่มีทั้งคู่ก็ไม่แสดงรูป */
function bannerPayload(embed) {
    if (BANNER_URL) return { embeds: [embed.setImage(BANNER_URL)], files: [] };
    if (require('fs').existsSync(BANNER_FILE))
        return { embeds: [embed.setImage('attachment://banner_points.png')], files: [new AttachmentBuilder(BANNER_FILE, { name: 'banner_points.png' })] };
    return { embeds: [embed], files: [] };
}

const fs = require('fs');

// ระบบบูสต์ + หน้าร้านเติมเครดิต (รวมมาจากบอท SERVERBOOST)
const { setupMelodyBoost } = require('./melodyBoost');
const { setupCustomerShop } = require('./customerShop');
const { setGameOrderSync } = require('./sheetBridge');
const { setupNewProductAnnounce } = require('./newProductAnnounce');
const { setupShopWatcher, toItem: toShopItem } = require('./shopWatcher');

// ==========================================
// [ 3. Config / Constants ]
// ==========================================
// ⚠️ แก้ไอดีเหล่านี้ให้ตรงกับเซิร์ฟเวอร์ของคุณก่อนรันบอท
const ADMIN_ROLE_ID          = '1555146265958944878'; // Role แอดมินที่รับตั๋ว/สร้าง QR ได้
const TICKET_CATEGORY_ID     = '1554881839422906495'; // Category สำหรับสร้างห้องตั๋ว
const DONE_CATEGORY_ID       = '1554881839745994884'; // Category ที่ย้ายห้องไปเก็บหลังปิดตั๋ว
const REVIEW_CHANNEL_ID      = '1554881839745994883'; // ห้องรีวิว (เอาไว้นับจำนวน)

const PROMPTPAY_NUMBER = '0621473585'; // เบอร์พร้อมเพย์รับเงิน
const REVIEW_REACTIONS = ['<a:237291pinkhearts:1557040976973795438> ','<a:blackverified:1556884242041020456> ','<a:1394253573344329778:1564675042829271060> ','<a:1486114861787254874:1564570857165037568> ']; // อีโมจิที่บอทกดใต้รีวิวลูกค้า (เพิ่มได้หลายอัน เช่น ['❤️', '⭐']) — อีโมจิเซิร์ฟเวอร์ใช้รูปแบบ '<:ชื่อ:ไอดี>' หรือใส่แค่ไอดี

const QUEUE_FILE        = './queue.txt';
// เลขตั๋วถัดไป "ต่ำสุด" — ตอนนี้คิวอยู่ที่ #40 → ใบต่อไปคือ #41
// กันบอทจำเลขไม่ได้ (โฮสต์ล้างไฟล์ตอน Deploy / queue.txt หาย / สำเนาเก่า) เลขจะไม่มีทางต่ำกว่านี้
// เลขจริงเกิน 41 ไปแล้วก็ไม่เป็นไร ใช้เลขที่มากกว่าเสมอ
const QUEUE_FLOOR_NEXT  = 41;
const TICKET_FILE       = './active_tickets.json';
const REVIEW_COUNT_FILE = './review_count.json';

// อีโมจิกำหนดเองของเซิร์ฟเวอร์ (ใช้กับปุ่มต่างๆ)
const BTN_EMOJI = {
    work:    { id: '1561005772597493930', name: 'work' },
    done:    { id: '1556884242041020456', name: 'blackverified', animated: true },
    close:   { id: '1285847714076033114', name: 'close' },
    contact: { id: '1561005772597493930', name: 'contact' }
};

// เลือกอีโมจิปุ่ม: ถ้าเป็นอีโมจิเซิร์ฟเวอร์ที่บอทมองไม่เห็น → ใช้อีโมจิปกติแทน กัน error Invalid emoji
const BTN_FALLBACK = { work: '🛠️', done: '✅', close: '❌', contact: '🎫' };
function btnEmoji(key) {
    const e = BTN_EMOJI[key];
    if (!e) return BTN_FALLBACK[key];
    if (!e.id) return e;
    return client.emojis.cache.has(e.id) ? e : { name: BTN_FALLBACK[key] };
}

// ── หน้าพาเนลเปิดตั๋ว (/setupshop) ──
const STATUS_CHANNEL_ID    = '1554881839422906494';   // ห้องสถานะร้าน
const RATE_MAIL_CHANNEL_ID = '1555201535774953595';   // ห้องเรทกรอบรูป แบบเมล+พาส
const RATE_GIFT_CHANNEL_ID = '1576151770802036897';   // ห้องเรทกรอบรูป แบบลิงก์กิฟต์
const PANEL_COLOR      = '#F5B041';                   // สีแถบข้างเอมเบด
const PANEL_LOGO_URL   = '';                          // โลโก้มุมขวาบน (ว่าง = ใช้รูปโปรไฟล์บอท)
const PANEL_BANNER_FILE = './banner.gif';             // ⭐ วางไฟล์แบนเนอร์ไว้ข้าง index.js ชื่อนี้ = ถาวร ไม่หมดอายุ
const PANEL_BANNER_URL  = 'https://cdn.discordapp.com/attachments/1554881839422906489/1576482726314250330/IMG_9588.gif?ex=6b0d1573&is=6b0bc3f3&hm=a1a643ce96fba86381303fbfb7e7d1190359044dcb91871e79a2ce7d3ca70ed0'; // ใช้เมื่อไม่มีไฟล์ด้านบน (ลิงก์ดิสมีวันหมดอายุ)
const MAX_OPEN_TICKETS  = 1;                          // ตั๋วที่เปิดค้างได้ต่อคน (0 = ไม่จำกัด)

const TICKET_KINDS = {
    order:   { prefix: 'order', emoji: '🛒', label: 'สั่งของดิสคอร์ด / เกม', color: '#2ECC71',
               desc: 'เปิดห้องส่วนตัวเพื่อสั่งซื้อสินค้า',
               intro: 'แจ้งสินค้าและรายละเอียดที่ต้องการสั่งได้เลยครับ แอดมินจะเข้ามาแจ้งยอดชำระให้สักครู่นะครับ' },
    inquiry: { prefix: 'ask',   emoji: '💬', label: 'ติดต่อสอบถาม', color: '#3498DB',
               desc: 'ถามรายละเอียดก่อนซื้อ หรือแจ้งปัญหา',
               intro: 'พิมพ์คำถามที่อยากรู้ไว้ในห้องนี้ได้เลยครับ แอดมินจะเข้ามาตอบให้เมื่อว่างนะครับ' }
};

function buildTicketPanel() {
    const embed = new EmbedBuilder()
        .setColor(PANEL_COLOR)
        .setTitle('🛒 𝐂𝐎𝐌𝐄𝐓 𝐍𝐄𝐖 • เปิดตั๋วสั่งซื้อ / สอบถาม')
        .setThumbnail(PANEL_LOGO_URL || client.user.displayAvatarURL({ size: 256 }))
        .setDescription(
`เลือกหัวข้อจากเมนูด้านล่าง บอทจะเปิดห้องส่วนตัวให้คุณคุยกับแอดมินได้ทันทีครับ

📡 **สถานะร้าน** · เช็คก่อนเปิดตั๋วได้ที่ <#${STATUS_CHANNEL_ID}>
↳ ถ้าร้านปิดอยู่ เปิดตั๋วทิ้งไว้ได้เลย แอดมินจะตอบเมื่อร้านเปิดครับ

🖼️ **เรทกรอบรูป**
↳ แบบเมล + พาส : <#${RATE_MAIL_CHANNEL_ID}>
↳ แบบลิงก์กิฟต์ : <#${RATE_GIFT_CHANNEL_ID}>

🧭 **เลือกให้ตรงกับที่ต้องการ**
↳ 🛒 **สั่งของดิสคอร์ด / เกม** · พร้อมสั่งซื้อแล้ว
↳ 💬 **ติดต่อสอบถาม** · ยังมีข้อสงสัย หรืออยากปรึกษาก่อน

🔒 ห้องตั๋วจะเห็นเฉพาะคุณกับแอดมินเท่านั้นครับ`
        )
        .setFooter({ text: '𝐂𝐎𝐌𝐄𝐓 𝐍𝐄𝐖 • ระบบเปิดตั๋วอัตโนมัติ' });

    const payload = { files: [] };
    if (fs.existsSync(PANEL_BANNER_FILE)) {
        payload.files.push(new AttachmentBuilder(PANEL_BANNER_FILE, { name: 'banner.gif' }));
        embed.setImage('attachment://banner.gif');
    } else if (PANEL_BANNER_URL) {
        embed.setImage(PANEL_BANNER_URL);
    }

    const menu = new StringSelectMenuBuilder()
        .setCustomId('ticket_menu')
        .setPlaceholder('เลือกหัวข้อเพื่อเปิดตั๋ว')
        .addOptions(Object.entries(TICKET_KINDS).map(([value, k]) => ({
            label: k.label, description: k.desc, emoji: k.emoji, value
        })));

    payload.embeds = [embed];
    payload.components = [new ActionRowBuilder().addComponents(menu)];
    return payload;
}

const LOG_CHANNEL_ID = '1568982552969224315';   // ห้อง log สรุปตอนลบห้องตั๋ว (ว่าง = ไม่ส่ง log)
// ห้องโชว์สินค้าที่จัดส่งแล้ว (ส่งสรุปออเดอร์ให้คนอื่นเห็นตอนกดปิดห้อง)
const PRODUCT_CHANNELS = { nitro: '1566033586744987698', frame: '1566033685491486720', goods: '1581233261932445756' };   // goods = สินค้าอื่นๆ (เกม / แอพพรีเมียม)
const PRODUCT_LABEL = {
    nitro: 'Nitro', frame: 'กรอบรูป', goods: 'เกม / แอพพรีเมียม', cancel: 'ยกเลิก',
    box: 'กรอบรูป', effect: 'เอฟเฟค', avframe: 'เฟรม', nameplate: 'ป้ายชื่อ',
    shop1: 'Nitro 1 เดือน', shop2: 'กรอบ/เอฟเฟค/ป้ายชื่อ', shop3: 'กรอบ/เอฟเฟค'
};

// ── ระบบสะสมแต้ม (1 บาท = 1 แต้ม) ──
const POINTS_FILE      = './points.json';
const REWARDS_FILE     = './rewards.json';
const LEADERBOARD_FILE = './leaderboard.json';
const SHOP_FILE        = './shop.json';
const POINTS_PER_ITEM  = 1;      // 1 บาท = 1 แต้ม (ยอดจาก QR)
const REWARD_THRESHOLD = 300;    // 300 แต้ม = สุ่ม 1 ครั้ง
// ตารางสุ่ม (รวม 100)
const SPIN_TABLE = [
    { key: 'nitro',     p: 1 },
    { key: 'box',       p: 5 },
    { key: 'effect',    p: 5 },
    { key: 'avframe',   p: 5 },
    { key: 'nameplate', p: 5 },
    { key: 'reroll',    p: 30 },              // สุ่มฟรี 1 ครั้ง
    { key: 'pts5',      p: 19, pts: 5 },
    { key: 'pts10',     p: 15, pts: 10 },
    { key: 'pts15',     p: 15, pts: 15 }
];
// ร้านแลกของรางวัล (ราคาเป็นแต้ม, สต็อกเริ่มต้นอยู่ที่ shop.json)
const SHOP_ITEMS = [
    { key: 'shop1', label: 'Nitro 1 เดือน',         price: 2999 },
    { key: 'shop2', label: 'กรอบ/เอฟเฟค/ป้ายชื่อ',  price: 1999 },
    { key: 'shop3', label: 'กรอบ/เอฟเฟค',           price: 1750 }
];

// ==========================================
// [ 4. Runtime State ]
// ==========================================
let activeTicketData = {}; // activeTicketData[channelId] = { category, label, price, userId, qNum, payMethod }
let queueCount         = 1;
let reviewCount         = 0;
let pointsData         = {};   // { userId: { points, totalSpent, history[] } }
let shopData           = { stock: {} };
let rewardsData        = [];   // รางวัลสุ่มที่รอแอดมินส่ง
let leaderboardData    = {};   // { channelId, messageId } ของลีดเดอร์บอร์ด

// ==========================================
// [ 5. Helpers ]
// ==========================================
function loadJSON(filePath, fallback = {}) {
    try {
        if (!fs.existsSync(filePath)) return fallback;
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
        console.error(`❌ โหลดไฟล์ ${filePath} ไม่ได้`, err);
        try { fs.copyFileSync(filePath, filePath + '.corrupt-' + Date.now()); } catch (_) {}
        return fallback;
    }
}

function loadPersistentData() {
    activeTicketData = loadJSON(TICKET_FILE, {});
    pointsData       = loadJSON(POINTS_FILE, {});
    rewardsData      = loadJSON(REWARDS_FILE, []);
    leaderboardData  = loadJSON(LEADERBOARD_FILE, {});
    shopData         = loadJSON(SHOP_FILE, { stock: { shop1: 9, shop2: 7, shop3: 8 } });
    if (fs.existsSync(QUEUE_FILE)) queueCount = parseInt(fs.readFileSync(QUEUE_FILE, 'utf8')) || 1;
    if (queueCount < QUEUE_FLOOR_NEXT) queueCount = QUEUE_FLOOR_NEXT;

    const reviewFile = loadJSON(REVIEW_COUNT_FILE, null);
    if (reviewFile && typeof reviewFile.count === 'number') reviewCount = reviewFile.count;
}

/** เขียนไฟล์แบบปลอดภัย: เขียนไฟล์ .tmp ก่อนแล้วค่อยเปลี่ยนชื่อ (กันไฟล์พังตอนบอทดับกลางคัน) */
function writeAtomic(file, text) { const tmp = file + '.tmp'; fs.writeFileSync(tmp, text); fs.renameSync(tmp, file); try { scheduleBackup(); } catch { /* ยังไม่พร้อม */ } }
function saveTickets()     { writeAtomic(TICKET_FILE, JSON.stringify(activeTicketData, null, 2)); }
function saveQueue()       { try { writeAtomic(QUEUE_FILE, queueCount.toString()); } catch (err) { console.error('❌ เขียน queue.txt ไม่สำเร็จ:', err.message); } }

/** เช็คไฟล์ queue.txt ให้ตรงกับเลขในบอทเสมอ — ไฟล์หาย/ไม่ตรง → เขียนใหม่ / ไฟล์มีเลขมากกว่า (เช่นแอดมินแก้เอง) → ใช้เลขนั้น */
function ensureQueueFile() {
    try {
        const n = fs.existsSync(QUEUE_FILE) ? parseInt(fs.readFileSync(QUEUE_FILE, 'utf8'), 10) : NaN;
        if (Number.isFinite(n) && n > queueCount) { queueCount = n; console.log(`🔢 ใช้เลขคิวจากไฟล์ queue.txt → ${queueCount}`); }
        else if (n !== queueCount) saveQueue();
    } catch (err) { console.error('⚠️ เช็ค queue.txt ไม่สำเร็จ:', err.message); }
}
function savePoints()      { writeAtomic(POINTS_FILE, JSON.stringify(pointsData, null, 2)); }
function saveRewards()     { writeAtomic(REWARDS_FILE, JSON.stringify(rewardsData, null, 2)); }
function saveLeaderboard() { writeAtomic(LEADERBOARD_FILE, JSON.stringify(leaderboardData, null, 2)); }
function saveShop()        { writeAtomic(SHOP_FILE, JSON.stringify(shopData, null, 2)); }
function saveReviewCount() { writeAtomic(REVIEW_COUNT_FILE, JSON.stringify({ count: reviewCount })); }

loadPersistentData();

/** ลิงก์รูป QR Code พร้อมเพย์ตามยอดเงิน (PromptPay.io) */
function buildQrUrl(amount) {
    return `https://promptpay.io/${PROMPTPAY_NUMBER}/${amount}.png`;
}

/**
 * แปลง mention ห้อง (<#id>), ไอดีห้องดิบๆ, หรือลิงก์ห้อง Discord ให้เป็นไอดีห้อง
 * รองรับ: <#123> / 123 / https://discord.com/channels/guildId/123/messageId
 */
function resolveChannelId(input) {
    if (!input) return null;
    const mention = input.match(/^<#(\d+)>$/);
    if (mention) return mention[1];
    const link = input.match(/discord\.com\/channels\/\d+\/(\d+)/);
    if (link) return link[1];
    if (/^\d+$/.test(input)) return input;
    return null;
}

/** แทนที่/เติมเลขรีวิวในชื่อห้อง รูปแบบ 〔1074〕 — ไม่แตะข้อความอื่นในชื่อห้อง */
function buildReviewChannelName(currentName, count) {
    if (/〔\d+〕/.test(currentName)) {
        return currentName.replace(/〔\d+〕/, `〔${count}〕`);
    }
    return `${currentName}〔${count}〕`;
}

// ── ปิดตั๋ว: รอ 1 วันแล้วลบห้อง + ส่ง log ──
const CLOSE_DELAY_MS = 24 * 60 * 60 * 1000;
const closeTimers    = new Map(); // channelId -> timeout

function scheduleClose(channelId, delayMs) {
    if (closeTimers.has(channelId)) clearTimeout(closeTimers.get(channelId)); // ปิดซ้ำ = นับเวลาใหม่
    const timer = setTimeout(() => {
        closeTimers.delete(channelId);
        closeTicket(channelId);
    }, Math.max(0, delayMs));
    closeTimers.set(channelId, timer);
}

/** สถานะตาม ticket: จัดส่งสำเร็จ (กดปิดแล้ว) / กำลังดำเนินการ (รับงานแล้ว) / รอดำเนินการ */
function orderStatusText(data) {
    if (data.productType === 'cancel') return '❌ ยกเลิกออเดอร์';
    if (data.closeAt) return '✅ จัดส่งสำเร็จ';
    if (data.accepted) return '🛠️ กำลังดำเนินการ';  
    return '⏳ รอดำเนินการ';
}

/** embed สรุปออเดอร์ (แบบเดียวกับหน้า Order Status) */
async function buildOrderEmbed(data) {
    const buyer = await client.users.fetch(data.userId).then(u => u.username).catch(() => data.userId || '-');
    const price = data.price ? `${Number(data.price).toLocaleString('en-US')} บาท` : 'ไม่ได้ระบุ';
    return new EmbedBuilder()
        .setColor(data.productType === 'frame' ? '#FF6FAF' : data.productType === 'goods' ? '#F1C40F' : '#5865F2')
        .setTitle('📋 Order Status')
        .setDescription(
            `🛒 **รายการสั่งซื้อ**\n\n` +
            `👤 ผู้ซื้อ : \`${buyer}\`\n` +
            `🎁 ประเภทสินค้า : \`${PRODUCT_LABEL[data.productType] ?? '-'}\`\n` +
            `📦 ชื่อสินค้า : \`${data.productName || '-'}\`\n` +
            `💳 ราคาที่ชำระ : \`${price}\`\n` +
            `📋 สถานะสั่งซื้อ : ${orderStatusText(data)}` +
            (data.pointsEarned != null ? `\n⭐ แต้มที่ได้รับ : \`+${data.pointsEarned}\` (คงเหลือ \`${data.pointsBalance}\`)` : '') +
            (data.rewards?.length ? `\n🎉 รางวัลสะสมแต้ม : \`${data.rewards.map(r => PRODUCT_LABEL[r]).join(', ')}\`` : '')
        )
        .setFooter({ text: `Order No. / Ord #${data.orderNo || '-'}` })
        .setTimestamp();
}

const newOrderNo = (type) => `DECO-${type.toUpperCase()}-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;

/** สุ่ม 1 ครั้งตามตาราง SPIN_TABLE */
function rollSpin() {
    const total = SPIN_TABLE.reduce((s, o) => s + o.p, 0);
    let r = Math.random() * total;
    for (const o of SPIN_TABLE) { if ((r -= o.p) < 0) return o; }
    return SPIN_TABLE[SPIN_TABLE.length - 1];
}

const OCR_MIME = ['image/jpeg', 'image/png', 'image/webp'];   // รูปแบบที่ OCR ในเครื่องอ่านได้

function pointsRecord(userId) { return (pointsData[userId] ??= { points: 0, totalSpent: 0, history: [] }); }
function pushHistory(rec, entry) { (rec.history ??= []).push(entry); if (rec.history.length > 200) rec.history.shift(); }

/** คืนแต้มที่เคยให้จากตั๋วนี้ (ใช้ตอนปิดซ้ำ/ยกเลิก) — แก้ใน memory เท่านั้น ยังไม่เซฟ */
function revokeAwardInMemory(data) {
    const a = data.award;
    if (!a) return;
    const rec = pointsData[a.userId];
    if (rec) {
        rec.points     = Math.max(0, (rec.points || 0) - a.points);
        rec.totalSpent = Math.max(0, (rec.totalSpent || 0) - a.amount);
        const h = (rec.history ?? []).find(x => x.orderNo === a.orderNo);
        if (h) { h.undone = true; h.undoneAt = Date.now(); h.undoneBy = 'reclose'; }
    }
    data.award = null;
}

/** ปรับแต้มด้วยมือ (!addcredit/!addpoints) — ถ้าเซฟไม่ได้จะคืนค่าเดิม */
function applyManualPoints(userId, n, byUserId, reason = '') {
    const backup = JSON.stringify(pointsData);
    const rec = pointsRecord(userId);
    const before = rec.points ?? 0;
    if (before + n < 0) return { ok: false, before, after: before };
    try {
        rec.points     = before + n;
        rec.totalSpent = Math.max(0, (rec.totalSpent || 0) + n);   // 1 แต้ม = 1 บาท → นับเข้าอันดับลูกค้าด้วย
        pushHistory(rec, { ts: Date.now(), orderNo: `ADJ-${Date.now().toString(36).toUpperCase()}`, product: 'adjust',
            productName: reason ? `ปรับแต้มด้วยมือ (${reason})` : 'ปรับแต้มด้วยมือ', amount: n, points: n, rewards: [], balance: rec.points, undone: false, by: byUserId });
        savePoints();
        return { ok: true, before, after: rec.points };
    } catch (err) {
        pointsData = JSON.parse(backup);
        throw err;
    }
}

/**
 * ปิดห้อง / ปิดซ้ำ / ยกเลิก
 *  - ปิดซ้ำได้เสมอ: แต้มเดิมของตั๋วนี้จะถูกคืนแล้วคำนวณใหม่
 *  - ขั้นที่อาจ error (โพสต์โชว์) ทำก่อน ถ้า error → throw ออกไป และ "ไม่มีการเปลี่ยนแต้มเลย"
 *  - ถ้าขั้นเซฟ error → คืนข้อมูลเดิมทั้งหมด (แต้ม + ตั๋ว) และลบโพสต์โชว์ที่เพิ่งโพสต์
 */
async function commitClose(channel, data, { type = null, productName = '', cancel = false, cost = null } = {}) {
    const isCancel  = cancel === true;
    const price     = isCancel ? 0 : (Number(data.price) || 0);
    const pts       = Math.floor(price * POINTS_PER_ITEM);
    const giveAward = !isCancel && !!data.userId;
    const awardPts  = giveAward ? pts : 0;
    const orderNo   = newOrderNo(isCancel ? 'cancel' : type);
    const reclosed  = !!data.award;
    const oldShowcase = data.showcase ?? null;

    const curPts      = pointsData[data.userId]?.points ?? 0;
    const balanceAfter = giveAward ? Math.max(0, curPts - (data.award?.points ?? 0)) + awardPts : 0;

    // 1) ขั้นที่อาจ error — ทำก่อนแตะข้อมูลจริง
    const snap = { ...data, productType: isCancel ? 'cancel' : type, productName: isCancel ? '-' : productName,
        price, orderNo, pointsEarned: awardPts, pointsBalance: balanceAfter, rewards: [], closeAt: Date.now() };
    let showMsg = null;
    if (!isCancel) {
        const showCh = await client.channels.fetch(PRODUCT_CHANNELS[type]);
        showMsg = await showCh.send({ embeds: [await buildOrderEmbed(snap)], allowedMentions: { parse: [] } });
    }

    // 2) ทุกอย่างผ่านแล้ว → แก้แต้มและข้อมูลตั๋ว (ซิงโครนัส) ถ้าเซฟพังจะคืนค่าเดิม
    const backupPts = JSON.stringify(pointsData);
    const backupTix = JSON.stringify(activeTicketData);
    try {
        revokeAwardInMemory(data);
        if (giveAward) {
            const rec = pointsRecord(data.userId);
            rec.points     = (rec.points || 0) + awardPts;
            rec.totalSpent = (rec.totalSpent || 0) + price;
            pushHistory(rec, { ts: Date.now(), orderNo, product: isCancel ? 'cancel' : type, productName: snap.productName,
                amount: price, points: awardPts, rewards: [], balance: rec.points, undone: false });
            data.award = { userId: data.userId, points: awardPts, amount: price, orderNo };
        }
        Object.assign(data, {
            productType: snap.productType, productName: snap.productName, amount: price, orderNo,
            pointsEarned: awardPts, pointsBalance: giveAward ? pointsData[data.userId].points : 0,
            rewards: [], status: 'done', closeAt: Date.now() + CLOSE_DELAY_MS,
            showcase: showMsg ? { channelId: showMsg.channel.id, messageId: showMsg.id } : null
        });
        savePoints();
        saveTickets();
    } catch (err) {
        pointsData = JSON.parse(backupPts);
        activeTicketData = JSON.parse(backupTix);
        if (showMsg) await showMsg.delete().catch(() => {});
        throw err;
    }

    // 3) ขั้นรอง (error ตรงนี้ไม่กระทบแต้ม)
    if (oldShowcase) {
        client.channels.fetch(oldShowcase.channelId)
            .then(c => c.messages.delete(oldShowcase.messageId)).catch(() => {});
    }
    // บันทึกยอดขาย (ลงสมุดบัญชี + ชีต + สรุปเข้าห้อง log) — พังก็ไม่กระทบแต้ม
    if (isCancel) await removeSale(`C${channel.id}`).catch(err => console.error('❌ ลบยอดขายไม่สำเร็จ:', err));
    else          await recordSale(channel, data, snap, cost).catch(err => console.error('❌ บันทึกยอดขายไม่สำเร็จ:', err));

    scheduleClose(channel.id, CLOSE_DELAY_MS);
    await sendSummaryDM(data).catch(() => {});
    await updateLeaderboard().catch(() => {});
    return { pts: awardPts, balance: data.pointsBalance ?? 0, reclosed };
}

const spinRewardText = () => SPIN_TABLE
    .map(o => o.pts ? `แต้มฟรี ${o.pts} แต้ม` : o.key === 'reroll' ? 'สุ่มฟรี 1 ครั้ง' : PRODUCT_LABEL[o.key])
    .filter((v, i, a) => a.indexOf(v) === i)
    .map(v => `• ${v}`)
    .join('\n');
const shopRewardText = () => SHOP_ITEMS.map(it => `• ${it.label} — ${it.price} แต้ม`).join('\n');
const newRewardId = () => 'R' + Date.now().toString(36).slice(-4).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
const progressBar = (p, n = 10) => { const f = Math.min(n, Math.floor(p / REWARD_THRESHOLD * n)); return '▰'.repeat(f) + '▱'.repeat(n - f); };
const itemChannel = (key) => (key === 'nitro' || key === 'shop1') ? PRODUCT_CHANNELS.nitro : PRODUCT_CHANNELS.frame;
const rankedUsers = () => Object.entries(pointsData)
    .filter(([, r]) => (r.totalSpent || 0) > 0)
    .sort((a, b) => (b[1].totalSpent || 0) - (a[1].totalSpent || 0));
const pendingRewardsOf = (userId) => rewardsData.filter(r => r.userId === userId && r.status === 'pending');

/** ส่งสรุปเข้า DM ลูกค้า (ถ้าปิด DM ก็ข้าม) */
async function sendSummaryDM(data) {
    if (!data.userId) return;
    const user = await client.users.fetch(data.userId).catch(() => null);
    if (!user) return;
    const rewardLine = data.rewards?.length
        ? `🎉 คุณได้รับรางวัลสะสมแต้ม: **${data.rewards.map(r => PRODUCT_LABEL[r]).join(', ')}**\nแคปหน้าจอข้อความนี้ไว้ แล้วเปิดตั๋วใหม่เพื่อรับรางวัลกับแอดมินได้เลยนะคะ`
        : '';
    await user.send({ content: rewardLine || undefined, embeds: [await buildOrderEmbed(data)] }).catch(() => {});
}

function buildLeaderboardEmbed() {
    const medals = ['🥇', '🥈', '🥉'];
    const top = rankedUsers().slice(0, 10);
    const lines = top.length
        // ครอบแต่ละบรรทัดด้วย LRI…PDI (U+2066/U+2069) บังคับทิศซ้าย→ขวา กันชื่อที่เป็นอักษรอาหรับ/ฮีบรู (RTL) ดึงเหรียญและตัวเลขให้เพี้ยนยืดไปมา
        ? top.map(([id, r], i) => `\u2066${medals[i] ?? `**${i + 1}.**`} <@${id}> — **${r.totalSpent}** บาท\u2069`).join('\n')
        : '_ยังไม่มีข้อมูล_';
    return new EmbedBuilder()
        .setColor('#F1C40F')
        .setTitle('🏆 อันดับลูกค้าซื้อบ่อย')
        .setDescription(`${lines}\n\nกดปุ่มด้านล่างเพื่อเช็คอันดับของคุณ`)
        .setFooter({ text: 'อัปเดตเรียลไทม์' })
        .setTimestamp();
}
const buildLeaderboardRow = () => new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('lb_mine').setLabel('เช็คอันดับของฉัน').setEmoji('🔍').setStyle(ButtonStyle.Primary)
);

async function updateLeaderboard() {
    if (!leaderboardData.channelId || !leaderboardData.messageId) return;
    try {
        const ch  = await client.channels.fetch(leaderboardData.channelId);
        const msg = await ch.messages.fetch(leaderboardData.messageId);
        await msg.edit({ embeds: [buildLeaderboardEmbed()], components: [buildLeaderboardRow()], allowedMentions: { parse: [] } });
    } catch (err) {
        console.error('❌ อัปเดตลีดเดอร์บอร์ดไม่สำเร็จ:', err.message);
    }
}

/** ปุ่มส่งรางวัลในห้องตั๋วของลูกค้า (ใส่ได้ 4 แถว แถวละ 5 ปุ่ม) */
function buildRewardRows(userId) {
    const pending = pendingRewardsOf(userId).slice(0, 20);
    const rows = [];
    for (let i = 0; i < pending.length; i += 5) {
        rows.push(new ActionRowBuilder().addComponents(
            ...pending.slice(i, i + 5).map(r => new ButtonBuilder()
                .setCustomId(`reward_sent_${r.id}`).setLabel(`ส่งแล้ว #${r.id}`).setEmoji('✅').setStyle(ButtonStyle.Success))
        ));
    }
    return rows;
}

function buildRewardEmbed(userId) {
    const pending = pendingRewardsOf(userId);
    if (!pending.length) return null;
    const lines = pending.map(r => `• \`#${r.id}\` — ${PRODUCT_LABEL[r.type] ?? r.type}`).join('\n');
    return new EmbedBuilder().setColor('#E91E63').setTitle('🎁 รางวัลสะสมแต้มที่รอรับ')
        .setDescription(`${lines}\n\nแอดมินจะจัดส่งให้ และกดปุ่มด้านล่างเมื่อส่งเรียบร้อยแล้วครับ`);
}

/** ครบ 1 วัน: ลบห้องตั๋ว แล้วส่ง log ไปห้อง LOG_CHANNEL_ID */
async function closeTicket(channelId) {
    const data = activeTicketData[channelId];
    if (!data) return;

    try {
        const chan = await client.channels.fetch(channelId).catch(() => null);
        if (chan) await chan.delete(`ลบตั๋ว #${data.qNum} ครบ 1 วัน`);
        console.log(`🗑️ ลบตั๋ว #${data.qNum} แล้ว`);
    } catch (err) {
        if (err.code !== 10003) { // 10003 = ห้องถูกลบไปแล้ว ถือว่าเสร็จ
            console.error(`❌ ลบตั๋ว ${channelId} ไม่สำเร็จ (เช็คสิทธิ์ Manage Channels):`, err.message);
            scheduleClose(channelId, 5 * 60 * 1000); // ลบไม่ได้ → ลองใหม่อีก 5 นาที
            return;
        }
    }

    if (LOG_CHANNEL_ID) {
        const logCh = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
        if (logCh) await logCh.send({ embeds: [await buildOrderEmbed(data)], allowedMentions: { parse: [] } })
            .catch(err => console.error('❌ ส่ง log ไม่สำเร็จ:', err.message));
    }

    delete activeTicketData[channelId];
    saveTickets();
}

// ── เปลี่ยนชื่อห้องรีวิว: Discord จำกัดการเปลี่ยนชื่อห้อง 2 ครั้ง/10 นาที
//    จึงรวมการเปลี่ยนไว้ทีละครั้ง (เว้นอย่างน้อย 5 นาที) แล้วใช้เลขล่าสุดเสมอ ──
const REVIEW_RENAME_COOLDOWN = 5 * 60 * 1000;
let lastReviewRename  = 0;
let reviewRenameTimer = null;

function scheduleReviewRename() {
    if (reviewRenameTimer) return; // มีคิวรออยู่แล้ว ตอนยิงจะใช้เลขล่าสุดเอง
    const wait = Math.max(0, lastReviewRename + REVIEW_RENAME_COOLDOWN - Date.now());
    reviewRenameTimer = setTimeout(async () => {
        reviewRenameTimer = null;
        lastReviewRename  = Date.now();
        try {
            const ch      = await client.channels.fetch(REVIEW_CHANNEL_ID);
            const newName = buildReviewChannelName(ch.name, reviewCount);
            if (newName !== ch.name) {
                await ch.setName(newName);
                console.log(`✏️ เปลี่ยนชื่อห้องรีวิวเป็น ${newName}`);
            }
        } catch (err) {
            console.error('❌ เปลี่ยนชื่อห้องรีวิวไม่ได้ (เช็ค REVIEW_CHANNEL_ID และสิทธิ์ Manage Channels ของบอท):', err.message);
        }
    }, wait);
}

// ==========================================
// [ 6. Client ]
// ==========================================
// ติดตามว่าลูกค้าถูกเชิญโดยใคร (เพื่อนับยอดพนักงาน) — ต้องเปิด "SERVER MEMBERS INTENT" ใน Discord Developer Portal → Bot
// ถ้ายังไม่ได้เปิด บอทจะขึ้น "Used disallowed intents" ตอนล็อกอิน → เปิดในพอร์ทัล หรือเปลี่ยนเป็น false ชั่วคราว
const ENABLE_INVITE_TRACKING = true;
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent,
        ...(ENABLE_INVITE_TRACKING ? [GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildInvites] : [])
    ]
});

// ── ระบบบูสต์ + หน้าร้านออโต้ (จากบอท SERVERBOOST) ทำงานบน client ตัวเดียวกันนี้ ──
// registerCommands:false = ไม่ลงทะเบียนคำสั่งเอง (กัน guild.commands.set ของระบบตั๋วล้างคำสั่งทิ้ง) — registerGuildCommands() ด้านล่างลงให้ทั้งหมดรอบเดียว
// onTopup = เมื่อลูกค้าเติมเครดิตสำเร็จ ระบบแต้มของตั๋วรับรู้ทันที (แทนการอ่านข้อความ log ของบอทบูสตัวเก่า)
let melodyService = null;
let boostShop     = null;
try {
    melodyService = setupMelodyBoost(client, { registerCommands: false });
    if (melodyService) {
        boostShop = setupCustomerShop(client, melodyService, {
            registerCommands: false,
            onTopup: (info) => handleBoostTopup(info)
        });
    } else {
        console.error('⚠️ ระบบบูสต์ไม่ได้เริ่มทำงาน (ดูสาเหตุด้านบน เช่น ยังไม่ได้ตั้ง MELODY_API_KEY ใน .env) — ระบบตั๋ว/แต้ม/ร้านแลกของยังทำงานตามปกติ');
    }
} catch (err) {
    console.error('❌ เริ่มระบบบูสต์/หน้าร้านไม่สำเร็จ — ระบบตั๋ว/แต้มยังทำงานตามปกติ:', err);
}

// ── ระบบแผงเลือกสินค้าใหม่ที่จะประกาศ (ปุ่ม + เมนูเลือก) ──
// ใส่ ID ห้องใน .env หรือแก้ตรงนี้:  NEW_PRODUCT_PANEL_CHANNEL_ID = ห้องแอดมิน (ที่แผงเลือกเด้ง)  ·  NEW_PRODUCT_ANNOUNCE_CHANNEL_ID = ห้องประกาศจริง
const NEW_PRODUCT_PANEL_CHANNEL_ID    = process.env.NEW_PRODUCT_PANEL_CHANNEL_ID    || '';
const NEW_PRODUCT_ANNOUNCE_CHANNEL_ID = process.env.NEW_PRODUCT_ANNOUNCE_CHANNEL_ID || '';
const NEW_PRODUCT_PING_ROLE_IDS       = ['1554881838382579763'];   // ยศที่แท็กตอนประกาศ (ปุ่ม "แท็กยศ" เปิด/ปิดได้ · ว่าง = ไม่แท็ก)
const NEW_PRODUCT_ORDER_CHANNEL_ID    = '1554881839422906496';     // ปุ่ม "สั่งซื้อกับแอดมิน" → ห้องที่มีแผงเปิดตั๋ว
const newProductAnnouncer = setupNewProductAnnounce(client, {
    panelChannelId:    NEW_PRODUCT_PANEL_CHANNEL_ID,
    announceChannelId: NEW_PRODUCT_ANNOUNCE_CHANNEL_ID,
    pingRoleIds:       NEW_PRODUCT_PING_ROLE_IDS,
    orderChannelId:    NEW_PRODUCT_ORDER_CHANNEL_ID,
    autoChannelIds: [
        { label: 'เช็คเรท · เมลพาส',      id: RATE_MAIL_CHANNEL_ID },
        { label: 'เช็คเรท · ลิงก์ของขวัญ', id: RATE_GIFT_CHANNEL_ID },
    ],
    guildId:   () => client.guilds.cache.first()?.id || '',
    isAdmin:   (member) => !!member?.roles?.cache?.has(ADMIN_ROLE_ID),
    getPrices: (item) => calcSellPrices(item, item.name, item.bundle || 1),
    getImage:  async (item) => {
        if (item.image) return { url: item.image };
        const url = productImageUrl(item);
        if (url) return { url };
        if (item.asset) { const thumb = await makeDecoThumb(item, 0); if (thumb) return thumb; }
        return item.fallbackImage ? { url: item.fallbackImage } : null;
    },
    onChange: () => { try { scheduleBackup(); } catch {} },
});

// ── เช็คร้าน Discord Shop แบบ manual (แอดมินสั่ง /checkshop) — token อยู่ใน .env: DISCORD_USER_TOKEN ──
const shopWatcher = setupShopWatcher({
    onNewProducts: async (items) => {
        if (!NEW_PRODUCT_PANEL_CHANNEL_ID || !NEW_PRODUCT_ANNOUNCE_CHANNEL_ID)
            throw new Error('ยังไม่ได้ตั้ง NEW_PRODUCT_PANEL_CHANNEL_ID / NEW_PRODUCT_ANNOUNCE_CHANNEL_ID');
        await newProductAnnouncer.offer(items);
    },
    notify: async (text) => {
        const ch = NEW_PRODUCT_PANEL_CHANNEL_ID ? await client.channels.fetch(NEW_PRODUCT_PANEL_CHANNEL_ID).catch(() => null) : null;
        if (ch) await ch.send({ content: text, allowedMentions: { parse: [] } });
    },
});

// ── ซิงก์ข้อมูลจริงขึ้นเว็บ (แคตตาล็อกสินค้า + ออเดอร์) ──
const { setupDataSync } = require('./botDataSync');
const dataSync = setupDataSync({
    baseUrl: process.env.WEB_BASE_URL,
    apiKey: process.env.BOT_API_KEY,
    getCatalog: () => loadFrames(),
    getPrices: (item) => calcSellPrices(item, item.name, item.bundle || 1),
});

// ── สะพานรับงานจากเว็บ (job queue): ประกาศคอลแลกชั่น / ทดสอบบอทออนไลน์ / สั่งซิงก์ข้อมูล ──
const { setupWebBridge } = require('./botWebBridge');
const webBridge = setupWebBridge({
    baseUrl: process.env.WEB_BASE_URL,
    apiKey: process.env.BOT_API_KEY,
    handlers: {
        'bot.ping': async () => ({
            pong: true,
            tag: client.user?.tag || '',
            uptimeSec: Math.round(process.uptime()),
        }),
        'announce.collection': async (p = {}) => {
            if (!client.isReady()) throw new Error('บอทเพิ่งเริ่ม ยังไม่พร้อมทำงาน');
            const colKey = String(p.collection || '').trim().toLowerCase();
            if (!colKey) throw new Error('ไม่ได้ระบุชื่อคอลแลกชั่น');
            const all = loadFrames();
            const cols = [...new Set(all.map(f => String(f.collection || '')))];
            const exact = cols.filter(n => n.toLowerCase() === colKey);
            const match = exact.length ? exact : cols.filter(n => n.toLowerCase().includes(colKey));
            const bundles = all.filter(f => f.kind === 'Bundles' && match.includes(String(f.collection || '')))
                .sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
            if (!bundles.length) throw new Error(`ไม่พบบันเดิลในคอลแลกชั่น “${p.collection}”`);
            return await newProductAnnouncer.postCollectionNow(bundles, {
                collection: bundles[0].collection,
                selected: p.selected || [],
                title: p.title || '',
                text: p.text || '',
                ping: p.ping !== false,
            });
        },
        'sync.catalog': async () => await dataSync.pushCatalog(),
        'sync.orders': async () => await dataSync.pushOrders(),
    },
});

client.once(Events.ClientReady, async () => {
    console.log(`✅ ล็อกอินแล้ว: ${client.user.tag}`);
    // โหลดตัว OCR รอไว้ล่วงหน้า (ไม่รอให้เสร็จ) รูปแรกจะได้ไม่ช้า
    try {
        getOcrWorker().then(() => console.log('🔎 OCR พร้อมใช้งาน')).catch(e => console.error('⚠️ โหลด OCR ล่วงหน้าไม่สำเร็จ (ระบบเช็คเรทจะใช้ไม่ได้จนกว่าจะติดตั้ง tesseract.js):', e.message));
    } catch (e) { console.error('⚠️ โหลด OCR ล่วงหน้าไม่สำเร็จ:', e.message); }
    await restoreFromBackupIfNeeded();   // ถ้าโฟลเดอร์ถูกล้างตอน Deploy → ดึงข้อมูลกลับจากห้องสำรอง
    try { dataSync.start(); } catch (e) { console.error('[data-sync] เริ่มไม่สำเร็จ:', e.message); }
    await registerSlashCommands();
    await initInviteTracking();

    // กู้ตัวจับเวลาปิดตั๋วที่ค้างอยู่ (เผื่อบอทรีสตาร์ทระหว่างรอ 10 นาที)
    for (const [channelId, data] of Object.entries(activeTicketData)) {
        if (data.closeAt) scheduleClose(channelId, data.closeAt - Date.now());
    }

    // ซิงค์เลขตั๋วใหม่: ไม่ให้ต่ำกว่าเลขที่เคยใช้ (จาก queue.txt, ตั๋วที่บันทึกไว้ และชื่อห้องที่มีอยู่จริง)
    {
        let maxNo = 0;
        for (const d of Object.values(activeTicketData)) if ((d.qNum ?? 0) > maxNo) maxNo = d.qNum;
        for (const x of salesData) if ((x.ticketNo ?? 0) > maxNo) maxNo = x.ticketNo;   // ตั๋วที่ปิดและลบห้องไปแล้ว ก็ยังอยู่ในสมุดยอดขาย
        for (const ch of client.channels.cache.values()) {
            if (!ch.parentId || ![TICKET_CATEGORY_ID, DONE_CATEGORY_ID].includes(ch.parentId)) continue;
            const m = ch.name.match(/-(\d+)$/);
            if (m) maxNo = Math.max(maxNo, parseInt(m[1], 10));
        }
        if (maxNo + 1 > queueCount) {
            queueCount = maxNo + 1;
            saveQueue();
            console.log(`🔢 ตั้งเลขตั๋วถัดไปเป็น ${queueCount}`);
        }
        if (queueCount < QUEUE_FLOOR_NEXT) queueCount = QUEUE_FLOOR_NEXT;
        saveQueue();                                   // เขียน queue.txt ทับให้ตรงทุกครั้งที่บอทเปิด
        setInterval(ensureQueueFile, 60 * 1000);       // แล้วเช็คซ้ำทุก 1 นาที ไฟล์ไม่หายไม่เพี้ยน
        console.log(`🎫 ตั๋วใบต่อไป = #${queueCount}`);
    }

    // ซิงค์เลขรีวิวจากชื่อห้อง (กันนับใหม่จาก 0 ทับเลขเดิม) + ตรวจว่าบอทเข้าถึงห้องรีวิวได้
    try {
        const ch = await client.channels.fetch(REVIEW_CHANNEL_ID);
        const m  = ch.name.match(/〔(\d+)〕/);
        if (m && parseInt(m[1], 10) > reviewCount) {
            reviewCount = parseInt(m[1], 10);
            saveReviewCount();
        }
        console.log(`⭐ ห้องรีวิว: ${ch.name} | เลขที่นับอยู่: ${reviewCount}`);
    } catch (err) {
        console.error('❌ บอทเข้าถึงห้องรีวิวไม่ได้ — เช็ค REVIEW_CHANNEL_ID ว่าถูกเซิร์ฟเวอร์ และบอทเห็นห้องนี้:', err.message);
    }
});

// ==========================================
// [ 7. Message Handler: นับรีวิว + เช็คเรทจากรูป ]
// ==========================================
client.on('messageCreate', async (message) => {
    if (!message.guild || message.author.bot) return;

    // ── จำรูปที่ลูกค้าส่งหลัง QR ล่าสุด (เป็นสลิปที่น่าจะเป็นของ QR ใบนั้น) ไว้ให้แอดมินเลือกตอนปิดห้อง ──
    {
        const tk = activeTicketData[message.channel.id];
        if (tk?.qrs?.length && tk.userId === message.author.id
            && [...message.attachments.values()].some(a => (a.contentType || '').startsWith('image/'))) {
            const last = tk.qrs[tk.qrs.length - 1];
            if ((last.slips ??= []).length < 6) { last.slips.push(message.url); saveTickets(); }
        }
    }

    // ── ห้องเช็คเรทกรอบรูป: ส่งรูป → อ่านราคาแล้วตอบกลับ ──
    const rateCtx = message.attachments.size ? rateCheckContext(message) : null;
    if (message.attachments.size) console.log(`[เรท] รูปจาก ${message.author.tag} ในห้อง ${message.channel.id} → ${rateCtx ? 'ห้อง:' + rateCtx : 'ข้าม (ไม่ใช่ห้องเช็คเรท / ไม่ใช่ตั๋วของคนนี้ / ไม่มี role แอดมิน)'}`);
    if (rateCtx) {
        handleRateCheck(message, rateCtx).catch(err => console.error('❌ เช็คเรทไม่สำเร็จ:', err));
        return;
    }

    // ── ระบบนับรีวิว ──
    if (message.channel.id === REVIEW_CHANNEL_ID) {
        if (message.member?.roles.cache.has(ADMIN_ROLE_ID)) {
            console.log('ℹ️ ข้อความของแอดมินในห้องรีวิว — ไม่นับ');
        } else {
            reviewCount++;
            saveReviewCount();
            console.log(`⭐ นับรีวิวใหม่ → ${reviewCount}`);
            scheduleReviewRename();

            // กดรีแอคชั่นอัตโนมัติใต้รีวิว (ทีละอัน เรียงตามลำดับ) — พังก็ไม่กระทบการนับ
            for (const emoji of REVIEW_REACTIONS) {
                try {
                    await message.react(String(emoji).trim());
                } catch (err) {
                    console.error(`❌ กดรีแอคชั่น ${emoji} ในห้องรีวิวไม่ได้ (เช็คสิทธิ์ Add Reactions + Read Message History ของบอทในห้องนี้, และอีโมจิถูกต้องไหม):`, err.message);
                    break;
                }
            }
            return;
        }
    }
    // (คำสั่งแอดมินทั้งหมดย้ายไปเป็น slash command แล้ว — ดู handleSlash)
});

// ════════════════════════════════════════════════════════════
//  TICKET FLOW
//
//  create_ticket → สร้างห้องตั๋วทันที ไม่ถามอะไรเลย
//  แอดมินใช้ /qr เพื่อแจ้งยอด+สร้าง QR เมื่อไหร่ก็ได้ ห้องไหนก็ได้
//  ADMIN: btn_work (รับงาน)  |  btn_done (ปิดห้อง — แอดมินหรือเจ้าของตั๋วกดได้)
// ════════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════
//  สรุปยอดขาย / กำไร / โบนัสพนักงาน + ส่งเข้า Google Sheets
//  - ตอนแอดมินกดปิดตั๋ว บอทจะบันทึกยอดขาย (วันที่ สินค้า ราคา ต้นทุน) แล้วส่งเข้าชีตอัตโนมัติ
//  - เช็คว่าลูกค้าถูกเชิญโดยใคร ถ้าเป็นพนักงานในรายการ EMPLOYEES จะนับยอด + โบนัสให้
// ════════════════════════════════════════════════════════════
const SALES_FILE   = './sales.json';
const INVITES_FILE = './invites.json';

// พนักงานที่ได้โบนัส: นับเฉพาะลูกค้าที่ "ถูกเชิญโดยคนนี้"
// ใส่ userId จะแม่นกว่า (ชื่อเปลี่ยนได้) — ถ้าเว้นว่าง บอทจะจับจากชื่อที่แสดง / ชื่อผู้ใช้ / ชื่อเล่นในเซิร์ฟเวอร์
const EMPLOYEES = [
    { name: 'NPC (Tablet)', userId: '' }
];

// ส่วนของพนักงาน = % ของ "กำไร" จากลูกค้าที่พนักงานเชิญ — คิดและจ่ายตอนสิ้นเดือน (นับตามเวลาไทย วันที่ 1 – สิ้นเดือน)
// % ขึ้นตาม "ความขยัน" = จำนวนออเดอร์ของลูกค้าที่ตัวเองเชิญในเดือนนั้น โดย 40% คือเพดาน (ขยันสุด พนักงาน 40% / ร้าน 60%)
// ⚠️ ขั้น 20% และ 30% เป็นค่าทดลอง ปรับตัวเลขได้เอง (minOrders = จำนวนออเดอร์ขั้นต่ำต่อเดือน)
const BONUS_TIERS = [
    { minOrders: 0,  pct: 20 },
    { minOrders: 20, pct: 30 },
    { minOrders: 40, pct: 40 }
];

// เรทต้นทุน: ใส่ทีหลังได้ ถ้าไม่ตรงกับรายการไหน (หรือกรอกต้นทุนในกล่องปิดตั๋ว) บอทจะบันทึกว่า "ยังไม่มีต้นทุน"
//   { price: 55, cost: 34.07 }            จับจากราคาขาย
//   { name: 'กรอบ', cost: 30 }             จับจากชื่อสินค้าที่มีคำนี้
//   { name: 'กรอบ', price: 55, cost: 34 }  ต้องตรงทั้งคู่
const COST_RATES = [
    // { price: 55, cost: 34.07 },
];

const SALES_LOG_CHANNEL_ID = LOG_CHANNEL_ID;   // ห้องที่บอทส่งสรุปตอนปิดตั๋ว (ควรเป็นห้องที่เห็นเฉพาะแอดมิน)
const SHEET_WEBHOOK_URL    = process.env.SHEET_WEBHOOK_URL || '';      // ลิงก์ Web app ของ Apps Script (ใส่ในไฟล์ .env)
const SHEET_WEBHOOK_SECRET = process.env.SHEET_WEBHOOK_SECRET || '';   // รหัสลับ ต้องตรงกับในสคริปต์ชีต

function loadJson(file, fallback) {
    try { if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (err) { console.error(`❌ อ่าน ${file} ไม่ได้:`, err.message); }
    return fallback;
}
let salesData  = loadJson(SALES_FILE, []);     // [{ key, ticketNo, ts, orderNo, userId, productName, price, cost, employee, inviterId }]
let inviteData = loadJson(INVITES_FILE, {});   // { customerId: { inviterId, names[], code, at, manual } }
const saveSales   = () => writeAtomic(SALES_FILE,   JSON.stringify(salesData,  null, 2));
const saveInvites = () => writeAtomic(INVITES_FILE, JSON.stringify(inviteData, null, 2));

// ── ซิงค์ชีต: บอทซิงค์เองทุกวันตามเวลานี้ (เวลาไทย) และส่ง "เฉพาะรายการใหม่ที่ยังไม่เคยซิงค์" ──
//   รายการที่ส่งเข้าชีตแล้วจะถูกติด synced=true ใน sales.json → รอบต่อไปข้ามเลย ไม่คิด ไม่ส่งซ้ำ บอทไม่หน่วง
//   จะส่งซ้ำก็ต่อเมื่อรายการนั้น "ถูกแก้จริง" (เช่น /setcost เปลี่ยนต้นทุน) หรือสั่ง /syncsheet all:True เอง
const SHEET_SYNC_FILE     = './sheet_sync.json';
const SHEET_SYNC_TIME     = '22:50';   // HH:MM เวลาไทย
const SHEET_SYNC_ON_CLOSE = false;     // true = ส่งเข้าชีตทันทีตอนปิดตั๋วด้วย / false = รอซิงค์รอบ 22:50 อย่างเดียว
const loadSheetState = () => {
    const st = { lastAutoDay: null, retryAt: 0, failNotified: null, pendingDeletes: [], ...loadJson(SHEET_SYNC_FILE, {}) };
    if (!Array.isArray(st.pendingDeletes)) st.pendingDeletes = [];
    return st;
};
let sheetState = loadSheetState();   // pendingDeletes = รายการที่เคยอยู่ในชีตแล้วถูกยกเลิก รอลบตอนซิงค์รอบถัดไป
const saveSheetState = () => writeAtomic(SHEET_SYNC_FILE, JSON.stringify(sheetState, null, 2));

/** ลายเซ็นของข้อมูลที่ส่งเข้าชีต — เหมือนเดิม = ไม่ต้องส่งซ้ำ */
function sheetSig(x) { return [x.ts, x.productName ?? '', x.price ?? '', x.cost ?? '', x.employee ?? ''].join('|'); }

/** ยอดเก่าที่มีอยู่ก่อนมีระบบนี้ (ไม่มีช่อง synced) = ส่งเข้าชีตไปแล้ว → นับว่า synced ไม่ต้องส่งใหม่ */
function migrateSalesSynced() {
    let n = 0;
    for (const x of salesData) if (x.synced === undefined) { x.synced = true; x.syncedAt = x.syncedAt ?? Date.now(); n++; }
    if (n) { try { saveSales(); } catch { /* ไม่เป็นไร */ } console.log(`📗 ยอดเก่า ${n} รายการ ถือว่าอยู่ในชีตแล้ว (ไม่ส่งซ้ำ)`); }
}
migrateSalesSynced();

// ── วันที่ (เวลาไทย) ──
const bkkYMD = (ts) => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });   // yyyy-mm-dd
function weekStartYMD(ymd) {   // วันจันทร์ของสัปดาห์นั้น
    const d = new Date(ymd + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
}
const fmtThaiDate = (ymd) => { const [, m, d] = ymd.split('-'); return `${d}/${m}`; };
const baht = (n) => Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 });

// ── กำไร / โบนัส ──
const profitOf = (s) => (s.cost == null ? null : s.price - s.cost);
function tierPct(orders) {
    let pct = 0;
    for (const t of [...BONUS_TIERS].sort((a, b) => a.minOrders - b.minOrders)) if (orders >= t.minOrders) pct = t.pct;
    return pct;
}
const monthKeyOf = (ts) => bkkYMD(ts).slice(0, 7);   // yyyy-mm
const monthOrdersOf = (empName, mk) =>
    salesData.filter(s => s.employee === empName && monthKeyOf(s.ts) === mk).length;
const prevMonthKey = (mk) => { const [y, m] = mk.split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); };
const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const monthLabel = (mk) => { const [y, m] = mk.split('-'); return `${THAI_MONTHS[Number(m) - 1]} ${y}`; };

function summarize(list) {
    let revenue = 0, cost = 0, profit = 0, missing = 0;
    for (const s of list) {
        revenue += s.price;
        if (s.cost == null) missing++; else { cost += s.cost; profit += s.price - s.cost; }
    }
    return { count: list.length, revenue, cost, profit, missing };
}
/** ยอด + โบนัสของพนักงาน: โบนัสแต่ละรายการ = กำไร × อัตราของเดือนที่รายการนั้นอยู่ (อัตราดูจากจำนวนออเดอร์ทั้งเดือน) */
function employeeStats(empName, list) {
    const mine = list.filter(s => s.employee === empName);
    let profit = 0, bonus = 0, missing = 0;
    for (const s of mine) {
        const p = profitOf(s);
        if (p == null) { missing++; continue; }
        profit += p;
        bonus  += p * tierPct(monthOrdersOf(empName, monthKeyOf(s.ts))) / 100;
    }
    return { count: mine.length, profit, bonus, missing };
}

function lookupCost(productName, price) {
    const name = String(productName || '').toLowerCase();
    for (const r of COST_RATES) {
        if (r.price == null && !r.name) continue;
        const okPrice = r.price == null || Number(r.price) === Number(price);
        const okName  = !r.name || name.includes(String(r.name).toLowerCase());
        if (okPrice && okName) return Number(r.cost);
    }
    return null;
}

// ── ติดตามว่าลูกค้าถูกเชิญโดยใคร (เทียบจำนวนครั้งที่ลิงก์เชิญถูกใช้ ก่อน/หลังมีคนเข้า) ──
const inviteCache = new Map();   // guildId → Map(code → { uses, maxUses, inviterId })
const snapInvites = (list) => new Map(list.map(i => [i.code, { uses: i.uses ?? 0, maxUses: i.maxUses ?? 0, inviterId: i.inviter?.id ?? null }]));

async function cacheGuildInvites(guild) {
    try {
        inviteCache.set(guild.id, snapInvites([...(await guild.invites.fetch()).values()]));
        return true;
    } catch (err) {
        console.error(`⚠️ ดึงลิงก์เชิญของ ${guild.name} ไม่ได้ (บอทต้องมีสิทธิ์ Manage Server):`, err.message);
        return false;
    }
}
async function initInviteTracking() {
    if (!ENABLE_INVITE_TRACKING) return;
    for (const g of client.guilds.cache.values()) await cacheGuildInvites(g);
    console.log('✅ เริ่มติดตามลิงก์เชิญแล้ว');
}

async function namesOf(guild, userId) {
    const names = new Set();
    const m = await guild.members.fetch(userId).catch(() => null);
    if (m) {
        names.add(m.displayName); names.add(m.user.username);
        if (m.user.globalName) names.add(m.user.globalName);
    } else {
        const u = await client.users.fetch(userId).catch(() => null);
        if (u) { names.add(u.username); if (u.globalName) names.add(u.globalName); }
    }
    return [...names].filter(Boolean);
}
async function rememberInviter(guild, memberId, inviterId, code = '', manual = false) {
    inviteData[memberId] = { inviterId, names: await namesOf(guild, inviterId), code, at: Date.now(), manual };
    saveInvites();
}

client.on(Events.GuildCreate,  (guild) => { if (ENABLE_INVITE_TRACKING) cacheGuildInvites(guild); });
client.on(Events.InviteCreate, (invite) => {
    if (!ENABLE_INVITE_TRACKING || !invite.guild) return;
    const map = inviteCache.get(invite.guild.id) ?? new Map();
    map.set(invite.code, { uses: invite.uses ?? 0, maxUses: invite.maxUses ?? 0, inviterId: invite.inviter?.id ?? null });
    inviteCache.set(invite.guild.id, map);
});
// ลิงก์ที่หมดอายุ/ถูกลบ เก็บไว้ในแคชต่อ — เผื่อเป็นลิงก์ใช้ครั้งเดียวที่เพิ่งถูกใช้เป็นคนสุดท้าย

client.on(Events.GuildMemberAdd, async (member) => {
    if (!ENABLE_INVITE_TRACKING || member.user.bot) return;
    try {
        const before = inviteCache.get(member.guild.id) ?? new Map();
        const fresh  = snapInvites([...(await member.guild.invites.fetch()).values()]);
        let used = null;
        for (const [code, now] of fresh) {
            if ((before.get(code)?.uses ?? 0) < now.uses) { used = { code, inviterId: now.inviterId }; break; }
        }
        if (!used) for (const [code, old] of before) {   // ลิงก์ที่หายไปเพราะใช้ครบจำนวนแล้ว
            if (!fresh.has(code) && old.maxUses && old.uses + 1 >= old.maxUses) { used = { code, inviterId: old.inviterId }; break; }
        }
        inviteCache.set(member.guild.id, fresh);
        if (used?.inviterId) await rememberInviter(member.guild, member.id, used.inviterId, used.code);
    } catch (err) {
        console.error('⚠️ เช็คคนเชิญไม่สำเร็จ:', err.message);
    }
});

/** ลูกค้าคนนี้ถูกเชิญโดยพนักงานคนไหนในรายการ EMPLOYEES (ไม่ใช่ = null) */
async function resolveEmployee(guild, customerId) {
    const info = inviteData[customerId];
    if (!info) return null;
    const norm  = (s) => String(s || '').trim().toLowerCase();
    const names = new Set([...(info.names || []), ...(await namesOf(guild, info.inviterId))].map(norm));
    return EMPLOYEES.find(e => e.userId ? e.userId === info.inviterId : names.has(norm(e.name))) ?? null;
}

// ── ส่งเข้า Google Sheets (ผ่าน Apps Script) ──
async function syncSheet(action, e) {
    if (!SHEET_WEBHOOK_URL) return { ok: false, msg: 'ยังไม่ได้ตั้ง SHEET_WEBHOOK_URL' };
    const ctrl  = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
        const res = await fetch(SHEET_WEBHOOK_URL, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
            body: JSON.stringify({
                secret: SHEET_WEBHOOK_SECRET, action, key: e.key,
                date: e.ts ? bkkYMD(e.ts) : '', product: e.productName ?? '', price: e.price ?? '',
                cost: e.cost ?? '', employee: e.employee ?? ''
            })
        });
        const txt = await res.text();
        let j = null; try { j = JSON.parse(txt); } catch { /* ไม่ใช่ JSON */ }
        if (j?.ok) { console.log(`📤 ส่งเข้าชีตแล้ว (${action} ${e.key})`); return { ok: true }; }
        const msg = j?.error ? `สคริปต์ตอบว่า: ${j.error}`
            : /<html|<!doctype/i.test(txt) ? 'ได้หน้าเว็บแทนผลลัพธ์ → ลิงก์ผิด / สิทธิ์ไม่ใช่ "ทุกคน" / ยังไม่ได้ Deploy เวอร์ชันล่าสุด'
            : `HTTP ${res.status}`;
        console.error('⚠️ ส่งข้อมูลเข้าชีตไม่สำเร็จ:', msg);
        return { ok: false, msg };
    } catch (err) {
        console.error('⚠️ ส่งข้อมูลเข้าชีตไม่สำเร็จ:', err.message);
        return { ok: false, msg: err.message };
    } finally { clearTimeout(timer); }
}

/** ส่งรายการเดียวทันที (ใช้เมื่อเปิด SHEET_SYNC_ON_CLOSE) */
async function syncOne(entry) {
    const snap = { ...entry };
    const r = await syncSheet('upsert', snap);
    if (r.ok && sheetSig(snap) === sheetSig(entry)) { entry.synced = true; entry.syncedAt = Date.now(); try { saveSales(); } catch { /* ไม่เป็นไร */ } }
    return r;
}

// ── ออเดอร์เกม (ROV / Free Fire / Roblox) → ส่งเข้าชีตก่อนปิดห้อง ticket ──
// uidShop.js / robuxShop.js เรียกผ่าน sheetBridge.js แล้ว "รอผล" ก่อนลบห้อง
// ถ้าซิงค์ไม่ผ่าน = ห้อง ticket เปิดค้างไว้ ไม่ลบ (กันข้อมูลหลุดชีต)
async function syncGameOrderToSheet(info = {}) {
    if (!SHEET_WEBHOOK_URL) return { ok: false, msg: 'ยังไม่ได้ตั้ง SHEET_WEBHOOK_URL ใน .env' };
    if (!info.orderId) return { ok: false, msg: 'ไม่มีรหัสออเดอร์' };
    const action = info.action === 'delete' ? 'delete' : 'upsert';
    const entry = {
        key: `G${info.orderId}`,
        ts: Date.now(),
        productName: String(info.productName || 'ออเดอร์เกม').slice(0, 190),
        price: info.price ?? '',
        cost: info.cost ?? '',
        employee: info.employee ?? ''
    };
    const r = await syncSheet(action, entry);
    if (r.ok) console.log(`📤 ออเดอร์เกม ${info.orderId} ส่งเข้าชีตแล้ว (${action})`);
    return r;
}
setGameOrderSync(syncGameOrderToSheet);

/**
 * ซิงค์ชีต: ส่งเฉพาะรายการที่ synced=false + รายการที่ต้องลบ (all=true = ส่งทุกรายการใหม่ ใช้เฉพาะสั่งมือ)
 * ส่งสำเร็จแล้วติด synced=true ทันที รอบหน้าไม่แตะอีก / ล้มติดกัน 3 ครั้ง (ชีตล่ม/ลิงก์ผิด) หยุดเลย ไม่วนจนบอทหน่วง
 */
let sheetSyncRunning = false;
async function runSheetSync({ all = false } = {}) {
    if (!SHEET_WEBHOOK_URL) return { ok: false, sent: 0, failed: 0, total: 0, msg: 'ยังไม่ได้ตั้ง SHEET_WEBHOOK_URL' };
    if (sheetSyncRunning)   return { ok: false, busy: true, sent: 0, failed: 0, total: 0, msg: 'กำลังซิงค์อยู่' };
    sheetSyncRunning = true;
    const todo  = salesData.filter(x => all || !x.synced);
    const dels  = [...sheetState.pendingDeletes];
    const total = todo.length + dels.length;
    let sent = 0, failed = 0, streak = 0, firstErr = '';
    try {
        for (const d of dels) {
            if (streak >= 3) break;
            const r = await syncSheet('delete', d);
            if (r.ok) { sent++; streak = 0; sheetState.pendingDeletes = sheetState.pendingDeletes.filter(x => x.key !== d.key); }
            else      { failed++; streak++; if (!firstErr) firstErr = r.msg; }
        }
        for (const sale of todo) {
            if (streak >= 3) break;
            const snap = { ...sale };
            const r = await syncSheet('upsert', snap);
            if (r.ok) {
                sent++; streak = 0;
                if (sheetSig(snap) === sheetSig(sale)) { sale.synced = true; sale.syncedAt = Date.now(); }   // ถ้าระหว่างส่งถูกแก้ซ้ำ ปล่อยไว้ส่งรอบหน้า
            } else { failed++; streak++; if (!firstErr) firstErr = r.msg; }
        }
    } finally {
        sheetSyncRunning = false;
        try { saveSales(); saveSheetState(); } catch (err) { console.error('⚠️ บันทึกสถานะซิงค์ไม่สำเร็จ:', err.message); }
    }
    const skipped = total - sent - failed;
    return { ok: failed === 0 && skipped === 0, sent, failed, total, msg: firstErr || (skipped ? 'ล้มติดกันหลายครั้งจึงหยุด' : '') };
}

/** เช็คทุกนาที: ถึงเวลา SHEET_SYNC_TIME ของวัน (เวลาไทย) และวันนั้นยังไม่เคยซิงค์ → ซิงค์ 1 ครั้ง (บอทดับช่วงนั้นก็ซิงค์ชดเชยตอนเปิดใหม่) */
async function checkDailySheetSync() {
    if (!SHEET_WEBHOOK_URL) return;
    const now     = Date.now();
    const hm      = new Date(now).toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
    const slotDay = hm >= SHEET_SYNC_TIME ? bkkYMD(now) : bkkYMD(now - 24 * 60 * 60 * 1000);   // รอบล่าสุดที่ "ควรซิงค์แล้ว"
    if (!sheetState.lastAutoDay) { sheetState.lastAutoDay = slotDay; saveSheetState(); return; }  // ครั้งแรก: ตั้งจุดเริ่ม ไม่ส่งย้อนหลัง
    if (sheetState.lastAutoDay >= slotDay || now < (sheetState.retryAt || 0)) return;

    const pending = salesData.filter(x => !x.synced).length + sheetState.pendingDeletes.length;
    if (!pending) { sheetState.lastAutoDay = slotDay; sheetState.retryAt = 0; saveSheetState(); return; }   // ไม่มีอะไรใหม่ = ข้ามเงียบๆ ไม่ต้องคิด

    const r = await runSheetSync();
    if (r.busy) return;
    if (r.ok) {
        sheetState.lastAutoDay = slotDay; sheetState.retryAt = 0; saveSheetState();
        console.log(`📤 ซิงค์ชีตอัตโนมัติรอบ ${SHEET_SYNC_TIME} แล้ว: ส่ง ${r.sent} รายการ`);
        await noteToSalesLog(`📤 ซิงค์ชีตอัตโนมัติรอบ ${SHEET_SYNC_TIME} เรียบร้อย — ส่งรายการใหม่ **${r.sent}** รายการ (รายการเก่าที่ส่งแล้วไม่ถูกส่งซ้ำ)`);
    } else {
        sheetState.retryAt = now + 30 * 60 * 1000;   // ลองใหม่อีกครั้งใน 30 นาที
        saveSheetState();
        console.error(`⚠️ ซิงค์ชีตอัตโนมัติไม่สำเร็จ (ส่งได้ ${r.sent}/${r.total}): ${r.msg}`);
        if (sheetState.failNotified !== slotDay) {
            sheetState.failNotified = slotDay; saveSheetState();
            await noteToSalesLog(`⚠️ ซิงค์ชีตอัตโนมัติรอบ ${SHEET_SYNC_TIME} ไม่สำเร็จ (ส่งได้ ${r.sent}/${r.total}) — ${r.msg}\nบอทจะลองใหม่เองใน 30 นาที หรือสั่ง \`/syncsheet\` เอง`);
        }
    }
}

async function noteToSalesLog(text) {
    if (!SALES_LOG_CHANNEL_ID) return;
    const ch = await client.channels.fetch(SALES_LOG_CHANNEL_ID).catch(() => null);
    if (ch) await ch.send({ content: text, allowedMentions: { parse: [] } }).catch(() => {});
}

// ── บันทึก / ลบยอดขาย (เรียกตอนปิดตั๋ว / ยกเลิก / undo) ──
async function recordSale(channel, data, snap, costInput) {
    if (!(snap.price > 0)) {   // ไม่มียอดจาก QR = ไม่นับเป็นยอดขาย (แต่แจ้งแอดมิน ไม่เงียบ)
        console.log(`ℹ️ ตั๋ว #${data.qNum} ไม่ได้บันทึกยอดขาย: ไม่มียอดจาก QR`);
        await noteToSalesLog(`⚠️ ตั๋ว #${data.qNum} ปิดแล้วแต่ **ไม่ได้บันทึกยอดขาย** เพราะไม่มียอดจาก QR — ครั้งหน้าใช้ \`/qr\` แจ้งยอดในห้องตั๋วก่อนกดปิด`);
        return;
    }
    const key = `C${channel.id}`;   // ไอดีห้องตั๋ว = ไม่ซ้ำตลอดกาล (เลขตั๋วอาจซ้ำหลังคิวถูกรีเซ็ต)
    const idx = salesData.findIndex(s => s.key === key);
    const old = idx >= 0 ? salesData[idx] : null;
    const emp = await resolveEmployee(channel.guild, data.userId).catch(() => null);
    const cost = costInput ?? old?.cost ?? lookupCost(snap.productName, snap.price);
    const entry = {
        key, ticketNo: data.qNum, ts: old?.ts ?? Date.now(), orderNo: snap.orderNo, userId: data.userId ?? null,
        productType: snap.productType, productName: snap.productName, price: snap.price,
        cost: cost ?? null, employee: emp?.name ?? null, inviterId: inviteData[data.userId]?.inviterId ?? null
    };
    // ข้อมูลเหมือนเดิมทุกอย่าง (เช่น ปิดซ้ำแต่ไม่มีอะไรเปลี่ยน) และเคยส่งแล้ว = ไม่ต้องส่งซ้ำ / รายการใหม่หรือมีการแก้ = รอซิงค์รอบ 22:50
    entry.synced = !!old?.synced && sheetSig(old) === sheetSig(entry);
    if (entry.synced) entry.syncedAt = old.syncedAt;
    if (idx >= 0) salesData[idx] = entry; else salesData.push(entry);
    saveSales();
    if (sheetState.pendingDeletes.some(d => d.key === key)) { sheetState.pendingDeletes = sheetState.pendingDeletes.filter(d => d.key !== key); saveSheetState(); }
    if (SHEET_SYNC_ON_CLOSE && !entry.synced) syncOne(entry);   // ไม่รอผล — ชีตช้า/พังก็ไม่กระทบการปิดตั๋ว
    await postSaleLog(entry);
}
async function removeSale(key) {
    const idx = salesData.findIndex(s => s.key === key);
    if (idx < 0) return;
    const [gone] = salesData.splice(idx, 1);
    saveSales();
    if (gone.synced || sheetSyncRunning) {   // เคยอยู่ในชีตแล้ว → รอลบออกตอนซิงค์รอบถัดไป (ถ้ายังไม่เคยส่ง ไม่ต้องทำอะไร)
        if (!sheetState.pendingDeletes.some(d => d.key === gone.key))
            sheetState.pendingDeletes.push({ key: gone.key, ts: gone.ts, productName: gone.productName, price: gone.price, cost: gone.cost, employee: gone.employee });
        saveSheetState();
        if (SHEET_SYNC_ON_CLOSE) runSheetSync().catch(() => {});
    }
}

/** สรุปทั้งเดือน: ร้านทั้งหมด + โบนัสพนักงาน + ส่วนของร้านหลังหักโบนัส */
function buildMonthEmbed(mk, { final = false } = {}) {
    const list  = salesData.filter(x => monthKeyOf(x.ts) === mk);
    const embed = new EmbedBuilder().setColor('#2ECC71')
        .setTitle(`📊 สรุปยอดเดือน ${monthLabel(mk)}${final ? ' (ปิดเดือน)' : ' (สะสมถึงตอนนี้)'}`);
    if (!list.length) return embed.setDescription('ไม่มียอดขายในเดือนนี้');

    const shop = summarize(list);
    embed.addFields({
        name: '🏪 ร้านทั้งหมด',
        value: `ออเดอร์ ${shop.count}\nยอดขาย **${baht(shop.revenue)}**\nต้นทุน ${baht(shop.cost)}\nกำไร **${baht(shop.profit)}**` +
               (shop.missing ? `\n⚠️ ${shop.missing} รายการยังไม่มีต้นทุน (ยังไม่นับในกำไร) → \`/setcost\`` : '')
    });
    let bonusTotal = 0;
    for (const emp of EMPLOYEES) {
        const st = employeeStats(emp.name, list);
        bonusTotal += st.bonus;
        embed.addFields({
            name: `💼 ${emp.name}`,
            value: `ออเดอร์จากลูกค้าที่เชิญ ${st.count} · กำไร ${baht(st.profit)}\nอัตราโบนัส ${tierPct(st.count)}%\n**โบนัส ${baht(st.bonus)} บาท**` +
                   (st.missing ? `\n⚠️ ${st.missing} รายการยังไม่มีต้นทุน` : '')
        });
    }
    embed.addFields({ name: '💰 ส่วนของร้านหลังหักโบนัส', value: `**${baht(shop.profit - bonusTotal)}** บาท` });
    if (final) embed.setFooter({ text: 'ถ้ามีรายการ ⚠️ ยังไม่มีต้นทุน ให้ /setcost แล้วดู /summary period:เดือนที่แล้ว อีกครั้งก่อนจ่าย' });
    return embed;
}

// ── ปิดเดือนอัตโนมัติ: พอขึ้นเดือนใหม่ (เวลาไทย) บอทส่งสรุปโบนัสของเดือนที่แล้วเข้าห้อง log ──
const MONTHLY_FILE = './monthly_report.json';
let monthlyState = loadJson(MONTHLY_FILE, { last: null });   // last = เดือนล่าสุดที่ส่งสรุปไปแล้ว
async function checkMonthlyReport() {
    const prev = prevMonthKey(monthKeyOf(Date.now()));
    if (!monthlyState.last) { monthlyState.last = prev; writeAtomic(MONTHLY_FILE, JSON.stringify(monthlyState)); return; }   // ครั้งแรก: ตั้งจุดเริ่ม ไม่ส่งย้อนหลัง
    if (monthlyState.last >= prev || !SALES_LOG_CHANNEL_ID) return;
    const ch = await client.channels.fetch(SALES_LOG_CHANNEL_ID).catch(() => null);
    if (!ch) return;
    await ch.send({ content: '🧾 **ปิดเดือน — สรุปโบนัสพนักงาน**', embeds: [buildMonthEmbed(prev, { final: true })], allowedMentions: { parse: [] } });
    monthlyState.last = prev;
    writeAtomic(MONTHLY_FILE, JSON.stringify(monthlyState));
}
// ── รายงานสรุปประจำวัน: ส่งเข้าห้อง DAILY_REPORT_CHANNEL_ID ทุกวันเวลา 22:00 (เวลาไทย) ──
const DAILY_REPORT_CHANNEL_ID = '1577262511114293338';
const DAILY_REPORT_TIME = '22:00';
const DAILY_REPORT_FILE = './daily_report.json';
let dailyReportState = { lastDay: null, ...loadJson(DAILY_REPORT_FILE, {}) };
const saveDailyReportState = () => { try { writeAtomic(DAILY_REPORT_FILE, JSON.stringify(dailyReportState, null, 2)); } catch (err) { console.error('⚠️ บันทึก daily_report.json ไม่สำเร็จ:', err.message); } };

/** อ่านข้อมูลกระเป๋า/ออเดอร์ค้างจากไฟล์ ณ ตอนสร้างรายงาน (ไม่แก้ไฟล์) */
function collectDailyStats(day) {
    const list = (salesData || []).filter(s => bkkYMD(s.ts) === day);
    const shop = summarize(list);
    const products = {};
    for (const s of list) {
        const k = s.productName || 'ไม่ระบุ';
        if (!products[k]) products[k] = { count: 0, revenue: 0 };
        products[k].count++;
        products[k].revenue += Number(s.price || 0);
    }
    const topProducts = Object.entries(products).sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 5);

    const walletFile = (process.env.CUSTOMER_WALLET_FILE || '').trim() || './customer_wallet.json';
    const w = loadJson(walletFile, {});
    const txLog = Array.isArray(w.txLog) ? w.txLog : [];
    const todayTx = txLog.filter(t => t && bkkYMD(t.at) === day);
    const credits = todayTx.filter(t => t.type === 'credit');
    const topupTotal = credits.reduce((a, t) => a + Number(t.amount || 0), 0);
    const sources = {};
    for (const c of credits) {
        const k = TOPUP_SOURCE_TEXT[c.source] || c.source || 'อื่นๆ';
        sources[k] = (sources[k] || 0) + Number(c.amount || 0);
    }
    const debits = todayTx.filter(t => t.type === 'debit');
    const spentTotal = debits.reduce((a, t) => a + Number(t.amount || 0), 0);

    const openBoostOrders = w.orders && typeof w.orders === 'object' ? Object.values(w.orders) : [];
    const inflight = w.inflight && typeof w.inflight === 'object' ? Object.values(w.inflight) : [];
    const closedStatus = new Set(['completed', 'partial', 'failed', 'refunded', 'cancelled', 'canceled', 'done', 'closed']);
    const countOpenOrders = (file) => {
        const raw = loadJson(file, {});
        const arr = Array.isArray(raw) ? raw : Object.values(raw?.orders && typeof raw.orders === 'object' ? raw.orders : raw || {});
        return arr.filter(o => o && typeof o === 'object' && !closedStatus.has(String(o.status || '').toLowerCase())).length;
    };
    const gamePending = [
        ['ROV', countOpenOrders((process.env.ROV_ORDERS_FILE || '').trim() || './rov_orders.json')],
        ['Free Fire', countOpenOrders((process.env.FF_ORDERS_FILE || '').trim() || './ff_orders.json')],
        ['Roblox', countOpenOrders((process.env.ROBUX_ORDERS_FILE || '').trim() || './robux_orders.json')],
    ];
    const melodyPending = countOpenOrders((process.env.MELODY_ORDERS_FILE || '').trim() || './melody_orders.json');

    return { shop, topProducts, topupTotal, topupCount: credits.length, sources, spentTotal, spentCount: debits.length, openBoostOrders: openBoostOrders.length, inflight: inflight.length, gamePending, melodyPending };
}

function buildDailyEmbed(day) {
    const st = collectDailyStats(day);
    const embed = new EmbedBuilder()
        .setColor('#3498DB')
        .setTitle(`📊 รายงานสรุปประจำวัน ${fmtThaiDate(day)}`)
        .setTimestamp();
    const shopLines = [
        `ออเดอร์: **${st.shop.count}**`,
        `ยอดขาย: **${baht(st.shop.revenue)}** บาท`,
        `ต้นทุน: ${baht(st.shop.cost)} บาท`,
        `กำไร: **${baht(st.shop.profit)}** บาท`,
    ];
    if (st.shop.missing) shopLines.push(`⚠️ ${st.shop.missing} รายการยังไม่มีต้นทุน (ไม่ถูกนับในกำไร)`);
    if (st.topProducts.length) shopLines.push('', 'สินค้าขายดี:');
    for (const [name, v] of st.topProducts) shopLines.push(`• ${String(name).slice(0, 60)} — ${v.count} ออเดอร์ (${baht(v.revenue)} บาท)`);
    embed.addFields({ name: '🧾 ยอดขายจากตั๋ว', value: shopLines.join('\n') });

    const srcLines = Object.entries(st.sources).map(([k, v]) => `• ${k}: ${baht(v)} บาท`);
    embed.addFields({
        name: '💳 เติมเครดิตวันนี้',
        value: `ยอดเติม: **${baht(st.topupTotal)}** บาท (${st.topupCount} รายการ)` + (srcLines.length ? `\n${srcLines.join('\n')}` : ''),
    });
    embed.addFields({
        name: '🎮 ใช้เครดิตวันนี้',
        value: `ยอดใช้: **${baht(st.spentTotal)}** บาท (${st.spentCount} รายการ)`,
    });

    const pendingLines = [
        `ออเดอร์บูสต์รอปิด: **${st.openBoostOrders}**`,
        `ออเดอร์บูสต์ในระบบ (melody): **${st.melodyPending}**`,
        `งานเติมเกมค้าง: ${st.gamePending.map(([k, n]) => `${k} ${n}`).join(' · ')}`,
        `เติมเครดิตค้างตรวจ: **${st.inflight}**`,
    ];
    embed.addFields({ name: '⏳ งานค้าง', value: pendingLines.join('\n') });
    if (!st.shop.count) embed.setDescription('วันนี้ยังไม่มียอดขายจากตั๋ว');
    return embed;
}

/** เช็คทุกนาที: ถึง 22:00 ของวัน (เวลาไทย) และวันนั้นยังไม่เคยส่ง → ส่ง 1 ครั้ง */
async function checkDailyReport() {
    const now = Date.now();
    const hm = new Date(now).toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
    const slotDay = hm >= DAILY_REPORT_TIME ? bkkYMD(now) : bkkYMD(now - 24 * 60 * 60 * 1000);
    if (!dailyReportState.lastDay) {
        // ครั้งแรก: ถ้าตอนนี้ผ่าน 22:00 แล้วให้ส่งของวันนี้เลย / ก่อน 22:00 ตั้งจุดเริ่มแล้วรอส่งตอน 22:00
        dailyReportState.lastDay = hm >= DAILY_REPORT_TIME ? bkkYMD(now - 24 * 60 * 60 * 1000) : slotDay;
        saveDailyReportState();
    }
    if (dailyReportState.lastDay >= slotDay) return;
    const ch = await client.channels.fetch(DAILY_REPORT_CHANNEL_ID).catch(() => null);
    if (!ch) { console.error(`⚠️ ส่งรายงานประจำวันไม่ได้: หาห้อง ${DAILY_REPORT_CHANNEL_ID} ไม่เจอ`); return; }
    await ch.send({ embeds: [buildDailyEmbed(slotDay)], allowedMentions: { parse: [] } });
    dailyReportState.lastDay = slotDay;
    saveDailyReportState();
    console.log(`📊 ส่งรายงานสรุปประจำวัน ${slotDay} เข้าห้อง ${DAILY_REPORT_CHANNEL_ID} แล้ว`);
}

client.once(Events.ClientReady, () => {
    console.log(SHEET_WEBHOOK_URL ? '📤 ตั้งค่าส่งยอดเข้าชีตแล้ว' : '⚠️ ยังไม่ได้ตั้ง SHEET_WEBHOOK_URL — บอทจะไม่ส่งยอดเข้าชีต (ตั้งในไฟล์ .env หรือหน้า Environment Variables แล้ว Restart)');
    const run = () => checkMonthlyReport().catch(err => console.error('⚠️ ส่งสรุปปิดเดือนไม่สำเร็จ:', err.message));
    run();
    setInterval(run, 30 * 60 * 1000);

    // รายงานสรุปประจำวัน 22:00 (เช็คทุก 1 นาที)
    const dailyRun = () => checkDailyReport().catch(err => console.error('⚠️ ส่งรายงานประจำวันไม่สำเร็จ:', err.message));
    setInterval(dailyRun, 60 * 1000);
    console.log(`🕙 รายงานสรุปประจำวันทุกวันเวลา ${DAILY_REPORT_TIME} → ห้อง ${DAILY_REPORT_CHANNEL_ID}`);

    // ซิงค์ชีตอัตโนมัติทุกวัน (เช็คทุก 1 นาที — เริ่มหลังเปิดบอท 1 นาที รอการกู้ข้อมูลจากสำเนาให้เสร็จก่อน)
    const sheetRun = () => checkDailySheetSync().catch(err => console.error('⚠️ ซิงค์ชีตอัตโนมัติผิดพลาด:', err.message));
    setInterval(sheetRun, 60 * 1000);
    console.log(`🕙 ซิงค์ชีตอัตโนมัติทุกวันเวลา ${SHEET_SYNC_TIME} (ส่งเฉพาะรายการใหม่)`);

    // แดชบอร์ดสรุปยอด (เปิดจากมือถือผ่านเน็ตได้)
    try {
        const { startDashboard } = require('./dashboard');
        startDashboard({ port: Number(process.env.DASHBOARD_PORT) || 8787, password: (process.env.DASHBOARD_PASSWORD || '').trim() })
            .catch((err) => console.error('⚠️ เริ่มแดชบอร์ดไม่สำเร็จ:', err.message));
    } catch (err) { console.error('⚠️ เริ่มแดชบอร์ดไม่สำเร็จ:', err.message); }
});

/** สรุปตอนปิดตั๋วส่งเข้าห้อง log (แอดมินเห็นเท่านั้น) — ถ้าเป็นลูกค้าของพนักงาน แสดงยอดและโบนัสสะสมของสัปดาห์ด้วย */
async function postSaleLog(e) {
    if (!SALES_LOG_CHANNEL_ID) return;
    const ch = await client.channels.fetch(SALES_LOG_CHANNEL_ID).catch(() => null);
    if (!ch) return;
    const p = profitOf(e);
    const embed = new EmbedBuilder()
        .setColor(e.employee ? '#F1C40F' : '#95A5A6')
        .setTitle(e.employee ? `💼 ยอดของพนักงาน ${e.employee}` : '🧾 ยอดขายร้าน')
        .setDescription(
            `ตั๋ว #${e.ticketNo} · ออเดอร์ \`${e.orderNo}\`\n` +
            `ลูกค้า: ${e.userId ? `<@${e.userId}>` : '-'}\n` +
            `สินค้า: ${e.productName}\n` +
            `ยอดขาย **${baht(e.price)}** · ต้นทุน ${e.cost == null ? `⚠️ ยังไม่ใส่ (\`/setcost ticket:${e.ticketNo}\`)` : baht(e.cost)} · กำไร ${p == null ? '-' : `**${baht(p)}**`}\n` +
            `ผู้เชิญลูกค้า: ${e.inviterId ? `<@${e.inviterId}>` : 'ไม่ทราบ / ไม่มีข้อมูล'}`
        )
        .setTimestamp();
    if (e.employee) {
        const mk = monthKeyOf(e.ts);
        const st = employeeStats(e.employee, salesData.filter(x => monthKeyOf(x.ts) === mk));
        embed.addFields({
            name: `📅 เดือน ${monthLabel(mk)} (สะสมถึงตอนนี้)`,
            value: `ออเดอร์ ${st.count} · กำไร ${baht(st.profit)} · อัตราโบนัส ${tierPct(st.count)}% · **โบนัสสะสม ${baht(st.bonus)} บาท** (จ่ายตอนสิ้นเดือน)` +
                   (st.missing ? `\n⚠️ ${st.missing} รายการยังไม่มีต้นทุน (ยังไม่นับ)` : '')
        });
    }
    await ch.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
}

// ════════════════════════════════════════════════════════════
//  ระบบประกาศ (Embed) + สถานะร้าน เปิด/ปิด  (รวมจากบอทประกาศ)
// ════════════════════════════════════════════════════════════
const EPHEMERAL = MessageFlags.Ephemeral;

// ==========================================
// [ 3. CONFIG ]
// ==========================================
const PING_ROLE_IDS       = ['1561043784270225508', '1554881838382579763'];  // ยศที่แท็กได้ตอนส่งประกาศ
const ANNOUNCE_CHANNEL_ID = '';                     // ← ใส่ ID ห้องประกาศ (ไม่ใส่ก็ได้ เลือกห้องตอนส่งได้)

const BRAND = { name: '𝐂𝐎𝐌𝐄𝐓 𝐍𝐄𝐖', color: '#FFB6C1', accent: '#FF6FAF' };

const EMOJI = { announce: '📢', ok: '✅', no: '❌' };

// สติกเกอร์ของเซิร์ฟเวอร์ที่จะส่งแนบไปกับประกาศ (ใส่ ID สติกเกอร์ ถ้าเว้นว่างจะไม่แนบ)
// key = ชื่อเทมเพลตของ /embed
const STICKERS = {
    new: '', open: '', close: '',
    queue: '', promo: '', maint: '', notice: '', custom: ''
};

// ==========================================
// [ 3.3 STATUS — ประกาศ เปิด/ปิดร้าน ]
// ==========================================
const STATUS_BANNER_OPEN  = 'https://cdn.discordapp.com/attachments/1558800783133249708/1562512859433533595/IMG_9599.gif?ex=6ada42ff&is=6ad8f17f&hm=2ff2541a53821a6eefc5d0a93e45fc6f3a4246e9dce73ab9ccddeb7fb5050694&';          // ← ลิงก์รูปแบนเนอร์ "เปิดร้าน" (ว่าง = ไม่มีรูป)
const STATUS_BANNER_CLOSE = 'https://cdn.discordapp.com/attachments/1558800783133249708/1562512859018301500/IMG_9600.gif?ex=6ada42ff&is=6ad8f17f&hm=d04988008e0ccbedad9b1b485d3f790fb06dd04c5e8575dd26bf1a2daedd9239&';          // ← ลิงก์รูปแบนเนอร์ "ปิดร้าน"
const STATUS_BANNER_OPEN_FILE  = './status_open.gif';    // ⭐ วางไฟล์ไว้ข้าง index.js = ถาวร ไม่หมดอายุ (ถ้ามีไฟล์ จะใช้แทนลิงก์ด้านบน)
const STATUS_BANNER_CLOSE_FILE = './status_close.gif';
const STATUS_OPEN_TIME    = '09:00';     // เวลาเปิดร้าน (แสดงในข้อความประกาศเท่านั้น ไม่ได้ตั้งเวลาอัตโนมัติ)
const STATUS_CLOSE_TIME   = '00:30';     // เวลาปิดร้าน (แสดงในข้อความประกาศเท่านั้น)
const STATUS_COLOR_OPEN  = '#00FF66';   // สีเส้นข้าง embed ตอนร้านเปิด
const STATUS_COLOR_CLOSE = '#FF3B3B';   // สีเส้นข้าง embed ตอนร้านปิด
const STATUS_FILE         = './status_state.json';

// เปลี่ยนชื่อห้องสถานะตอนเปิด/ปิดร้าน (บอทต้องมีสิทธิ์ Manage Channels ที่ห้องนั้น)
const STATUS_RENAME       = true;
const STATUS_NAME_OPEN    = '│﹒สถานะร้าน-𝑶𝑷𝑬𝑵🟢';
const STATUS_NAME_CLOSE   = '│﹒สถานะร้าน-𝑪𝑳𝑶𝑺𝑬🔴';

// ปุ่มลิงก์ใต้ประกาศ — ใส่ ID ห้องที่ต้องการให้กดแล้วพาไป (ช่อง channelId ว่าง = ไม่แสดงปุ่มนั้น)
const STATUS_BUTTONS = [
    { label: 'เปิด Ticket ซื้อของ', emoji: '<a:1271420570311069759:1562679699489034331> ', channelId: '1554881839422906496' },   // ห้องที่มีแผงร้านค้า (/setupshop)
    { label: 'ดูตัวอย่าง',          emoji: '<a:1439855196799766681:1562681121278263326> ', url: 'https://discord.com/shop' },
    { label: 'ดูเรทราคา',           emoji: '<a:nitroboost:1557406666482384940> ', channelId: '1554881839422906497' }
];

// open = สถานะล่าสุดที่ประกาศ (true = เปิด / false = ปิด / null = ยังไม่เคยประกาศ)
let statusState = { messageId: null, channelId: null, open: null };
try { if (fs.existsSync(STATUS_FILE)) statusState = { ...statusState, ...JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8')) }; } catch {}
const saveStatus = () => { try { fs.writeFileSync(STATUS_FILE, JSON.stringify(statusState, null, 2)); scheduleBackup(); } catch (e) { console.error('save status:', e); } };

// ==========================================
// [ 4. Runtime State ]
// ==========================================
const embedDrafts  = new Map();   // userId -> draft ของตัวสร้างประกาศ
const embedTargets = new Map();   // userId -> ห้องปลายทางที่เลือกตอนใช้ /embed

// ==========================================
// [ 5. Helpers ]
// ==========================================
const nowTs   = () => Math.floor(Date.now() / 1000);
const isAdmin = (member) => !!member?.roles?.cache?.has(ADMIN_ROLE_ID);
const tell    = (interaction, content) => interaction.reply({ content, flags: EPHEMERAL });

// อีโมจิดิสคอร์ด ('<:ชื่อ:id>' / '<a:ชื่อ:id>') → รูปแบบที่เมนู/ปุ่มรับได้
const emojiObj = (s) => {
    const m = /<(a?):(\w+):(\d+)>/.exec(s || '');
    return m ? { animated: !!m[1], name: m[2], id: m[3] } : undefined;
};

// ใส่อีโมจิให้ปุ่มเฉพาะเมื่อมีค่า (รับได้ทั้งสตริงและ {id,name})
const withEmoji = (btn, e) => {
    const em = typeof e === 'string' ? emojiObj(e) : (e?.id ? e : undefined);
    return em ? btn.setEmoji(em) : btn;
};

// ถ้า modal เปิดมาจากปุ่ม/เมนู → แก้ข้อความเดิม (ไม่เด้งข้อความซ้อน) ไม่งั้นตอบใหม่แบบ ephemeral
function replyOrUpdate(interaction, payload) {
    if (interaction.isModalSubmit() && interaction.isFromMessage()) return interaction.update(payload);
    return interaction.reply({ ...payload, flags: EPHEMERAL });
}

async function safeExecute(interaction, fn) {
    try {
        await fn();
    } catch (err) {
        console.error('❌ Error:', err);
        try {
            if (!interaction) return;
            const msg = { content: '❌ เกิดข้อผิดพลาด กรุณาลองใหม่', flags: EPHEMERAL };
            if (interaction.replied || interaction.deferred) await interaction.followUp(msg);
            else await interaction.reply(msg);
        } catch (_) {}
    }
}

// ==========================================
// [ 13. EMBED CREATOR — ระบบสร้างประกาศ (Embed) ]
// ==========================================
//  /embed                → เมนูเลือก "หัวข้อ" (เทมเพลต)
//  /embed stock          → ใช้คีย์ลัดเปิดเทมเพลตนั้นทันที  (ใส่ #ห้อง ต่อท้ายเพื่อกำหนดห้องปลายทางได้)
//  ตัวแปรที่ใส่ในข้อความได้:
//     {time}   ← เวลาปัจจุบัน (แสดงตามเขตเวลาของคนอ่าน)
const EMBED_TEMPLATES = {
    new: {
        icon: '🆕', name: 'สินค้าใหม่', desc: 'ประกาศสินค้า/บริการใหม่เข้าร้าน', color: '#3498DB',
        title: '🆕 สินค้าใหม่เข้าร้าน!',
        description: '✨ มีสินค้าใหม่มาให้เลือกแล้ว\n\n• (ใส่รายการสินค้าตรงนี้)\n\nอัปเดตเมื่อ: {time}'
    },
    open: {
        icon: '🟢', name: 'เปิดร้าน', desc: 'ร้านเปิดให้บริการแล้ว', color: '#2ECC71',
        title: '🟢 ร้านเปิดแล้ว!',
        description: `ร้าน ${BRAND.name} เปิดให้บริการแล้วค่ะ ☄️\nเข้ามาสั่งสินค้าได้เลย\n\nเปิดเมื่อ: {time}`
    },
    close: {
        icon: '🔴', name: 'ปิดร้าน / พักร้าน', desc: 'ปิดชั่วคราว พร้อมเวลากลับมา', color: '#E74C3C',
        title: '🔴 ร้านปิดชั่วคราว',
        description: 'ขออภัยค่ะ ตอนนี้ร้านปิดให้บริการชั่วคราว\n\n🕒 กลับมาเปิด: (ใส่เวลา)\n\nประกาศเมื่อ: {time}'
    },
    queue: {
        icon: '📋', name: 'คิวเต็ม / งดรับออเดอร์', desc: 'แจ้งคิวเต็มหรือหยุดรับงานชั่วคราว', color: '#E67E22',
        title: '📋 คิวเต็มชั่วคราว',
        description: 'ตอนนี้คิวเต็มแล้ว ขอปิดรับออเดอร์ชั่วคราวนะคะ\n\n⏳ จะเปิดรับอีกครั้ง: (ใส่เวลา)\n\nประกาศเมื่อ: {time}'
    },
    promo: {
        icon: '🎉', name: 'โปรโมชั่น / กิจกรรม', desc: 'โปรโมชั่น ส่วนลด หรือกิจกรรม', color: '#FF6FAF',
        title: '🎉 โปรโมชั่นพิเศษ!',
        description: '✨ **(ชื่อโปรโมชั่น)**\n\n🎁 รายละเอียด: (ใส่รายละเอียด)\n📅 ระยะเวลา: (ใส่ช่วงเวลา)\n\nประกาศเมื่อ: {time}'
    },
    maint: {
        icon: '🔧', name: 'แจ้งปรับปรุง / ระบบขัดข้อง', desc: 'แจ้งปิดปรับปรุงหรือบอทมีปัญหา', color: '#95A5A6',
        title: '🔧 แจ้งปรับปรุงระบบ',
        description: 'ขณะนี้ระบบอยู่ระหว่างปรับปรุง อาจใช้งานบางฟังก์ชันไม่ได้ชั่วคราว\nขออภัยในความไม่สะดวกค่ะ 🙏\n\nประกาศเมื่อ: {time}'
    },
    notice: {
        icon: '📢', name: 'ประกาศทั่วไป', desc: 'ประกาศข่าวสารทั่วไป', color: BRAND.color,
        title: '📢 ประกาศ',
        description: '(ใส่เนื้อหาประกาศ)\n\nประกาศเมื่อ: {time}'
    },
    custom: {
        icon: '✏️', name: 'กำหนดเอง (ว่างเปล่า)', desc: 'เริ่มจากว่าง ๆ เขียนเอง', color: BRAND.color,
        title: '', description: ''
    }
};

const roleName = (id) => {
    for (const g of client.guilds.cache.values()) { const r = g.roles.cache.get(id); if (r) return r.name; }
    return null;
};
const pingOptions = (current) => [
    { label: 'ไม่แท็ก', value: 'none', default: current === 'none' },
    ...PING_ROLE_IDS.map((rid, i) => ({ label: (roleName(rid) ?? `ยศแท็ก ${i + 1}`).slice(0, 100), value: rid, default: current === rid }))
];

function createDraft(ownerId, key, channelId = null) {
    const t = EMBED_TEMPLATES[key] || EMBED_TEMPLATES.custom;
    const draft = {
        ownerId, key: EMBED_TEMPLATES[key] ? key : 'custom',
        title: t.title, description: t.description, color: t.color,
        image: '', footer: `${BRAND.name} • ประกาศ`,
        ping: 'none', channelId,
        linkRows: []        // ปุ่มลิงก์ใต้ประกาศ: [[{label,emoji,url}, ...แถวละไม่เกิน 5], ...ไม่เกิน 5 แถว]
    };
    embedDrafts.set(ownerId, draft);
    return draft;
}

/** แทนตัวแปร {xxx} ในข้อความประกาศ ณ ตอนแสดง/ตอนส่ง */
function expandVars(text) {
    const map = { time: `<t:${nowTs()}:F>` };
    return String(text ?? '').replace(/\{(\w+)\}/g, (m, k) => (map[k] !== undefined ? map[k] : m));
}

/** อีโมจิปุ่ม: '' → undefined (ไม่มี) | อีโมจิดิส <:ชื่อ:id> / <a:ชื่อ:id> | อีโมจิปกติ 🎫 | ผิดรูปแบบ → null */
function parseBtnEmoji(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return undefined;
    const custom = emojiObj(s);
    if (custom) return custom;
    const uni = /^\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/u.exec(s);
    return uni ? uni[0] : null;
}

/** ลิงก์ปลายทางของปุ่ม: รับ https://... | ไอดีห้อง | <#ห้อง> → คืน URL (ผิดรูปแบบ = null) */
function resolveLinkTarget(raw, guildId) {
    const s = String(raw ?? '').trim();
    if (/^https?:\/\/\S+$/i.test(s)) return s;
    const id = /^<#(\d{17,20})>$/.exec(s)?.[1] || /^(\d{17,20})$/.exec(s)?.[1];
    return id && guildId ? `https://discord.com/channels/${guildId}/${id}` : null;
}

const LINK_PER_ROW = 5, LINK_MAX_ROWS = 5;   // ข้อจำกัดของดิสคอร์ด: 1 ข้อความมีได้ 5 แถว × 5 ปุ่ม = 25 ปุ่ม

/** แยกอีโมจิที่ขึ้นต้นบรรทัดออกจากชื่อปุ่ม: '🎫 เปิด Ticket' → { emoji:'🎫', label:'เปิด Ticket' } */
function splitLeadingEmoji(text) {
    const t = String(text ?? '').trim();
    const m = /^(<a?:\w+:\d+>|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)\s*/u.exec(t);
    return m ? { emoji: m[1], label: t.slice(m[0].length).trim() } : { emoji: '', label: t };
}

/**
 * อ่านข้อความจากหน้า "ปุ่มลิงก์" → แถวปุ่ม
 *   1 บรรทัด = 1 ปุ่ม  รูปแบบ  [อีโมจิ] ชื่อปุ่ม | ลิงก์หรือไอดีห้อง
 *   เว้นบรรทัดว่าง = ขึ้นแถวใหม่ (ไม่เว้น = เรียงแถวละ 5 ปุ่มอัตโนมัติ)
 * คืน { rows, errors, dropped }
 */
function parseLinkLines(text, guildId) {
    const groups = [[]], errors = [];
    String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
        const line = raw.trim();
        if (!line) { if (groups[groups.length - 1].length) groups.push([]); return; }

        const m = /^(.*?)\s*\|\s*(https?:\/\/\S+|<#\d{17,20}>|\d{17,20})\s*$/u.exec(line);
        const url = m && resolveLinkTarget(m[2], guildId);
        if (!url) { errors.push(`บรรทัด ${i + 1}: \`${line.slice(0, 40)}\` — ต้องเป็น \`ชื่อปุ่ม | ลิงก์/ไอดีห้อง\``); return; }

        const { emoji, label } = splitLeadingEmoji(m[1]);
        if (!label && !emoji) { errors.push(`บรรทัด ${i + 1}: \`${line.slice(0, 40)}\` — ไม่มีชื่อปุ่ม`); return; }
        groups[groups.length - 1].push({ label: label.slice(0, 80), emoji, url });
    });

    let rows = [];
    for (const g of groups) for (let i = 0; i < g.length; i += LINK_PER_ROW) rows.push(g.slice(i, i + LINK_PER_ROW));
    const dropped = rows.slice(LINK_MAX_ROWS).reduce((n, r) => n + r.length, 0);
    return { rows: rows.slice(0, LINK_MAX_ROWS), errors, dropped };
}

/** แปลงแถวปุ่มกลับเป็นข้อความ เพื่อเติมในหน้าแก้ไข */
const linkRowsToText = (rows) =>
    rows.map(r => r.map(b => `${b.emoji ? b.emoji + ' ' : ''}${b.label} | ${b.url}`).join('\n')).join('\n\n');

const linkCount = (draft) => (draft?.linkRows ?? []).reduce((n, r) => n + r.length, 0);

/** แถวปุ่มลิงก์ใต้ประกาศ (กดแล้วเด้งไปหน้านั้น) — ไม่มีปุ่ม = [] */
function buildLinkRows(draft) {
    return (draft?.linkRows ?? []).filter(r => r.length).map(r => new ActionRowBuilder().addComponents(
        r.map(b => {
            const btn = new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(b.url);
            if (b.label) btn.setLabel(b.label);
            const em = parseBtnEmoji(b.emoji);
            if (em) btn.setEmoji(em);
            return btn;
        })
    ));
}

function buildLinkModal(draft) {
    const value = draft.linkRows.length ? linkRowsToText(draft.linkRows) : '';
    const input = new TextInputBuilder()
        .setCustomId('links')
        .setLabel('ปุ่มลิงก์ (1 บรรทัด = 1 ปุ่ม)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
        .setMaxLength(4000)
        .setPlaceholder('🎫 ชื่อปุ่ม | ไอดีห้อง หรือ https://...\n(เว้นบรรทัดว่าง = ขึ้นแถวใหม่)'.slice(0, 100));
    if (value) input.setValue(value.slice(0, 4000));
    return new ModalBuilder()
        .setCustomId(`emb_linkmodal:${draft.ownerId}`)
        .setTitle('🔗 ปุ่มลิงก์ใต้ประกาศ')
        .addComponents(new ActionRowBuilder().addComponents(input));
}

function buildDraftEmbed(draft) {
    const embed = new EmbedBuilder().setColor(/^#[0-9a-f]{6}$/i.test(draft.color) ? draft.color : BRAND.color);

    const title = expandVars(draft.title).trim();
    let   desc  = expandVars(draft.description).trim();
    if (desc.length > 4096) desc = desc.slice(0, 4093) + '...';

    if (title)        embed.setTitle(title.slice(0, 256));
    if (desc)         embed.setDescription(desc);
    if (!title && !desc) embed.setDescription('*(ยังไม่มีเนื้อหา — กดปุ่ม ✏️ แก้ไข เพื่อเขียนประกาศ)*');
    if (draft.image)  embed.setImage(draft.image);
    if (draft.footer) embed.setFooter({ text: draft.footer.slice(0, 2048) });
    return embed;
}

/** ข้อความตัวอย่าง + ปุ่มควบคุม (เมนูเลือกห้อง / ส่ง / แก้ไข / แท็ก / ยกเลิก) */
function draftPayload(draft, notice = '') {
    const o = draft.ownerId;
    return {
        content:
            `**${EMOJI.announce} ตัวอย่างประกาศ** → ` +
            (draft.channelId ? `<#${draft.channelId}>` : '*(ยังไม่ได้เลือกห้อง — เลือกจากเมนูด้านล่าง)*') +
            (draft.linkRows.length > 2 ? `\n🔗 ปุ่มลิงก์ ${linkCount(draft)} ปุ่ม ${draft.linkRows.length} แถว (ตัวอย่างแสดงแค่ 2 แถวแรก — ตอนส่งจริงขึ้นครบ)` : '') +
            (notice ? `\n${notice}` : ''),
        embeds: [buildDraftEmbed(draft)],
        components: [
            ...buildLinkRows(draft).slice(0, 2),   // ตัวอย่างปุ่มลิงก์ (หน้าตาเหมือนตอนส่งจริง · แผงควบคุมกินไปแล้ว 3 แถว เหลือโชว์ได้ 2 แถว)
            new ActionRowBuilder().addComponents(
                new ChannelSelectMenuBuilder()
                    .setCustomId(`emb_chan:${o}`)
                    .setPlaceholder('📌 เลือกห้องที่จะส่งประกาศ...')
                    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                    .setMinValues(1).setMaxValues(1)
            ),
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId(`emb_ping:${o}`)
                    .setPlaceholder('🔔 แท็กยศ (ไม่แท็ก / ยศที่กำหนด)')
                    .setMinValues(1).setMaxValues(1)
                    .addOptions(pingOptions(draft.ping))
            ),
            new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`emb_send:${o}`).setLabel('ส่งประกาศ').setEmoji(EMOJI.ok).setStyle(ButtonStyle.Success).setDisabled(!draft.channelId),
                new ButtonBuilder().setCustomId(`emb_edit:${o}`).setLabel('แก้ไข').setEmoji('✏️').setStyle(ButtonStyle.Primary),
                new ButtonBuilder().setCustomId(`emb_link:${o}`).setLabel('ปุ่มลิงก์').setEmoji('🔗').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId(`emb_cancel:${o}`).setLabel('ยกเลิก').setEmoji(EMOJI.no).setStyle(ButtonStyle.Danger)
            )
        ]
    };
}

function buildEditModal(draft) {
    const field = (customId, label, style, value, max, placeholder) => {
        const input = new TextInputBuilder().setCustomId(customId).setLabel(label).setStyle(style).setRequired(false).setMaxLength(max);
        if (value)       input.setValue(String(value).slice(0, max));
        if (placeholder) input.setPlaceholder(placeholder.slice(0, 100));
        return new ActionRowBuilder().addComponents(input);
    };
    return new ModalBuilder()
        .setCustomId(`emb_modal:${draft.ownerId}`)
        .setTitle('✏️ แก้ไขประกาศ')
        .addComponents(
            field('title',  'หัวข้อ',                           TextInputStyle.Short,     draft.title,       256),
            field('desc',   'รายละเอียด (ใส่ {time} ได้)', TextInputStyle.Paragraph, draft.description, 4000,
                  'ตัวแปร: {time}'),
            field('color',  'สี (hex เช่น #FFB6C1)',            TextInputStyle.Short,     draft.color,       7),
            field('image',  'ลิงก์รูปภาพ (ไม่ใส่ก็ได้)',         TextInputStyle.Short,     draft.image,       500, 'https://...'),
            field('footer', 'ข้อความท้าย (Footer)',             TextInputStyle.Short,     draft.footer,      100)
        );
}

const embedExpired = (i) => i.isMessageComponent()
    ? i.update({ content: '⌛ หมดเวลา (บอทอาจรีสตาร์ท) — เริ่มใหม่ด้วย `/embed`', embeds: [], components: [] })
    : tell(i, '⌛ หมดเวลา — เริ่มใหม่ด้วย `/embed`');

async function handleEmbedCreator(interaction) {
    const id = interaction.customId;
    if (!id.startsWith('emb_')) return false;

    const [action, ownerId] = id.split(':');
    if (!isAdmin(interaction.member)) { await tell(interaction, '❌ เฉพาะแอดมินเท่านั้น'); return true; }
    if (ownerId && ownerId !== interaction.user.id) { await tell(interaction, '❌ แผงนี้เป็นของแอดมินคนอื่น กรุณาใช้ `/embed` เปิดของตัวเอง'); return true; }
    const uid = interaction.user.id;

    // ── เลือกหัวข้อ (เทมเพลต) ──
    if (interaction.isStringSelectMenu() && action === 'emb_tpl') {
        const key   = interaction.values[0];
        const draft = createDraft(uid, key, embedTargets.get(uid) ?? (ANNOUNCE_CHANNEL_ID || null));
        if (key === 'custom') { await interaction.showModal(buildEditModal(draft)); return true; }
        await interaction.update(draftPayload(draft));
        return true;
    }

    const draft = embedDrafts.get(uid);
    if (!draft) { await embedExpired(interaction); return true; }

    // ── เลือกห้องปลายทาง ──
    if (interaction.isChannelSelectMenu() && action === 'emb_chan') {
        draft.channelId = interaction.values[0];
        await interaction.update(draftPayload(draft));
        return true;
    }

    // ── บันทึกจากหน้าแก้ไข ──
    if (interaction.isModalSubmit() && action === 'emb_modal') {
        const get = (k) => interaction.fields.getTextInputValue(k).trim();
        const notices = [];

        draft.title       = get('title');
        draft.description = get('desc');
        draft.footer      = get('footer');

        const color = get('color');
        if (color) {
            if (/^#?[0-9a-f]{6}$/i.test(color)) draft.color = '#' + color.replace('#', '').toUpperCase();
            else notices.push('⚠️ สีไม่ถูกต้อง — ใช้สีเดิมไปก่อน');
        }
        const image = get('image');
        if (!image) draft.image = '';
        else if (/^https?:\/\/\S+$/i.test(image)) draft.image = image;
        else { draft.image = ''; notices.push('⚠️ ลิงก์รูปไม่ถูกต้อง — ไม่ใส่รูป'); }

        await replyOrUpdate(interaction, draftPayload(draft, notices.join('\n')));
        return true;
    }

    // ── บันทึกปุ่มลิงก์ ──
    if (interaction.isModalSubmit() && action === 'emb_linkmodal') {
        const { rows, errors, dropped } = parseLinkLines(interaction.fields.getTextInputValue('links'), interaction.guildId);
        const notices = [];

        draft.linkRows = rows;
        const n = linkCount(draft);
        notices.push(n ? `🔗 ตั้งปุ่มลิงก์แล้ว ${n} ปุ่ม` : '🗑️ ไม่มีปุ่มลิงก์');
        if (dropped) notices.push(`⚠️ ดิสให้ใส่ได้สูงสุด ${LINK_MAX_ROWS * LINK_PER_ROW} ปุ่ม (${LINK_MAX_ROWS} แถว × ${LINK_PER_ROW}) — ตัดปุ่มที่เกินออก ${dropped} ปุ่ม`);
        if (errors.length) notices.push('⚠️ ข้ามบรรทัดที่ผิดรูปแบบ:\n' + errors.slice(0, 5).join('\n') + (errors.length > 5 ? `\n…และอีก ${errors.length - 5} บรรทัด` : ''));

        await replyOrUpdate(interaction, draftPayload(draft, notices.join('\n')));
        return true;
    }

    if (interaction.isStringSelectMenu() && action === 'emb_ping') {
        draft.ping = interaction.values[0];
        await interaction.update(draftPayload(draft));
        return true;
    }

    if (!interaction.isButton()) return false;

    if (action === 'emb_edit') { await interaction.showModal(buildEditModal(draft)); return true; }
    if (action === 'emb_link') { await interaction.showModal(buildLinkModal(draft)); return true; }

    if (action === 'emb_cancel') {
        embedDrafts.delete(uid);
        await interaction.update({ content: '❌ ยกเลิกการสร้างประกาศแล้ว', embeds: [], components: [] });
        return true;
    }

    if (action === 'emb_send') {
        const channel = draft.channelId && interaction.guild.channels.cache.get(draft.channelId);
        if (!channel?.isTextBased()) { await tell(interaction, '❌ ห้องที่เลือกส่งข้อความไม่ได้ กรุณาเลือกห้องใหม่'); return true; }

        const need = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];
        if (!channel.permissionsFor(interaction.guild.members.me)?.has(need)) {
            await tell(interaction, `❌ บอทไม่มีสิทธิ์ส่งในห้อง <#${channel.id}> (ต้องมี ส่งข้อความ / แนบลิงก์ / )`);
            return true;
        }

        await interaction.deferUpdate();

        const payload = {
            content:         draft.ping !== 'none' ? `|| <@&${draft.ping}> ||` : undefined,
            embeds:          [buildDraftEmbed(draft)],
            allowedMentions: { roles: draft.ping === 'none' ? [] : [draft.ping] }
        };
        const linkRows = buildLinkRows(draft);
        if (linkRows.length) payload.components = linkRows;
        const sticker = STICKERS[draft.key];
        if (sticker) payload.stickers = [sticker];

        let sent, warn = '';
        try {
            sent = await channel.send(payload);
        } catch (err) {
            if (!sticker) throw err;
            console.error('Sticker send failed:', err.message);
            delete payload.stickers;
            sent = await channel.send(payload);
            warn = '\n⚠️ แนบสติกเกอร์ไม่สำเร็จ (ตรวจ ID ใน STICKERS) — ส่งประกาศโดยไม่มีสติกเกอร์แล้ว';
        }

        embedDrafts.delete(uid);
        await interaction.editReply({ content: `✅ ส่งประกาศแล้ว → ${sent.url}${warn}`, embeds: [], components: [] });
        return true;
    }

    return false;
}


/** แปลง embed สถานะเป็นกล่อง Components V2 — รูปใหญ่บนสุด, หัวข้อใหญ่, ปุ่มอยู่ในกล่องใต้เส้นคั่น */
function buildStatusMessage(embed, banner, row) {
    const D = require('discord.js');
    const hasButtons = row.components.length > 0;
    const hasV2 = D.ContainerBuilder && D.MediaGalleryBuilder && D.MediaGalleryItemBuilder
        && D.TextDisplayBuilder && D.SeparatorBuilder && D.MessageFlags && D.MessageFlags.IsComponentsV2;
    if (!hasV2) return { embeds: [embed], components: hasButtons ? [row] : [] };   // discord.js เก่าไป → ใช้ embed เดิม

    // บรรทัดแรก (ตัวหนา) ทำเป็นหัวข้อรอง ที่เหลือเป็นข้อความตัวเล็ก
    const [first, ...rest] = String(embed.data.description || '').split('\n');
    const headline = first.replace(/\*\*/g, '').trim();
    const body = rest.join('\n').trim();

    const sep = () => new D.SeparatorBuilder().setDivider(true).setSpacing(D.SeparatorSpacingSize.Small);
    const container = new D.ContainerBuilder();
    if (embed.data.color != null) container.setAccentColor(embed.data.color);

    if (banner) {
        container.addMediaGalleryComponents(
            new D.MediaGalleryBuilder().addItems(new D.MediaGalleryItemBuilder().setURL(banner))
        );
    }
    container.addSeparatorComponents(sep());
    container.addTextDisplayComponents(
        new D.TextDisplayBuilder().setContent(`## ${embed.data.title}\n### ${headline}${body ? `\n${body}` : ''}`)
    );
    if (hasButtons) {
        container.addSeparatorComponents(sep());
        container.addActionRowComponents(row);
    }
    return { components: [container], flags: D.MessageFlags.IsComponentsV2 };
}

/** ส่งประกาศสถานะร้าน (ลบอันเก่าออกก่อน ห้องจะมีประกาศล่าสุดอันเดียว) + เปลี่ยนชื่อห้องสถานะ */
async function postStatus(isOpen, chan, note = '') {
    const hours = `${STATUS_OPEN_TIME}-${STATUS_CLOSE_TIME}`;
    const embed = new EmbedBuilder().setColor(isOpen ? STATUS_COLOR_OPEN : STATUS_COLOR_CLOSE);
    const bannerFile = isOpen ? STATUS_BANNER_OPEN_FILE : STATUS_BANNER_CLOSE_FILE;
    const hasFile    = fs.existsSync(bannerFile);
    const fileName   = bannerFile.split('/').pop();
    const banner     = hasFile ? `attachment://${fileName}` : (isOpen ? STATUS_BANNER_OPEN : STATUS_BANNER_CLOSE);
    const files      = hasFile ? [new AttachmentBuilder(bannerFile, { name: fileName })] : [];
    if (banner) embed.setImage(banner);

    if (isOpen) {
        embed.setTitle('<a:1494640282170556607:1562510690780975134>  ร้านเปิดให้บริการแล้วครับ')
            .setDescription(
                `**เปิด Ticket ซื้อของ หรือ สอบถาม มาได้เลย 🎁**\n` +
                `> เปิดร้าน ${hours} ของทุกวัน\n> ขอบคุณที่ไว้วางใจและใช้บริการกับทางร้าน 🥰`
            );
    } else {
        embed.setTitle('<a:1494640238822428702:1562510708246061188>  ร้านปิดให้บริการชั่วคราวครับ')
            .setDescription(
                `**ทิ้งข้อความไว้ได้เลย เปิดร้านแล้วจะรีบตอบนะครับ 🙏**\n` +
                (note ? `> ${note}\n` : '') +
                `> เวลาเปิดร้าน ${hours} ของทุกวัน`
            );
    }

    const row = new ActionRowBuilder();
    for (const b of STATUS_BUTTONS) {
        // ลิงก์ปลายทาง: ใช้ url ถ้ามี ไม่งั้นสร้างจากไอดีห้อง (trim กันช่องว่างหลุดมา)
        const target = String(b.url || '').trim() ||
            (b.channelId ? `https://discord.com/channels/${chan.guild.id}/${String(b.channelId).trim()}` : '');
        if (!/^https?:\/\/\S+$/i.test(target)) continue;   // ไม่มีลิงก์ที่ใช้ได้ = ไม่แสดงปุ่ม

        const btn = new ButtonBuilder().setLabel(b.label).setStyle(ButtonStyle.Link).setURL(target);
        withEmoji(btn, (b.emoji || '').trim());           // แปลงอีโมจิเป็น object + ตัดช่องว่างท้ายสตริง
        row.addComponents(btn);
    }

    // ลบประกาศสถานะอันเก่า
    if (statusState.messageId && statusState.channelId) {
        const oldCh  = await client.channels.fetch(statusState.channelId).catch(() => null);
        const oldMsg = oldCh ? await oldCh.messages.fetch(statusState.messageId).catch(() => null) : null;
        if (oldMsg) await oldMsg.delete().catch(() => {});
    }

    const sent = await chan.send({ ...buildStatusMessage(embed, banner, row), files });
    statusState.messageId = sent.id;
    statusState.channelId = chan.id;
    statusState.open      = isOpen;
    saveStatus();

    // เปลี่ยนชื่อห้องสถานะตาม เปิด/ปิด (ดิสจำกัดเปลี่ยนชื่อห้อง 2 ครั้ง/10 นาที เลยไม่ await กันประกาศค้าง)
    if (STATUS_RENAME && STATUS_CHANNEL_ID && chan.id === STATUS_CHANNEL_ID) {
        const name = isOpen ? STATUS_NAME_OPEN : STATUS_NAME_CLOSE;
        if (chan.name !== name)
            chan.setName(name, isOpen ? 'เปิดร้าน' : 'ปิดร้าน')
                .catch(e => console.error('❌ เปลี่ยนชื่อห้องสถานะไม่ได้ (ตรวจสิทธิ์ Manage Channels):', e.message));
    }
    return sent;
}

/** ห้องประกาศสถานะ: STATUS_CHANNEL_ID ถ้ามี ไม่งั้นใช้ห้องที่สั่งคำสั่ง/กดปุ่ม */
const getStatusChannel = (fallback) =>
    STATUS_CHANNEL_ID ? client.channels.fetch(STATUS_CHANNEL_ID).catch(() => null) : Promise.resolve(fallback);

const statusLabel = () =>
    statusState.open === true  ? '🟢 **เปิดอยู่**' :
    statusState.open === false ? '🔴 **ปิดอยู่**'  : '⚪ *ยังไม่เคยประกาศ*';

function statusPanelPayload(notice = '') {
    const embed = new EmbedBuilder()
        .setTitle('🏪 แผงควบคุมสถานะร้าน')
        .setColor(statusState.open === false ? STATUS_COLOR_CLOSE : STATUS_COLOR_OPEN)
        .setDescription(
            `สถานะตอนนี้: ${statusLabel()}\n\n` +
            `🟢 **เปิดร้าน** — ประกาศเปิดร้าน ลบประกาศเก่า และเปลี่ยนชื่อห้อง\n` +
            `🔴 **ปิดร้าน** — ประกาศปิดร้านแบบเดียวกัน\n` +
            `📝 **ปิดร้าน + หมายเหตุ** — ปิดร้านพร้อมข้อความ เช่น กลับมา 15:00\n\n` +
            `📍 ห้องประกาศ: ${STATUS_CHANNEL_ID ? `<#${STATUS_CHANNEL_ID}>` : '*(ห้องที่กดปุ่ม)*'}\n` +
            `🔒 ใช้ได้เฉพาะแอดมิน` + (notice ? `\n\n${notice}` : '')
        )
        .setFooter({ text: `${BRAND.name} • Shop Status` });

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('st_open').setLabel('เปิดร้าน').setEmoji('🟢').setStyle(ButtonStyle.Success).setDisabled(statusState.open === true),
        new ButtonBuilder().setCustomId('st_close').setLabel('ปิดร้าน').setEmoji('🔴').setStyle(ButtonStyle.Danger).setDisabled(statusState.open === false),
        new ButtonBuilder().setCustomId('st_closenote').setLabel('ปิดร้าน + หมายเหตุ').setEmoji('📝').setStyle(ButtonStyle.Secondary).setDisabled(statusState.open === false)
    );
    return { embeds: [embed], components: [row] };
}

async function handleStatusPanel(interaction) {
    const id = interaction.customId;
    if (!id.startsWith('st_')) return false;
    if (!isAdmin(interaction.member)) { await tell(interaction, '❌ เฉพาะแอดมินเท่านั้น'); return true; }

    // ปิดพร้อมหมายเหตุ → เปิดหน้ากรอก
    if (interaction.isButton() && id === 'st_closenote') {
        const input = new TextInputBuilder()
            .setCustomId('note').setLabel('หมายเหตุ (ไม่ใส่ก็ได้)')
            .setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100)
            .setPlaceholder('เช่น กลับมา 15:00');
        await interaction.showModal(new ModalBuilder()
            .setCustomId('st_modal').setTitle('🔴 ปิดร้าน')
            .addComponents(new ActionRowBuilder().addComponents(input)));
        return true;
    }

    let isOpen, note = '';
    if (interaction.isButton() && (id === 'st_open' || id === 'st_close')) isOpen = id === 'st_open';
    else if (interaction.isModalSubmit() && id === 'st_modal') { isOpen = false; note = interaction.fields.getTextInputValue('note').trim(); }
    else return false;

    // แผงเก่าค้าง (สถานะเปลี่ยนไปแล้วจากที่อื่น) → แค่รีเฟรชแผง ไม่ประกาศซ้ำ
    if (statusState.open === isOpen) {
        await interaction.update(statusPanelPayload('ℹ️ สถานะเป็นแบบนี้อยู่แล้ว — รีเฟรชแผงให้แล้ว'));
        return true;
    }

    await interaction.deferUpdate();
    const chan = await getStatusChannel(interaction.channel);
    if (!chan) {
        await interaction.editReply(statusPanelPayload('❌ หาห้องประกาศสถานะไม่เจอ ตรวจ `STATUS_CHANNEL_ID` ในโค้ด'));
        return true;
    }
    const sent = await postStatus(isOpen, chan, note);
    await interaction.editReply(statusPanelPayload(`${isOpen ? '🟢 ประกาศเปิดร้านแล้ว' : '🔴 ประกาศปิดร้านแล้ว'} → ${sent.url}`));
    return true;
}


function buildAdminHelp() {
    const tpl = Object.entries(EMBED_TEMPLATES).map(([k, t]) => `\`${k}\` ${t.icon} ${t.name}`).join('\n');
    return new EmbedBuilder()
        .setTitle('📖 คำสั่งแอดมิน')
        .setColor(BRAND.color)
        .addFields(
            { name: '📢 ประกาศ (Embed)', value: '`/embed` เมนูเลือกหัวข้อ\n`/embed template:<หัวข้อ> channel:<ห้อง>` เปิดตัวอย่างทันที\nกดปุ่ม 🔗 **ปุ่มลิงก์** ในหน้าตัวอย่างเพื่อใส่ปุ่มกดแล้วเด้งไปห้อง/ลิงก์' },
            { name: '🟢 สถานะร้าน', value: '`/statuspanel` โพสต์แผงปุ่ม เปิดร้าน / ปิดร้าน (กดแล้วสลับสถานะ ลบประกาศเก่า ส่งประกาศใหม่)\n`/open` · `/close note:<ข้อความ>` สั่งตรงๆ ได้เหมือนกัน' },
            { name: '🛒 ตั๋ว & ร้านค้า', value: '`/setupshop` พาเนลเปิดตั๋ว · `/qr` แจ้งยอด QR\n`/rate` `/ratepanel` เรทกรอบรูป · `/randompanel` `/shoppanel` `/stock` `/setstock` `/rewards`' },
            { name: '⭐ แต้มลูกค้า', value: '`/points` `/addpoints` `/removepoints` `/pointlog` `/undo` `/topbuyer`' },
            { name: '📊 ยอดขาย & พนักงาน', value: '`/summary` สรุปยอดขาย กำไร โบนัส (วันนี้/สัปดาห์/เดือนนี้/เดือนที่แล้ว) · โบนัสจ่ายสิ้นเดือน บอทส่งสรุปปิดเดือนเข้าห้อง log เอง\n`/setcost ticket: cost:` ใส่ต้นทุนทีหลัง\n`/setinviter` ระบุคนเชิญเอง (ลูกค้าที่เข้ามาก่อนบอทเริ่มติดตาม)\n`/syncsheet` ส่งยอดที่ยังไม่เคยซิงค์เข้าชีตตอนนี้เลย (บอทซิงค์เองทุกวัน 22:50 อยู่แล้ว) · `all:True` = ส่งทุกรายการใหม่\n`/topupauto` เปิด/ปิดให้แต้มอัตโนมัติจากการเติมเครดิต (ตอนนี้โหมดตรวจก่อน)\n`/backup` สำรองข้อมูลทันที (GitHub / ห้องสำรอง) · `/restorebackup` กู้จากสำเนาล่าสุด' },
            { name: '💬 ให้บอทพิมพ์', value: '`/say` หรือคลิกขวาข้อความ → Apps → **ให้บอทตอบกลับ**' },
            { name: '🔑 หัวข้อประกาศ', value: tpl }
        );
}

// ════════════════════════════════════════════════════════════
//  แต้มจากการเติมเครดิต (รับตรงจากระบบหน้าร้านในบอทเดียวกัน + อ่านข้อความ log จากบอท/เว็บฮุกภายนอก)
//  - ตรวจจับข้อความใหม่จากบอท/เว็บฮุกในห้อง TOPUP_CHANNEL_ID
//  - อ่านว่าผู้รับคนไหนได้เครดิตเท่าไหร่ → ให้แต้ม 1 เครดิต = 1 แต้ม (ปรับได้ที่ TOPUP_POINTS_PER_CREDIT)
//  - ช่วงแรก "โหมดตรวจก่อน": บอทไม่ให้แต้มเอง แต่โพสต์ตัวอย่างเข้าห้อง log พร้อมปุ่ม ✅ ให้แต้ม
//    พอเห็นว่าอ่านถูกต้องหลายครั้ง ค่อยเปิดโหมดอัตโนมัติด้วย /topupauto enable:True
//  - อ่านข้อความไม่ออก → ส่งข้อความดิบเข้าห้อง log (เอามาปรับตัวอ่านให้ตรงได้)
// ════════════════════════════════════════════════════════════
const TOPUP_CHANNEL_ID        = '1565973316487872512';   // ห้อง log ของบอทบูสออโต้
const TOPUP_POINTS_PER_CREDIT = 1;                       // 1 เครดิต = กี่แต้ม
const TOPUP_MAX_AMOUNT        = 100000;                  // กันอ่านผิดเป็นเลขใหญ่ผิดปกติ (เกินนี้ถือว่าอ่านไม่ออก)
const TOPUP_FILE              = './topup.json';

// หน้าตา log ของบอทบูส (ที่เห็นตอนนี้):  "แอดมินเติมเครดิต" / ผู้เติม: @แอดมิน / ผู้รับ: @ลูกค้า / จำนวน: 24 บาท (คงเหลือ 24 บาท)
//  → ให้แต้มกับ "ผู้รับ" (ไม่ใช่ผู้เติม) ตามจำนวนที่ระบุหลังคำว่า "จำนวน" (ไม่เอายอดคงเหลือ)
// ถ้าหน้าตาข้อความเปลี่ยน ปรับตัวอ่านได้ที่นี่ (ลองตามลำดับ ตัวแรกที่เจอใช้เลย)
const TOPUP_RECEIVER_WORDS = /ผู้รับ|ผู้ได้รับ|ลูกค้า|ผู้ใช้|receiver|recipient|customer|user/i;   // บรรทัดที่มีคำเหล่านี้ = ผู้รับแต้ม
const TOPUP_AMOUNT_REGEXES = [
    /(?:จำนวน|amount|ยอดเติม|ยอด)[^\d\n]{0,15}([\d,]+(?:\.\d+)?)/i,
    /(?:top[\s-]?up|topup|deposit|recharge)[^\d\n]{0,20}([\d,]+(?:\.\d+)?)/i,
    /([\d,]+(?:\.\d+)?)\s*(?:เครดิต|credits?|บาท|฿|thb|baht)/i
];

let topupData = { auto: false, seen: [], pending: {}, ...loadJson(TOPUP_FILE, {}) };
const saveTopup = () => writeAtomic(TOPUP_FILE, JSON.stringify(topupData));

/** รวมข้อความทั้งหมดของข้อความนั้น (เนื้อหา + embed) เป็นข้อความเดียว */
function flattenMessage(message) {
    const parts = [message.content || ''];
    for (const e of message.embeds ?? []) {
        parts.push(e.author?.name, e.title, e.description);
        for (const f of e.fields ?? []) parts.push(`${f.name}: ${f.value}`);
        parts.push(e.footer?.text);
    }
    return parts.filter(Boolean).join('\n');
}

/** อ่านผู้รับ + ยอดเติมจากข้อความ (อ่านไม่ได้ = { error }) */
function parseTopup(text) {
    const mentionRe = /<@!?(\d{15,25})>/g;
    const allIds = [...new Set([...text.matchAll(mentionRe)].map(m => m[1]))];

    // 1) ผู้รับ = แท็กในบรรทัดที่มีคำว่า "ผู้รับ" ฯลฯ  (ผู้เติม/แอดมิน ไม่ใช่คนรับแต้ม)
    let userId = null;
    for (const line of text.split('\n')) {
        const label = line.includes(':') || line.includes('：') ? line.split(/[:：]/)[0] : line.split('<@')[0];   // ดูแค่ "หัวข้อ" หน้าเครื่องหมาย : (ไม่ดูชื่อคนที่อาจมีคำว่า user ฯลฯ)
        if (!TOPUP_RECEIVER_WORDS.test(label)) continue;
        const m = line.match(/<@!?(\d{15,25})>/);
        if (m) { userId = m[1]; break; }
    }
    // 2) ไม่เจอบรรทัดผู้รับ: ใช้ได้เฉพาะเมื่อในข้อความมีคนเดียว (มีหลายคน = เดาไม่ได้ กันให้แต้มผิดคน)
    if (!userId) {
        if (allIds.length === 1) userId = allIds[0];
        else if (allIds.length > 1) return { error: `พบหลายคนในข้อความแต่ไม่รู้ว่าใครคือผู้รับ (${allIds.length} แท็ก)` };
        else {
            const bare = [...new Set([...text.matchAll(/\b(\d{17,20})\b/g)].map(m => m[1]))];
            if (bare.length === 1) userId = bare[0];
            else return { error: 'ไม่พบไอดี/แท็กผู้รับในข้อความ' };
        }
    }

    // ตัดแท็กและเลขไอดียาวๆ ออกก่อนหาจำนวนเงิน กันอ่านไอดีเป็นยอด
    const clean = text.replace(/<[@#][!&]?\d+>/g, ' ').replace(/\d{10,}/g, ' ');
    for (const re of TOPUP_AMOUNT_REGEXES) {
        const m = clean.match(re);
        if (!m) continue;
        const amount = Number(m[1].replace(/,/g, ''));
        if (amount > 0 && amount <= TOPUP_MAX_AMOUNT) return { userId, amount };
    }
    return { error: 'ไม่พบจำนวนเงินที่เติมในข้อความ' };
}

async function postToLog(payload) {
    if (!SALES_LOG_CHANNEL_ID) return null;
    const ch = await client.channels.fetch(SALES_LOG_CHANNEL_ID).catch(() => null);
    return ch ? ch.send({ allowedMentions: { parse: [] }, ...payload }).catch(() => null) : null;
}

async function awardTopup(userId, amount, sourceUrl) {
    const points = Math.floor(amount * TOPUP_POINTS_PER_CREDIT);
    const r = applyManualPoints(userId, points, client.user.id, `เติมเครดิตบอทบูส ${amount}`);
    await updateLeaderboard().catch(() => {});
    return { points, after: r.after };
}

/**
 * ให้แต้ม (โหมดอัตโนมัติ) หรือโพสต์ตัวอย่างพร้อมปุ่ม ✅ ให้แต้ม (โหมดตรวจก่อน) — ใช้ร่วมกันทั้งการเติมเครดิตจากระบบหน้าร้านโดยตรง
 * และข้อความ log จากบอท/เว็บฮุกภายนอก
 *   id     = รหัสรายการ (ห้ามมี ':' และสั้นพอใส่ใน customId) / detail = ข้อความอ้างอิงที่แสดงท้าย embed
 */
async function processTopup({ id, userId, amount, detail = '' }) {
    const points = Math.floor(amount * TOPUP_POINTS_PER_CREDIT);

    if (topupData.auto) {
        saveTopup();
        const r = await awardTopup(userId, amount, detail);
        await postToLog({ embeds: [new EmbedBuilder().setColor('#2ECC71').setTitle('💳 ให้แต้มจากการเติมเครดิต')
            .setDescription(`ลูกค้า: <@${userId}>\nเติม **${baht(amount)}** → ได้ **+${r.points} แต้ม**\nแต้มคงเหลือ ${r.after}\n${detail}`)] });
        return;
    }
    // โหมดตรวจก่อน: โพสต์ตัวอย่าง + ปุ่ม
    topupData.pending[id] = { userId, amount, points };
    saveTopup();
    await postToLog({
        embeds: [new EmbedBuilder().setColor('#F1C40F').setTitle('💳 พบการเติมเครดิต — รอยืนยัน')
            .setDescription(`ลูกค้า: <@${userId}>\nเติม **${baht(amount)}** → จะได้ **+${points} แต้ม**\n${detail}\n\n_ตรวจให้ตรงกับรายการต้นทางแล้วกดปุ่มเพื่อให้แต้ม_`)],
        components: [new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`topup_give:${id}`).setLabel('ให้แต้ม').setEmoji('✅').setStyle(ButtonStyle.Success))]
    });
}

const TOPUP_SOURCE_TEXT = { truemoney: 'TrueMoney (ซองของขวัญ)', slipok: 'พร้อมเพย์ (สลิป)', admin: 'แอดมินเติมให้ (/addcredit)' };

/**
 * เรียกโดยระบบหน้าร้าน (customerShop.js) ทุกครั้งที่เติมเครดิตเข้ากระเป๋าลูกค้าสำเร็จ
 * (TrueMoney / สลิปพร้อมเพย์ / แอดมินเติม / กู้รายการค้างหลังบอทเริ่มใหม่) — กฎเดิมทุกอย่าง: 1 เครดิต = TOPUP_POINTS_PER_CREDIT แต้ม,
 * ให้แต้มกับ "ลูกค้าผู้รับเครดิต", โหมดตรวจก่อน/อัตโนมัติตาม /topupauto, กันให้แต้มซ้ำด้วยเลขอ้างอิง
 */
async function handleBoostTopup({ userId, amount, source, transRef, recovered }) {
    try {
        if (!userId || !(amount > 0)) return;
        if (amount > TOPUP_MAX_AMOUNT) {
            await postToLog({ content: `🔎 **เติมเครดิตยอดสูงผิดปกติ** (${baht(amount)} ของ <@${userId}>) — ยังไม่ได้ให้แต้ม ให้ใช้ \`/addpoints\` เองได้หากถูกต้อง` });
            return;
        }
        if (transRef) {
            const key = `ref:${transRef}`;
            if (topupData.seen.includes(key)) return;
            topupData.seen.push(key);
            if (topupData.seen.length > 500) topupData.seen.shift();
        }
        const id = `bt${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        const detail = `ช่องทาง: ${TOPUP_SOURCE_TEXT[source] || source || 'ไม่ระบุ'}${recovered ? ' (กู้หลังบอทเริ่มใหม่)' : ''}`
                     + (transRef ? `\nอ้างอิง: \`${transRef}\`` : '');
        await processTopup({ id, userId, amount, detail });
    } catch (err) {
        console.error('⚠️ ให้แต้มจากเติมเครดิต (ระบบหน้าร้าน) ไม่สำเร็จ:', err);
        await postToLog({ content: `⚠️ **ให้แต้มจากการเติมเครดิตไม่สำเร็จ** (ลูกค้า <@${userId}> เติม ${baht(amount)}) — ให้ใช้ \`/addpoints\` เอง` }).catch(() => {});
    }
}

// ข้อความ log จากบอท/เว็บฮุก "ตัวอื่น" ในห้อง TOPUP_CHANNEL_ID (ข้อความของบอทตัวนี้เองไม่ต้องอ่าน — ระบบหน้าร้านส่งตรงผ่าน handleBoostTopup แล้ว กันให้แต้มซ้ำ)
client.on(Events.MessageCreate, async (message) => {
    if (message.channelId !== TOPUP_CHANNEL_ID) return;
    if (message.author.id === client.user.id) return;
    if (!(message.author.bot || message.webhookId)) return;   // สนใจเฉพาะข้อความจากบอท/เว็บฮุก
    try {
        if (topupData.seen.includes(message.id)) return;
        topupData.seen.push(message.id);
        if (topupData.seen.length > 500) topupData.seen.shift();

        const text   = flattenMessage(message);
        const parsed = parseTopup(text);
        const link   = message.url;

        if (parsed.error) {
            saveTopup();
            await postToLog({ content: `🔎 **อ่านข้อความเติมเงินไม่ออก** (${parsed.error}) — ยังไม่ได้ให้แต้ม ให้ใช้ \`/addpoints\` เองได้\n${link}\n\`\`\`\n${text.slice(0, 900)}\n\`\`\`` });
            return;
        }
        await processTopup({ id: message.id, userId: parsed.userId, amount: parsed.amount, detail: link });
    } catch (err) {
        console.error('⚠️ อ่านข้อความเติมเครดิตไม่สำเร็จ:', err);
    }
});

/** ปุ่ม "ให้แต้ม" บนข้อความตัวอย่าง (เฉพาะแอดมิน) */
async function handleTopupButton(interaction) {
    if (!interaction.isButton() || !interaction.customId.startsWith('topup_give:')) return false;
    if (!interaction.member?.roles?.cache?.has(ADMIN_ROLE_ID)) {
        await interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นครับ', flags: MessageFlags.Ephemeral });
        return true;
    }
    const id = interaction.customId.split(':')[1];
    const p  = topupData.pending[id];
    if (!p) { await interaction.reply({ content: 'รายการนี้ให้แต้มไปแล้ว หรือไม่พบข้อมูล', flags: MessageFlags.Ephemeral }); return true; }

    delete topupData.pending[id];   // ลบก่อนให้แต้ม กันกดซ้ำสองครั้งได้แต้มซ้ำ
    saveTopup();
    try {
        const r = await awardTopup(p.userId, p.amount, '');
        await interaction.update({
            embeds: [new EmbedBuilder().setColor('#2ECC71').setTitle('💳 ให้แต้มจากการเติมเครดิตแล้ว')
                .setDescription(`ลูกค้า: <@${p.userId}>\nเติม **${baht(p.amount)}** → ได้ **+${r.points} แต้ม** (แต้มคงเหลือ ${r.after})\nโดย ${interaction.user}`)],
            components: []
        });
    } catch (err) {
        topupData.pending[id] = p; saveTopup();   // พลาด → คืนรายการให้กดใหม่ได้
        console.error('❌ ให้แต้มจากเติมเครดิตไม่สำเร็จ:', err);
        await interaction.reply({ content: '❌ ให้แต้มไม่สำเร็จ ลองกดใหม่อีกครั้ง', flags: MessageFlags.Ephemeral });
    }
    return true;
}

// ════════════════════════════════════════════════════════════
//  สำรองข้อมูล (GitHub + ห้องดิส) + กู้คืนอัตโนมัติ — กันข้อมูลหายตอน Deploy/Redeploy
//  โฮสต์ล้างโฟลเดอร์บอททุกครั้งที่ Deploy → ไฟล์แต้ม/ยอดขายที่บอทสร้างเองจะหาย
//  บอทจึงส่งสำเนาข้อมูลทั้งหมดไปเก็บข้างนอก "ทุกครั้งที่มีการเปลี่ยนแปลง" แล้วตอนเปิดบอทใหม่
//  ถ้าเจอว่าโฟลเดอร์ถูกล้าง จะดึงสำเนาล่าสุดกลับมาให้เอง
//   ① GitHub (แนะนำ) : ตั้ง GITHUB_TOKEN + GITHUB_BACKUP_REPO  → ไฟล์ backup.json ในรีโพส่วนตัวสำหรับเก็บข้อมูลโดยเฉพาะ
//   ② ห้องดิส (ทางเลือก) : ตั้ง BACKUP_CHANNEL_ID → ส่งไฟล์สำเนาเข้าห้องส่วนตัว
//  ตั้งอย่างใดอย่างหนึ่งหรือทั้งสองก็ได้ — ตอนกู้คืนจะเลือกสำเนาที่ใหม่ที่สุด
// ════════════════════════════════════════════════════════════
const GITHUB_TOKEN       = process.env.GITHUB_TOKEN || '';          // โทเค็นที่มีสิทธิ์ Contents: Read and write เฉพาะรีโพข้อมูล
const GITHUB_BACKUP_REPO = process.env.GITHUB_BACKUP_REPO || '';    // เช่น KIw888w/ticketbot-data  (ต้องเป็นรีโพ "ส่วนตัว" และแยกจากรีโพบอท)
const GITHUB_BACKUP_PATH = 'backup.json';
const BACKUP_CHANNEL_ID  = process.env.BACKUP_CHANNEL_ID || '';     // ไอดีห้องสำรองข้อมูลในดิส (ห้องส่วนตัว เห็นเฉพาะแอดมิน!)
const BACKUP_KEEP        = 10;                                      // ห้องดิส: เก็บสำเนาล่าสุดกี่ชุด
const BACKUP_DEBOUNCE_MS = 20 * 1000;                               // รอ 20 วินาทีหลังมีการแก้ข้อมูล แล้วสำรอง (รวมหลายการแก้ติดกันเป็นชุดเดียว)
const BACKUP_MARKER      = './.backup_stamp';                       // ไฟล์หมายเหตุ "โฟลเดอร์นี้มีข้อมูลจริงอยู่" — ถ้าหาย = โฟลเดอร์ถูกล้าง
const BACKUP_TAG         = '💾 BACKUP';

const githubOn = () => !!(GITHUB_TOKEN && GITHUB_BACKUP_REPO);
const backupOn = () => githubOn() || !!BACKUP_CHANNEL_ID;

let backupReady   = false;   // true เมื่อเช็ค/กู้คืนตอนเปิดบอทเสร็จแล้ว (กันสำรองข้อมูลเปล่าทับของดี)
let backupTimer   = null;
let backupRunning = false;
let backupAgain   = false;

function backupFileMap() {   // ชื่อใน backup → path จริง
    return {
        'points.json':         POINTS_FILE,
        'rewards.json':        REWARDS_FILE,
        'leaderboard.json':    LEADERBOARD_FILE,
        'shop.json':           SHOP_FILE,
        'active_tickets.json': TICKET_FILE,
        'review_count.json':   REVIEW_COUNT_FILE,
        'queue.txt':           QUEUE_FILE,
        'sales.json':          SALES_FILE,
        'invites.json':        INVITES_FILE,
        'monthly_report.json': MONTHLY_FILE,
        'sheet_sync.json':     SHEET_SYNC_FILE,
        'status_state.json':   STATUS_FILE,
        'rates.json':          RATES_FILE,
        'gift_rates.json':     GIFT_RATES_FILE,
        'topup.json':          TOPUP_FILE,
        'panels.json':         './panels.json'
    };
}

function scheduleBackup() {
    if (!backupOn() || !backupReady || backupTimer) return;
    backupTimer = setTimeout(() => {
        backupTimer = null;
        doBackup().catch(err => console.error('⚠️ สำรองข้อมูลไม่สำเร็จ:', err.message));
    }, BACKUP_DEBOUNCE_MS);
}

// ── ① GitHub ──
const ghUrl = () => `https://api.github.com/repos/${GITHUB_BACKUP_REPO}/contents/${GITHUB_BACKUP_PATH}`;
const ghHeaders = (extra = {}) => ({
    Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json',
    'User-Agent': 'discord-shop-bot', 'X-GitHub-Api-Version': '2022-11-28', ...extra
});
async function ghError(res) {
    const hint = res.status === 401 ? ' (โทเค็นผิด/หมดอายุ)' : res.status === 403 ? ' (โทเค็นไม่มีสิทธิ์ Contents: Read and write หรือเรียกถี่เกิน)' : res.status === 404 ? ' (ไม่พบรีโพ — เช็คชื่อรีโพและสิทธิ์โทเค็น)' : '';
    return new Error(`GitHub ตอบ ${res.status}${hint}: ${(await res.text()).slice(0, 120)}`);
}
async function githubPush(bundle, summary) {
    let sha;
    const cur = await fetch(ghUrl(), { headers: ghHeaders() });
    if (cur.ok) sha = (await cur.json()).sha;
    else if (cur.status !== 404) throw await ghError(cur);
    const res = await fetch(ghUrl(), {
        method: 'PUT', headers: ghHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
            message: `backup ${new Date().toISOString()} · ${summary}`,
            content: Buffer.from(JSON.stringify(bundle)).toString('base64'),
            ...(sha ? { sha } : {})
        })
    });
    if (!res.ok) throw await ghError(res);
}
async function githubFetchLatest() {
    const res = await fetch(ghUrl(), { headers: ghHeaders({ Accept: 'application/vnd.github.raw+json' }) });
    if (res.status === 404) return null;   // ยังไม่เคยสำรอง (หรือรีโพว่าง)
    if (!res.ok) throw await ghError(res);
    return await res.json();
}

// ── ② ห้องดิส ──
async function backupChannel() {
    if (!BACKUP_CHANNEL_ID) return null;
    return client.channels.fetch(BACKUP_CHANNEL_ID).catch(() => null);
}
async function discordPush(bundle, summary) {
    const ch = await backupChannel();
    if (!ch) throw new Error('ไม่พบห้องสำรองข้อมูล (เช็ค BACKUP_CHANNEL_ID และสิทธิ์ของบอท)');
    const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).replace(/[: ]/g, '-');
    await ch.send({
        content: `${BACKUP_TAG} · ${new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })} · ${summary}`,
        files: [new AttachmentBuilder(Buffer.from(JSON.stringify(bundle)), { name: `bot-backup-${stamp}.json` })],
        allowedMentions: { parse: [] }
    });
    const msgs = await ch.messages.fetch({ limit: 100 }).catch(() => null);
    if (msgs) {   // ลบสำเนาเก่าเกิน BACKUP_KEEP ชุด
        const mine = [...msgs.values()].filter(m => m.author.id === client.user.id && m.content.startsWith(BACKUP_TAG)).sort((a, b) => b.createdTimestamp - a.createdTimestamp);
        for (const old of mine.slice(BACKUP_KEEP)) await old.delete().catch(() => {});
    }
}
async function discordFetchLatest() {
    const ch = await backupChannel();
    if (!ch) throw new Error('ไม่พบห้องสำรองข้อมูล (เช็ค BACKUP_CHANNEL_ID และสิทธิ์ของบอท)');
    const msgs = await ch.messages.fetch({ limit: 100 });
    const latest = [...msgs.values()]
        .filter(m => m.author.id === client.user.id && m.content.startsWith(BACKUP_TAG) && m.attachments.size)
        .sort((a, b) => b.createdTimestamp - a.createdTimestamp)[0];
    if (!latest) return null;
    const res = await fetch(latest.attachments.first().url);
    if (!res.ok) throw new Error(`ดาวน์โหลดไฟล์สำรองไม่ได้ (HTTP ${res.status})`);
    return await res.json();
}

// ── สำรอง / ดึงสำเนา ──
/** สำรองเข้าทุกที่ที่ตั้งไว้ — สำเร็จอย่างน้อย 1 ที่ถือว่าผ่าน (คืนรายงานรายที่) */
async function doBackup() {
    if (!backupOn()) throw new Error('ยังไม่ได้ตั้ง GITHUB_TOKEN + GITHUB_BACKUP_REPO หรือ BACKUP_CHANNEL_ID');
    if (backupRunning) { backupAgain = true; return { skipped: true }; }
    backupRunning = true;
    try {
        const files = {};
        for (const [name, path] of Object.entries(backupFileMap())) {
            try { if (fs.existsSync(path)) files[name] = fs.readFileSync(path, 'utf8'); } catch { /* ข้ามไฟล์ที่อ่านไม่ได้ */ }
        }
        const bundle  = { version: 2, ts: Date.now(), files };
        const summary = `ลูกค้า ${Object.keys(pointsData).length} คน · ยอดขาย ${salesData.length} รายการ`;
        const report = [];
        if (githubOn())        { try { await githubPush(bundle, summary);  report.push({ to: 'GitHub', ok: true }); } catch (err) { report.push({ to: 'GitHub', ok: false, msg: err.message }); } }
        if (BACKUP_CHANNEL_ID) { try { await discordPush(bundle, summary); report.push({ to: 'ห้องสำรองดิส', ok: true }); } catch (err) { report.push({ to: 'ห้องสำรองดิส', ok: false, msg: err.message }); } }
        for (const r of report) r.ok ? console.log(`💾 สำรองข้อมูลเข้า ${r.to} แล้ว (${summary})`) : console.error(`⚠️ สำรองเข้า ${r.to} ไม่สำเร็จ: ${r.msg}`);
        if (report.some(r => r.ok)) { try { fs.writeFileSync(BACKUP_MARKER, String(Date.now())); } catch { /* ไม่เป็นไร */ } }
        return { report, summary };
    } finally {
        backupRunning = false;
        if (backupAgain) { backupAgain = false; scheduleBackup(); }
    }
}

/** ดึงสำเนาที่ใหม่ที่สุดจากทุกที่ที่ตั้งไว้ (ไม่มีสำเนาเลย = null / ถ้าที่ไหนอ่านไม่ได้ และไม่เจอที่อื่น = throw) */
async function fetchLatestBackup() {
    const found = []; const errors = [];
    if (githubOn())        { try { const b = await githubFetchLatest();  if (b?.files) found.push({ bundle: b, from: 'GitHub' }); }       catch (err) { errors.push(`GitHub: ${err.message}`); } }
    if (BACKUP_CHANNEL_ID) { try { const b = await discordFetchLatest(); if (b?.files) found.push({ bundle: b, from: 'ห้องสำรองดิส' }); } catch (err) { errors.push(`ห้องสำรองดิส: ${err.message}`); } }
    if (found.length) {
        found.sort((a, b) => (b.bundle.ts || 0) - (a.bundle.ts || 0));
        return { bundle: found[0].bundle, at: found[0].bundle.ts, from: found[0].from };
    }
    if (errors.length) throw new Error(errors.join(' | '));
    return null;
}

/** เขียนไฟล์จากสำเนาลงโฟลเดอร์ แล้วโหลดเข้าหน่วยความจำใหม่ */
function applyBackup(bundle) {
    const map = backupFileMap();
    for (const [name, text] of Object.entries(bundle.files || {})) {
        if (map[name]) fs.writeFileSync(map[name], text);
    }
    loadPersistentData();
    salesData    = loadJson(SALES_FILE, []);
    inviteData   = loadJson(INVITES_FILE, {});
    monthlyState = loadJson(MONTHLY_FILE, { last: null });
    sheetState   = loadSheetState();
    migrateSalesSynced();   // สำเนาเก่าที่ยังไม่มีช่อง synced = ถือว่าส่งชีตแล้ว
    topupData    = { auto: false, seen: [], pending: {}, ...loadJson(TOPUP_FILE, {}) };
    try { if (fs.existsSync(STATUS_FILE)) statusState = { ...statusState, ...JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8')) }; } catch { /* ข้าม */ }
    try { fs.writeFileSync(BACKUP_MARKER, String(Date.now())); } catch { /* ไม่เป็นไร */ }
}

/** เรียกตอนบอทเปิด: ถ้าโฟลเดอร์ถูกล้าง (ไม่มีไฟล์หมายเหตุ) และมีสำเนา → กู้คืนให้ */
async function restoreFromBackupIfNeeded() {
    if (!backupOn()) {
        console.log('⚠️ ยังไม่ได้ตั้งการสำรองข้อมูล (GITHUB_TOKEN + GITHUB_BACKUP_REPO หรือ BACKUP_CHANNEL_ID) — ถ้าโฮสต์ล้างไฟล์ตอน Deploy ข้อมูลแต้ม/ยอดขายจะหาย');
        return;
    }
    try {
        if (!fs.existsSync(BACKUP_MARKER)) {   // โฟลเดอร์ใหม่/ถูกล้าง
            const found = await fetchLatestBackup();
            if (found) {
                applyBackup(found.bundle);
                const when = new Date(found.at).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
                console.log(`♻️ กู้คืนข้อมูลจากสำเนาแล้ว (จาก${found.from} · เมื่อ ${when}) · ลูกค้า ${Object.keys(pointsData).length} คน`);
                await noteToSalesLog(`♻️ บอทเริ่มใหม่และ**กู้คืนข้อมูลจากสำเนา**แล้ว (จาก${found.from} · เมื่อ ${when}) · ลูกค้า ${Object.keys(pointsData).length} คน — ถ้าเลขไม่ตรงกับที่คาด ตรวจก่อนใช้งานต่อ`);
            } else {
                console.log('ℹ️ ยังไม่มีสำเนาเก่า — ใช้ข้อมูลที่มีอยู่ในโฟลเดอร์ แล้วเริ่มสำรองจากนี้');
            }
        }
        backupReady = true;
        scheduleBackup();   // สำรองชุดแรกของรอบนี้
    } catch (err) {
        backupReady = false;   // เช็คไม่สำเร็จ → ไม่สำรองทับ กันเอาข้อมูลเปล่าไปแทนของดี
        console.error('⚠️ เช็ค/กู้คืนสำเนาตอนเปิดบอทไม่สำเร็จ ปิดการสำรองในรอบนี้ไว้ก่อน:', err.message);
    }
}
setInterval(() => { if (backupReady) scheduleBackup(); }, 6 * 60 * 60 * 1000);   // กันพลาด: อย่างน้อยทุก 6 ชม.

// ════════════════════════════════════════════════════════════
//  SLASH COMMANDS (แทนคำสั่ง ! เดิมทั้งหมด)
//  ทุกคำสั่งใช้ได้เฉพาะคนที่มี ADMIN_ROLE_ID
// ════════════════════════════════════════════════════════════
const RATE_TYPE_OPT = o => o.setName('type').setDescription('ประเภทเรท (ไม่ใส่ = เมลพาส)').setRequired(false)
    .addChoices({ name: 'เมลพาส', value: 'mail' }, { name: 'ลิงก์กิฟต์', value: 'gift' });
// ════════════════════════════════════════════════════════════
//  พาเนล "เอมเบด + เมนูเลือกหัวข้อ" ที่แก้ไขจากในดิสได้  →  /panel name:<ชื่อ>
//  ✏️ เนื้อหา · 📋 ตัวเลือกเมนู · ⚙️ อื่นๆ · 📤 ส่ง/อัปเดต  (เก็บใน panels.json)
// ════════════════════════════════════════════════════════════
/**
 * @param client  discord.js Client
 * @param opts.file       ไฟล์เก็บข้อมูล (ค่าเริ่มต้น ./panels.json)
 * @param opts.isAdmin    (member) => boolean  ใครแก้พาเนลได้ (ค่าเริ่มต้น = สิทธิ์ Administrator)
 * @param opts.onSelect   async (interaction, panel, option) => true  ถ้าอยากให้ตัวเลือกไหน "ทำอย่างอื่น"
 *                        เช่น เปิดตั๋ว / ให้ยศ  (คืน true = จัดการเองแล้ว บอทจะไม่ตอบข้อความตอบกลับ)
 * @param opts.save       (file, text) => void  ถ้าอยากใช้ writeAtomic ของบอทเดิม (ไม่ใส่ = เขียนไฟล์ตรงๆ)
 */
function setupPanelEditor(client, opts = {}) {
    const FILE    = opts.file || './panels.json';
    const isAdmin = opts.isAdmin || ((m) => !!m?.permissions?.has(PermissionFlagsBits.Administrator));
    const onSelect = opts.onSelect || null;
    const EPH = MessageFlags.Ephemeral;

    // ───────── เก็บข้อมูล ─────────
    let panels = {};
    try { if (fs.existsSync(FILE)) panels = JSON.parse(fs.readFileSync(FILE, 'utf8')); }
    catch (err) { console.error(`❌ อ่าน ${FILE} ไม่ได้:`, err.message); }

    function save() {
        const text = JSON.stringify(panels, null, 2);
        if (opts.save) return opts.save(FILE, text);
        const tmp = FILE + '.tmp';
        fs.writeFileSync(tmp, text);
        fs.renameSync(tmp, FILE);
    }

    const newPanel = () => ({
        color: '#F5B041',
        title: '📌 หัวข้อพาเนล',
        description: 'กดปุ่ม ✏️ เนื้อหา เพื่อแก้ข้อความตรงนี้ได้เลยครับ',
        thumbnail: '', image: '', footer: '',
        placeholder: 'เลือกหัวข้อ...',
        options: [{ emoji: '📌', label: 'ตัวเลือกที่ 1', desc: 'คำอธิบายสั้นๆ', rTitle: 'ตัวเลือกที่ 1', rDesc: 'แก้ข้อความที่แสดงตอนกดเลือกได้ที่เมนู 🎯 แก้ตัวเลือก', rImage: '' }],
        channelId: '', messageId: ''
    });

    // ───────── ตัวช่วย ─────────
    const isUrl = (s) => /^https?:\/\/\S+$/i.test(s);

    /** '🎫 ชื่อ' → { emoji:'🎫', label:'ชื่อ' } (รองรับอีโมจิเซิร์ฟเวอร์ <a:ชื่อ:id> ด้วย) */
    function splitLeadingEmoji(text) {
        const t = String(text ?? '').trim();
        const m = /^(<a?:\w+:\d+>|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)\s*/u.exec(t);
        return m ? { emoji: m[1], label: t.slice(m[0].length).trim() } : { emoji: '', label: t };
    }

    /** ข้อความอีโมจิ → object ที่ discord รับ */
    function emojiObj(raw) {
        const s = String(raw || '').trim();
        if (!s) return undefined;
        const c = /^<(a?):(\w+):(\d+)>$/.exec(s);
        if (c) return { id: c[3], name: c[2], animated: !!c[1] };
        return { name: s };
    }

    /** 1 บรรทัด = 1 ตัวเลือก  [อีโมจิ] ชื่อ | คำอธิบาย  — ข้อความตอบของตัวเลือกเดิมจะถูกพ่วงไปให้ (จับจากชื่อเดิม / ตำแหน่งเดิม) */
    function parseOptions(text, old = []) {
        const parsed = [], errors = [];
        String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
            const line = raw.trim();
            if (!line) return;
            const parts = line.split('|');
            const { emoji, label } = splitLeadingEmoji(parts[0]);
            if (!label) { errors.push(`บรรทัด ${i + 1}: ไม่มีชื่อตัวเลือก`); return; }
            if (parsed.length >= 25) { errors.push('ตัดตัวเลือกที่เกิน 25 อันออก'); return; }
            parsed.push({ emoji, label: label.slice(0, 100), desc: (parts[1] ?? '').trim().slice(0, 100) });
        });
        const claimed = new Set();
        parsed.forEach(n => { const j = old.findIndex((o, k) => !claimed.has(k) && o.label === n.label); if (j >= 0) { claimed.add(j); n._from = j; } });
        parsed.forEach((n, i) => { if (n._from === undefined && old[i] && !claimed.has(i)) { claimed.add(i); n._from = i; } });
        const options = parsed.map(n => {
            const o = n._from !== undefined ? old[n._from] : null;
            delete n._from;
            return { ...(o ? { reply: o.reply, rTitle: o.rTitle, rDesc: o.rDesc, rImage: o.rImage } : {}), ...n };
        });
        return { options, errors: [...new Set(errors)] };
    }

    const optionsToText = (opts_) =>
        opts_.map(o => `${o.emoji ? o.emoji + ' ' : ''}${o.label}${o.desc ? ' | ' + o.desc : ''}`).join('\n');

    const hasResponse = (o) => !!(o.rTitle || o.rDesc || o.rImage || o.reply);

    /** ข้อความที่แสดงตอนกดเลือก (เอมเบดเฉพาะคนกด) — ใช้สี/โลโก้เดียวกับพาเนล */
    function responsePayload(p, o) {
        if (o.rTitle || o.rDesc || o.rImage) {
            const e = new EmbedBuilder().setColor(/^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#F5B041');
            if (o.rTitle) e.setTitle(o.rTitle.slice(0, 256));
            e.setDescription((o.rDesc || '').slice(0, 4096) || '\u200b');
            if (p.thumbnail !== 'none') e.setThumbnail(p.thumbnail || client.user.displayAvatarURL({ size: 256 }));
            if (o.rImage) e.setImage(o.rImage);
            return { embeds: [e] };
        }
        return { content: (o.reply || `เลือก ${o.label}`).replace(/\\n/g, '\n') };   // ตัวเลือกรุ่นเก่าที่เป็นข้อความล้วน
    }

    // ───────── สร้างหน้าตาพาเนล ─────────
    function buildEmbed(p) {
        const e = new EmbedBuilder().setColor(/^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#F5B041');
        if (p.title) e.setTitle(p.title.slice(0, 256));
        e.setDescription((p.description || '').slice(0, 4096) || '\u200b');
        if (p.thumbnail !== 'none') e.setThumbnail(p.thumbnail || client.user.displayAvatarURL({ size: 256 }));
        if (p.image)  e.setImage(p.image);
        if (p.footer) e.setFooter({ text: p.footer.slice(0, 2048) });
        return e;
    }

    function buildMenuRow(p, customId) {
        if (!p.options.length) return null;
        const menu = new StringSelectMenuBuilder()
            .setCustomId(customId)
            .setPlaceholder((p.placeholder || 'เลือกหัวข้อ...').slice(0, 150))
            .addOptions(p.options.map((o, i) => {
                const opt = { label: o.label, value: `o${i}` };
                if (o.desc)  opt.description = o.desc;
                const em = emojiObj(o.emoji);
                if (em) opt.emoji = em;
                return opt;
            }));
        return new ActionRowBuilder().addComponents(menu);
    }

    function livePayload(id) {
        const p = panels[id];
        const row = buildMenuRow(p, `pe_sel:${id}`);
        return { embeds: [buildEmbed(p)], components: row ? [row] : [] };
    }

    function editorPayload(id, notice = '') {
        const p = panels[id];
        const preview = buildMenuRow(p, `pe_try:${id}`);
        const btn = (cid, label, emoji, style = ButtonStyle.Secondary) =>
            new ButtonBuilder().setCustomId(`${cid}:${id}`).setLabel(label).setEmoji(emoji).setStyle(style);
        return {
            content:
                `**🛠️ แก้ไขพาเนล** \`${id}\` → ` + (p.channelId ? `<#${p.channelId}>` : '*(ยังไม่ได้เลือกห้อง)*') +
                (p.messageId ? ' · ส่งแล้ว (กด 📤 = แก้ข้อความเดิม)' : '') +
                `\n-# ลองกดเลือกในเมนูตัวอย่างเพื่อทดสอบ · แก้ชื่อ/ข้อความตอบของแต่ละหัวข้อที่เมนู 🎯` +
                (p.options.some(o => !hasResponse(o)) ? `\n⚠️ ยังไม่ได้ตั้งข้อความตอบ: ${p.options.filter(o => !hasResponse(o)).map(o => o.label).join(', ').slice(0, 300)}` : '') +
                (notice ? `\n${notice}` : ''),
            embeds: [buildEmbed(p)],
            components: [
                ...(preview ? [preview] : []),
                ...(p.options.length ? [new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder().setCustomId(`pe_pick:${id}`)
                        .setPlaceholder('🎯 แก้ตัวเลือก (ชื่อ / ข้อความที่แสดงตอนกด)...')
                        .addOptions(p.options.map((o, k) => {
                            const opt = { label: o.label.slice(0, 100), value: `o${k}`, description: hasResponse(o) ? 'แก้ชื่อ + ข้อความตอบ' : '⚠️ ยังไม่ได้ตั้งข้อความตอบ' };
                            const em = emojiObj(o.emoji); if (em) opt.emoji = em;
                            return opt;
                        })))] : []),
                new ActionRowBuilder().addComponents(
                    new ChannelSelectMenuBuilder().setCustomId(`pe_chan:${id}`)
                        .setPlaceholder('📌 เลือกห้องที่จะส่งพาเนล...')
                        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                        .setMinValues(1).setMaxValues(1)
                ),
                new ActionRowBuilder().addComponents(
                    btn('pe_edit', 'เนื้อหา', '✏️', ButtonStyle.Primary),
                    btn('pe_opts', 'ตัวเลือกเมนู', '📋', ButtonStyle.Primary),
                    btn('pe_more', 'อื่นๆ', '⚙️'),
                    btn('pe_send', p.messageId ? 'อัปเดต' : 'ส่ง', '📤', ButtonStyle.Success).setDisabled(!p.channelId),
                    btn('pe_close', 'ปิด', '✖️', ButtonStyle.Danger)
                )
            ]
        };
    }

    // ───────── หน้าต่างแก้ไข (Modal) ─────────
    const field = (customId, label, style, value, max, placeholder, required = false) => {
        const input = new TextInputBuilder().setCustomId(customId).setLabel(label.slice(0, 45))
            .setStyle(style).setRequired(required).setMaxLength(max);
        if (value)       input.setValue(String(value).slice(0, max));
        if (placeholder) input.setPlaceholder(placeholder.slice(0, 100));
        return new ActionRowBuilder().addComponents(input);
    };
    const S = TextInputStyle.Short, P = TextInputStyle.Paragraph;

    const embedModal = (id) => { const p = panels[id]; return new ModalBuilder()
        .setCustomId(`pe_m_edit:${id}`).setTitle('✏️ แก้ไขเนื้อหาพาเนล').addComponents(
            field('title',  'หัวข้อ', S, p.title, 256),
            field('desc',   'รายละเอียด', P, p.description, 4000),
            field('color',  'สี (hex เช่น #FFB6C1)', S, p.color, 7),
            field('image',  'ลิงก์รูปแบนเนอร์ (ว่าง = ไม่มีรูป)', S, p.image, 500, 'https://...'),
            field('footer', 'ข้อความท้าย (Footer)', S, p.footer, 100)); };

    const optsModal = (id) => new ModalBuilder()
        .setCustomId(`pe_m_opts:${id}`).setTitle('📋 เพิ่ม/ลบ/เรียง/เปลี่ยนชื่อตัวเลือก').addComponents(
            field('lines', '1 บรรทัด = 1 ตัวเลือก (สูงสุด 25)', P, optionsToText(panels[id].options), 4000,
                  '🛒 ชื่อตัวเลือก | คำอธิบายใต้ชื่อ'));

    const optModal = (id, k) => { const o = panels[id].options[k]; return new ModalBuilder()
        .setCustomId(`pe_m_opt:${id}:${k}`).setTitle('🎯 แก้ตัวเลือก').addComponents(
            field('label', 'ชื่อในเมนู (ใส่อีโมจิหน้าชื่อได้)', S, `${o.emoji ? o.emoji + ' ' : ''}${o.label}`, 100, '🛒 สั่งของดิสคอร์ด / เกม', true),
            field('desc',  'คำอธิบายใต้ชื่อในเมนู', S, o.desc, 100),
            field('rtitle', 'หัวข้อข้อความที่แสดงตอนกด', S, o.rTitle, 256, 'เช่น 🪙 เรทราคา Robux'),
            field('rdesc',  'รายละเอียดที่แสดงตอนกด (ใช้ # ## -# ได้)', P, o.rDesc ?? o.reply, 4000, '## เรทราคา\n100 R$ = 35฿ ...'),
            field('rimage', 'ลิงก์รูปในข้อความ (ว่าง = ไม่มีรูป)', S, o.rImage, 500, 'https://...')); };

    const moreModal = (id) => { const p = panels[id]; return new ModalBuilder()
        .setCustomId(`pe_m_more:${id}`).setTitle('⚙️ ตั้งค่าอื่นๆ').addComponents(
            field('thumb', 'ลิงก์โลโก้มุมขวาบน (ว่าง=รูปบอท · none=ไม่มี)', S, p.thumbnail, 500, 'https://...'),
            field('ph',    'ข้อความบนเมนู (Placeholder)', S, p.placeholder, 150)); };

    // ───────── ตัวจัดการ interaction ─────────
    const tell = (i, content) => i.reply({ content, flags: EPH });
    const validId = (s) => /^[a-z0-9_-]{1,20}$/.test(s);

    async function handleSlash(i) {
        if (!i.inGuild()) return tell(i, '❌ ใช้ได้เฉพาะในเซิร์ฟเวอร์ครับ');
        if (!isAdmin(i.member)) return tell(i, '❌ เฉพาะแอดมินเท่านั้น');

        const id = i.options.getString('name', true).trim().toLowerCase();
        if (!validId(id)) return tell(i, '❌ ชื่อพาเนลใช้ได้เฉพาะ a-z 0-9 _ - ไม่เกิน 20 ตัว เช่น `shop` หรือ `help`');

        const created = !panels[id];
        if (created) panels[id] = newPanel();
        const ch = i.options.getChannel('channel');
        if (ch && ch.id !== panels[id].channelId) { panels[id].channelId = ch.id; panels[id].messageId = ''; }
        if (created || ch) save();

        return i.reply({ ...editorPayload(id, created ? '🆕 สร้างพาเนลใหม่แล้ว' : ''), flags: EPH });
    }

    async function handleComponent(i) {
        const [action, id] = i.customId.split(':');
        if (!action.startsWith('pe_')) return false;

        // ── เมนูจริงบนพาเนลที่ส่งแล้ว (ทุกคนกดได้) ──
        if (action === 'pe_sel') {
            const p = panels[id];
            const o = p?.options[Number(String(i.values[0]).slice(1))];
            if (!p || !o) { await tell(i, '⚠️ พาเนลนี้เพิ่งถูกแก้ไข กรุณากดเลือกอีกครั้งครับ'); return true; }
            const handled = onSelect ? await onSelect(i, { id, ...p }, o) : false;
            if (!handled) await i.reply({ ...responsePayload(p, o), flags: EPH, allowedMentions: { parse: [] } });
            i.message.edit({ components: i.message.components }).catch(() => {});   // รีเซ็ตเมนู กดเลือกซ้ำได้
            return true;
        }

        // ── ต่อจากนี้เฉพาะแอดมิน ──
        if (!isAdmin(i.member)) { await tell(i, '❌ เฉพาะแอดมินเท่านั้น'); return true; }
        const p = panels[id];
        if (!p) { await (i.isMessageComponent() ? i.update({ content: '⌛ ไม่พบพาเนลนี้ — เริ่มใหม่ด้วย `/panel`', embeds: [], components: [] }) : tell(i, '⌛ ไม่พบพาเนลนี้')); return true; }

        // ทดสอบเมนูตัวอย่าง
        if (action === 'pe_try') {
            const o = p.options[Number(String(i.values[0]).slice(1))];
            await i.update(editorPayload(id));   // รีเซ็ตเมนูตัวอย่าง
            if (o) await i.followUp({ ...responsePayload(p, o), flags: EPH, allowedMentions: { parse: [] } });
            return true;
        }

        if (action === 'pe_pick') {
            const k = Number(String(i.values[0]).slice(1));
            if (!p.options[k]) { await i.update(editorPayload(id, '⚠️ ไม่พบตัวเลือกนี้')); return true; }
            await i.showModal(optModal(id, k));
            return true;
        }

        if (action === 'pe_chan') {
            const chId = i.values[0];
            if (chId !== p.channelId) { p.channelId = chId; p.messageId = ''; save(); }
            await i.update(editorPayload(id));
            return true;
        }

        if (action === 'pe_edit') { await i.showModal(embedModal(id)); return true; }
        if (action === 'pe_opts') { await i.showModal(optsModal(id)); return true; }
        if (action === 'pe_more') { await i.showModal(moreModal(id)); return true; }

        if (action === 'pe_close') {
            await i.update({ content: '✅ ปิดหน้าแก้ไขแล้ว (ข้อมูลบันทึกไว้ — เปิดใหม่ด้วย `/panel`)', embeds: [], components: [] });
            return true;
        }

        if (action === 'pe_send') {
            const ch = p.channelId && await i.guild.channels.fetch(p.channelId).catch(() => null);
            if (!ch?.isTextBased()) { await tell(i, '❌ ห้องที่เลือกส่งข้อความไม่ได้ กรุณาเลือกห้องใหม่'); return true; }
            const need = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];
            if (!ch.permissionsFor(i.guild.members.me)?.has(need)) { await tell(i, `❌ บอทไม่มีสิทธิ์ส่งในห้อง <#${ch.id}>`); return true; }

            await i.deferUpdate();
            let notice;
            try {
                const old = p.messageId ? await ch.messages.fetch(p.messageId).catch(() => null) : null;
                if (old) { await old.edit(livePayload(id)); notice = `✅ อัปเดตพาเนลเดิมแล้ว → ${old.url}`; }
                else { const sent = await ch.send(livePayload(id)); p.messageId = sent.id; save(); notice = `✅ ส่งพาเนลแล้ว → ${sent.url}`; }
            } catch (err) {
                console.error('❌ panelEditor ส่งไม่สำเร็จ:', err);
                notice = `❌ ส่งไม่สำเร็จ: ${String(err.message).slice(0, 150)}\n(ถ้าใช้อีโมจิเซิร์ฟเวอร์ ตรวจว่าบอทมองเห็นอีโมจินั้น)`;
            }
            await i.editReply(editorPayload(id, notice));
            return true;
        }
        return false;
    }

    async function handleModal(i) {
        const [action, id, idx] = i.customId.split(':');
        if (!action.startsWith('pe_m_')) return false;
        if (!isAdmin(i.member)) { await tell(i, '❌ เฉพาะแอดมินเท่านั้น'); return true; }
        const p = panels[id];
        if (!p) { await tell(i, '⌛ ไม่พบพาเนลนี้'); return true; }
        const get = (k) => i.fields.getTextInputValue(k).trim();
        const notes = [];

        if (action === 'pe_m_edit') {
            p.title = get('title'); p.description = get('desc'); p.footer = get('footer');
            const color = get('color');
            if (color) { if (/^#?[0-9a-f]{6}$/i.test(color)) p.color = '#' + color.replace('#', '').toUpperCase(); else notes.push('⚠️ สีไม่ถูกต้อง — ใช้สีเดิม'); }
            const image = get('image');
            if (!image) p.image = ''; else if (isUrl(image)) p.image = image; else { p.image = ''; notes.push('⚠️ ลิงก์รูปไม่ถูกต้อง — ไม่ใส่รูป'); }
        }
        if (action === 'pe_m_opts') {
            const { options, errors } = parseOptions(get('lines'), p.options);
            if (!options.length) notes.push('⚠️ ต้องมีอย่างน้อย 1 ตัวเลือก — ใช้ของเดิมไว้');
            else p.options = options;
            notes.push(...errors.map(e => `⚠️ ${e}`));
            if (options.length) notes.push(`📋 ตั้งตัวเลือกแล้ว ${options.length} อัน`);
        }
        if (action === 'pe_m_opt') {
            const o = p.options[Number(idx)];
            if (!o) notes.push('⚠️ ไม่พบตัวเลือกนี้ (อาจถูกลบไปแล้ว)');
            else {
                const { emoji, label } = splitLeadingEmoji(get('label'));
                if (label) { o.emoji = emoji; o.label = label.slice(0, 100); } else notes.push('⚠️ ชื่อว่าง — ใช้ชื่อเดิม');
                o.desc = get('desc').slice(0, 100);
                o.rTitle = get('rtitle'); o.rDesc = get('rdesc'); delete o.reply;
                const img = get('rimage');
                if (!img) o.rImage = ''; else if (isUrl(img)) o.rImage = img; else { o.rImage = ''; notes.push('⚠️ ลิงก์รูปไม่ถูกต้อง — ไม่ใส่รูป'); }
                notes.push(`🎯 บันทึก "${o.label}" แล้ว`);
            }
        }
        if (action === 'pe_m_more') {
            const t = get('thumb');
            if (!t) p.thumbnail = ''; else if (t.toLowerCase() === 'none') p.thumbnail = 'none';
            else if (isUrl(t)) p.thumbnail = t; else { p.thumbnail = ''; notes.push('⚠️ ลิงก์โลโก้ไม่ถูกต้อง — ใช้รูปบอท'); }
            p.placeholder = get('ph') || 'เลือกหัวข้อ...';
        }
        save();
        if (p.messageId) notes.push('💡 แก้แล้วแต่พาเนลในห้องยังเป็นของเดิม — กด 📤 อัปเดต เพื่อให้เปลี่ยนตาม');

        const payload = editorPayload(id, notes.join('\n'));
        if (i.isFromMessage()) await i.update(payload); else await i.reply({ ...payload, flags: EPH });
        return true;
    }

    client.on('interactionCreate', async (i) => {
        try {
            if (i.isChatInputCommand() && i.commandName === 'panel') return void await handleSlash(i);
            if (!i.customId?.startsWith('pe_')) return;
            if (i.isModalSubmit()) return void await handleModal(i);
            if (i.isMessageComponent()) return void await handleComponent(i);
        } catch (err) {
            console.error('❌ panelEditor:', err);
            const msg = { content: '❌ เกิดข้อผิดพลาด กรุณาลองใหม่', flags: EPH };
            try { (i.replied || i.deferred) ? await i.followUp(msg) : await i.reply(msg); } catch {}
        }
    });

    const command = new SlashCommandBuilder().setName('panel')
        .setDescription('สร้าง/แก้ไขพาเนลเมนูเลือกหัวข้อ (แก้เอมเบด + ตัวเลือกจากในดิสได้)')
        .addStringOption(o => o.setName('name').setDescription('ชื่อพาเนล (a-z 0-9 _ -) ชื่อใหม่ = สร้างใหม่ ชื่อเดิม = แก้ไข').setRequired(true).setMaxLength(20))
        .addChannelOption(o => o.setName('channel').setDescription('ห้องที่จะส่งพาเนล (เลือกทีหลังในหน้าแก้ไขก็ได้)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false));

    return { command, panels: () => panels };
}

const panelEditor = setupPanelEditor(client, {
    isAdmin: (member) => isAdmin(member),
    save:    (file, text) => writeAtomic(file, text),
    file:    './panels.json'
    // onSelect: async (i, panel, option) => { ... return true; }   ← ถ้าอยากให้ตัวเลือกไหนทำอย่างอื่น (เปิดตั๋ว/ให้ยศ)
});

const SLASH_COMMANDS = [
    panelEditor.command,
    new SlashCommandBuilder().setName('rate').setDescription('จัดการเรทราคากรอบรูป (เมลพาส / ลิงก์กิฟต์ แยกกัน)')
        .addSubcommand(s => s.setName('list').setDescription('ดูเรททั้งหมด')
            .addStringOption(RATE_TYPE_OPT))
        .addSubcommand(s => s.setName('add').setDescription('เพิ่ม/แก้เรทตามราคา Discord (ถ้ามีราคานี้อยู่แล้วจะแก้ให้)')
            .addIntegerOption(o => o.setName('discord_price').setDescription('ราคา Discord (ไม่มี Nitro)').setRequired(true).setMinValue(1))
            .addNumberOption(o => o.setName('price').setDescription('ราคาร้านขาย (ตามประเภทที่เลือก)').setRequired(true).setMinValue(0))
            .addIntegerOption(o => o.setName('bundle').setDescription('จำนวนชิ้นในบันเดิล (ไม่ใส่ = ชิ้นเดียว)').setRequired(false).setMinValue(2).setMaxValue(20))
            .addStringOption(RATE_TYPE_OPT))
        .addSubcommand(s => s.setName('bulk').setDescription('ตั้งหลายเรททีเดียว เช่น 250 60 ; 339 85 ; บันเดิล 4 ; 1000 230')
            .addStringOption(o => o.setName('text').setDescription('ราคาDiscord ราคาขาย คั่นแต่ละเรทด้วย ; · บันเดิลขึ้นต้น b3 หรือหัวข้อ "บันเดิล 3"').setRequired(true).setMaxLength(6000))
            .addStringOption(RATE_TYPE_OPT))
        .addSubcommand(s => s.setName('bulkdel').setDescription('ลบหลายเรททีเดียว เช่น 250 339 1010 ; b4 1000 1200 ; b3 ทั้งหมด')
            .addStringOption(o => o.setName('text').setDescription('ราคา Discord คั่นด้วยช่องว่าง/; · บันเดิลขึ้นต้น b3 · ลบทั้งหมวด: b3 ทั้งหมด').setRequired(true).setMaxLength(6000))
            .addStringOption(RATE_TYPE_OPT))
        .addSubcommand(s => s.setName('del').setDescription('ลบเรทตามราคา Discord')
            .addIntegerOption(o => o.setName('discord_price').setDescription('ราคา Discord ของเรทที่จะลบ').setRequired(true).setMinValue(1))
            .addIntegerOption(o => o.setName('bundle').setDescription('จำนวนชิ้นในบันเดิล (ไม่ใส่ = ชิ้นเดียว)').setRequired(false).setMinValue(2).setMaxValue(20))
            .addStringOption(RATE_TYPE_OPT)),

    new SlashCommandBuilder().setName('ratepanel').setDescription('โพสต์พาเนลจัดการเรทในห้องนี้ (เมลพาส หรือ ลิงก์กิฟต์)')
        .addStringOption(RATE_TYPE_OPT),
    new SlashCommandBuilder().setName('setupshop').setDescription('โพสต์พาเนลเปิดตั๋ว (เมนูเลือกหัวข้อ) ในห้องนี้'),

    new SlashCommandBuilder().setName('qr').setDescription('สร้าง QR พร้อมเพย์ตามยอดที่ระบุ')
        .addNumberOption(o => o.setName('amount').setDescription('ยอดเงิน (บาท)').setRequired(true).setMinValue(0.01))
        .addChannelOption(o => o.setName('channel').setDescription('ห้องปลายทาง (ไม่ใส่ = ห้องนี้)').addChannelTypes(ChannelType.GuildText)),

    new SlashCommandBuilder().setName('randompanel').setDescription('วางปุ่มสุ่มรางวัลในห้องนี้'),
    new SlashCommandBuilder().setName('shoppanel').setDescription('วางปุ่มร้านแลกของรางวัลในห้องนี้'),
    new SlashCommandBuilder().setName('stock').setDescription('ดูสต็อกร้านแลกของรางวัล'),

    new SlashCommandBuilder().setName('setstock').setDescription('ตั้งสต็อกร้านแลกของรางวัล')
        .addIntegerOption(o => o.setName('item').setDescription('สินค้า').setRequired(true)
            .addChoices(...SHOP_ITEMS.map((it, i) => ({ name: `${i + 1}. ${it.label}`, value: i }))))
        .addIntegerOption(o => o.setName('amount').setDescription('จำนวนสต็อก').setRequired(true).setMinValue(0)),

    new SlashCommandBuilder().setName('rewards').setDescription('ดูรายการรางวัลที่รอส่ง'),

    // ── ประกาศ + สถานะร้าน ──
    new SlashCommandBuilder().setName('embed').setDescription('สร้างประกาศ (Embed) พร้อมตัวอย่างก่อนส่ง')
        .addStringOption(o => o.setName('template').setDescription('หัวข้อที่จะใช้เลย (ไม่เลือก = แสดงเมนูให้เลือก)')
            .addChoices(...Object.entries(EMBED_TEMPLATES).map(([k, t]) => ({ name: `${t.icon} ${t.name}`.slice(0, 100), value: k }))))
        .addChannelOption(o => o.setName('channel').setDescription('ห้องที่จะส่งประกาศ (เปลี่ยนได้ในหน้าตัวอย่าง)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
    new SlashCommandBuilder().setName('checkshop').setDescription('เช็คข้อมูลร้าน Discord Shop ตอนนี้เลย (แอดมินเท่านั้น)'),
    new SlashCommandBuilder().setName('announcenew').setDescription('เปิดแผงเลือก/แก้ไขสินค้าที่จะประกาศ (ค้นจาก discord_shop.json)')
        .addStringOption(o => o.setName('type').setDescription('เลือกประเภทก่อนก็ได้ เช่น บันเดิล')
            .addChoices(
                { name: '📦 บันเดิล', value: 'Bundles' },
                { name: '🖼️ กรอบรูป', value: 'กรอบรูป' },
                { name: '🏷️ ป้ายชื่อ', value: 'ป้ายชื่อ' },
                { name: '✨ เอฟเฟกต์โปรไฟล์', value: 'เอฟเฟกต์โปรไฟล์' }))
        .addStringOption(o => o.setName('collection').setDescription('คอลแลกชั่น (เลือกจากรายการ) — ประกาศทุกสินค้าในคอลแลกชั่นนั้น').setAutocomplete(true))
        .addStringOption(o => o.setName('query').setDescription('พิมพ์ชื่อ/คอลเลกชัน แล้วเลือกจากรายการ (เว้นว่าง = ใช้ประเภทอย่างเดียว)').setAutocomplete(true)),
    new SlashCommandBuilder().setName('open').setDescription('ประกาศเปิดร้าน (ลบประกาศเก่า + เปลี่ยนชื่อห้องสถานะ)'),
    new SlashCommandBuilder().setName('close').setDescription('ประกาศปิดร้าน (ลบประกาศเก่า + เปลี่ยนชื่อห้องสถานะ)')
        .addStringOption(o => o.setName('note').setDescription('หมายเหตุ เช่น กลับมา 15:00').setMaxLength(100)),
    new SlashCommandBuilder().setName('statuspanel').setDescription('โพสต์แผงปุ่ม เปิด/ปิดร้านในห้องนี้'),
    new SlashCommandBuilder().setName('adminhelp').setDescription('ดูคำสั่งแอดมินทั้งหมด'),

    // ── ยอดขาย / พนักงาน ──
    new SlashCommandBuilder().setName('summary').setDescription('สรุปยอดขาย กำไร และโบนัสพนักงาน')
        .addStringOption(o => o.setName('period').setDescription('ช่วงเวลา (ไม่เลือก = สัปดาห์นี้)')
            .addChoices({ name: 'วันนี้', value: 'today' }, { name: 'สัปดาห์นี้ (จันทร์–อาทิตย์)', value: 'week' }, { name: 'เดือนนี้ (โบนัสสะสม)', value: 'month' }, { name: 'เดือนที่แล้ว (ยอดจ่ายโบนัส)', value: 'lastmonth' })),
    new SlashCommandBuilder().setName('setcost').setDescription('ใส่/แก้ต้นทุนของออเดอร์ (ตามเลขตั๋ว)')
        .addIntegerOption(o => o.setName('ticket').setDescription('เลขตั๋ว เช่น 21').setRequired(true).setMinValue(1))
        .addNumberOption(o => o.setName('cost').setDescription('ต้นทุน (บาท)').setRequired(true).setMinValue(0)),
    new SlashCommandBuilder().setName('setinviter').setDescription('ระบุว่าลูกค้าถูกเชิญโดยใคร (กรณีบอทไม่ได้บันทึกตอนเข้าเซิร์ฟ)')
        .addUserOption(o => o.setName('customer').setDescription('ลูกค้า').setRequired(true))
        .addUserOption(o => o.setName('inviter').setDescription('คนที่เชิญลูกค้าคนนี้').setRequired(true)),
    new SlashCommandBuilder().setName('topupauto').setDescription('เปิด/ปิด ให้แต้มอัตโนมัติจาก log เติมเครดิตของบอทบูส')
        .addBooleanOption(o => o.setName('enable').setDescription('True = ให้แต้มเองทันที / False = โพสต์ตัวอย่างให้กดยืนยันก่อน').setRequired(true)),
    new SlashCommandBuilder().setName('backup').setDescription('สำรองข้อมูลทั้งหมดเข้าห้องสำรองข้อมูลตอนนี้เลย'),
    new SlashCommandBuilder().setName('restorebackup').setDescription('กู้ข้อมูลจากสำเนาล่าสุดในห้องสำรอง (ทับข้อมูลปัจจุบันทั้งหมด!)')
        .addBooleanOption(o => o.setName('confirm').setDescription('ใส่ True เพื่อยืนยันว่าต้องการทับข้อมูลปัจจุบัน').setRequired(true)),
    new SlashCommandBuilder().setName('syncsheet').setDescription('ส่งยอดขายที่ยังไม่เคยซิงค์เข้า Google Sheets ตอนนี้เลย (บอทซิงค์เองทุกวัน 22:50)')
        .addBooleanOption(o => o.setName('all').setDescription('True = ส่งทุกรายการใหม่ทั้งหมด (ช้า) / ไม่ใส่ = ส่งเฉพาะรายการที่ยังไม่เคยซิงค์').setRequired(false)),

    // ให้บอทพิมพ์ข้อความแทน (เปิดกล่องพิมพ์ ขึ้นบรรทัดใหม่/ลิสต์ได้)
    new SlashCommandBuilder().setName('say').setDescription('ให้บอทพิมพ์ข้อความ (จะมีกล่องให้พิมพ์ข้อความ)')
        .addChannelOption(o => o.setName('channel').setDescription('ห้องที่จะส่ง (ไม่ใส่ = ห้องนี้)').addChannelTypes(ChannelType.GuildText))
        .addStringOption(o => o.setName('reply_to').setDescription('ตอบกลับข้อความไหน: ใส่ลิงก์ข้อความหรือไอดีข้อความ (ไม่ใส่ = ส่งเฉยๆ)')),

    // คลิกขวาที่ข้อความลูกค้า → แอป → ให้บอทตอบกลับ
    new ContextMenuCommandBuilder().setName('ให้บอทตอบกลับ').setType(ApplicationCommandType.Message),

    new SlashCommandBuilder().setName('pointlog').setDescription('ดูประวัติแต้มล่าสุด 10 รายการของลูกค้า')
        .addUserOption(o => o.setName('user').setDescription('ลูกค้า').setRequired(true)),

    new SlashCommandBuilder().setName('undo').setDescription('หักแต้มย้อนหลังตามเลขออเดอร์')
        .addStringOption(o => o.setName('order_no').setDescription('เลขออเดอร์').setRequired(true))
        .addBooleanOption(o => o.setName('force').setDescription('ฝืนหักแม้มีรางวัลที่ส่งไปแล้ว')),

    new SlashCommandBuilder().setName('topbuyer').setDescription('วางอันดับลูกค้าแบบเรียลไทม์ในห้องนี้ (แทนของเดิม)'),

    new SlashCommandBuilder().setName('points').setDescription('ดูแต้มของลูกค้า')
        .addUserOption(o => o.setName('user').setDescription('ลูกค้า').setRequired(true)),

    new SlashCommandBuilder().setName('addpoints').setDescription('บวกแต้มให้ลูกค้า')
        .addUserOption(o => o.setName('user').setDescription('ลูกค้า').setRequired(true))
        .addIntegerOption(o => o.setName('amount').setDescription('จำนวนแต้มที่จะบวก').setRequired(true).setMinValue(1))
        .addStringOption(o => o.setName('reason').setDescription('เหตุผล (ไม่ใส่ก็ได้)').setMaxLength(100)),

    new SlashCommandBuilder().setName('removepoints').setDescription('ลบ/หักแต้มลูกค้า')
        .addUserOption(o => o.setName('user').setDescription('ลูกค้า').setRequired(true))
        .addIntegerOption(o => o.setName('amount').setDescription('จำนวนแต้มที่จะหัก').setRequired(true).setMinValue(1))
        .addStringOption(o => o.setName('reason').setDescription('เหตุผล (ไม่ใส่ก็ได้)').setMaxLength(100))
];

/** ลงทะเบียนคำสั่ง / ให้ทุกเซิร์ฟเวอร์ที่บอทอยู่ (แบบ guild → ขึ้นทันที ไม่ต้องรอ) */
async function registerGuildCommands(guild) {
    const body  = SLASH_COMMANDS.map(c => c.toJSON());
    const names = new Set(body.map(c => c.name));
    // คำสั่งของระบบบูสต์/หน้าร้านรวมเข้ามาด้วย (guild.commands.set แทนที่ทั้งชุด จึงต้องส่งครบทุกคำสั่งในครั้งเดียว)
    let extra = [];
    try {
        extra = [
            ...(melodyService?.commandsData ?? []),
            ...(boostShop ? await boostShop.commandsForGuild(guild) : [])
        ];
    } catch (err) {
        console.error('⚠️ ดึงรายการคำสั่งบูสต์/หน้าร้านไม่สำเร็จ:', err.message);
    }
    for (const c of extra) {
        if (names.has(c.name)) { console.error(`⚠️ ชื่อคำสั่ง /${c.name} ซ้ำกัน — ข้ามตัวที่ซ้ำ`); continue; }
        names.add(c.name);
        body.push(c);
    }
    await guild.commands.set(body);
    return body.length;
}

async function registerSlashCommands() {
    for (const guild of client.guilds.cache.values()) {
        try {
            const n = await registerGuildCommands(guild);
            console.log(`✅ ลงทะเบียนคำสั่ง / ${n} คำสั่งในเซิร์ฟเวอร์ ${guild.name}`);
        } catch (err) {
            console.error(`❌ ลงทะเบียนคำสั่ง / ใน ${guild.name} ไม่สำเร็จ (บอทต้องถูกเชิญด้วย scope applications.commands):`, err.message);
        }
    }
}

// เซิร์ฟเวอร์ที่บอทเพิ่งถูกเชิญเข้ามาทีหลัง ก็ได้คำสั่งครบเหมือนกัน (เดิมระบบบูสต์ทำให้ ระบบตั๋วไม่ได้ทำ)
client.on(Events.GuildCreate, async (guild) => {
    try { await registerGuildCommands(guild); }
    catch (err) { console.error(`❌ ลงทะเบียนคำสั่ง / ใน ${guild.name} ไม่สำเร็จ:`, err.message); }
});

/** กล่องพิมพ์ข้อความให้บอท: เก็บห้อง + ข้อความที่จะตอบกลับไว้ใน customId */
function buildSayModal(channelId, replyId) {
    return new ModalBuilder()
        .setCustomId(`say_modal:${channelId}:${replyId || 0}`)
        .setTitle(replyId ? 'ให้บอทตอบกลับข้อความ' : 'ให้บอทพิมพ์ข้อความ')
        .addComponents(new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('say_text').setLabel('ข้อความ (ขึ้นบรรทัดใหม่/markdown ได้)')
                .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(2000)
        ));
}

// คำสั่งที่เป็นการ "วางพาเนล" → ตอบเฉพาะคนสั่ง (คนอื่นเห็นแค่พาเนล)
const SLASH_EPHEMERAL = new Set(['ratepanel', 'setupshop', 'randompanel', 'shoppanel', 'topbuyer', 'embed', 'announcenew', 'checkshop', 'open', 'close', 'statuspanel', 'adminhelp', 'summary', 'setcost', 'setinviter', 'syncsheet', 'backup', 'restorebackup', 'topupauto']);

async function handleSlash(interaction) {
    const name = interaction.commandName;
    if (name === 'panel') return;   // จัดการโดย panelEditor เอง
    if (!SLASH_COMMANDS.some(c => c.name === name)) return;

    if (!interaction.inGuild())
        return interaction.reply({ content: '❌ ใช้ได้เฉพาะในเซิร์ฟเวอร์ครับ', flags: MessageFlags.Ephemeral });
    if (!interaction.member?.roles?.cache?.has(ADMIN_ROLE_ID))
        return interaction.reply({ content: `❌ คุณไม่มีสิทธิ์ใช้คำสั่งนี้ครับ (ต้องมี role ไอดี \`${ADMIN_ROLE_ID}\`)`, flags: MessageFlags.Ephemeral });

    // /say ต้องเปิดกล่องพิมพ์ทันที (ห้าม defer ก่อน)
    if (name === 'say') {
        const picked = interaction.options.getChannel('channel') ?? interaction.channel;
        let channelId = picked.id;
        let replyId   = null;
        const ref = (interaction.options.getString('reply_to') ?? '').trim();
        if (ref) {
            const link = ref.match(/channels\/\d+\/(\d+)\/(\d+)/);   // ลิงก์ข้อความ → เอาทั้งห้อง+ข้อความ
            if (link)                  { channelId = link[1]; replyId = link[2]; }
            else if (/^\d{15,25}$/.test(ref)) replyId = ref;
            else return interaction.reply({ content: '❌ reply_to ต้องเป็นลิงก์ข้อความ หรือไอดีข้อความครับ', flags: MessageFlags.Ephemeral });
        }
        return interaction.showModal(buildSayModal(channelId, replyId));
    }

    await interaction.deferReply(SLASH_EPHEMERAL.has(name) ? { flags: MessageFlags.Ephemeral } : {});
    const reply  = (content) => interaction.editReply({ content, allowedMentions: { parse: [] } });
    const replyE = (embed)   => interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });

    try {
        // ── /embed [template] [channel] ──
        if (name === 'embed') {
            const uid    = interaction.user.id;
            const picked = interaction.options.getChannel('channel');
            const target = picked?.id ?? (ANNOUNCE_CHANNEL_ID || interaction.channelId);
            const key    = interaction.options.getString('template');

            if (key) return interaction.editReply(draftPayload(createDraft(uid, key, target)));   // คีย์ลัด → เปิดตัวอย่างทันที

            embedTargets.set(uid, target);
            const select = new StringSelectMenuBuilder()
                .setCustomId(`emb_tpl:${uid}`)
                .setPlaceholder('เลือกหัวข้อประกาศ...')
                .addOptions(Object.entries(EMBED_TEMPLATES).map(([k, t]) => ({
                    label: t.name, value: k, description: t.desc.slice(0, 100), emoji: t.icon
                })));
            return interaction.editReply({
                embeds: [new EmbedBuilder()
                    .setTitle(`${EMOJI.announce} ตัวสร้างประกาศ (Embed Creator)`)
                    .setColor(BRAND.color)
                    .setDescription(
                        `เลือก **หัวข้อ** จากเมนูด้านล่าง ระบบจะเติมข้อความให้ แล้วกด ✏️ แก้ไขได้\n\n` +
                        `⚡ **ทางลัด** — เลือกหัวข้อในคำสั่งเลยก็ได้ เช่น \`/embed template:โปรโมชั่น\`\n\n` +
                        Object.entries(EMBED_TEMPLATES).map(([k, t]) => `${t.icon} ${t.name}`).join('\n') +
                        `\n\n📍 ห้องปลายทางตอนนี้: <#${target}> (เปลี่ยนได้ในหน้าตัวอย่าง)`
                    )],
                components: [new ActionRowBuilder().addComponents(select)]
            });
        }

        // ── /checkshop → ดึงข้อมูลร้าน Discord Shop ตอนนี้เลย ──
        if (name === 'checkshop') {
            const res = await shopWatcher.check();
            // ข้อมูลร้านเปลี่ยน → ซิงก์สินค้า/รูป/วิดีโอขึ้นเว็บทันที
            if (res.ok && res.changed) {
                try { await dataSync.pushCatalog(); }
                catch (e) { console.error('[data-sync] ซิงก์สินค้าหลัง checkshop ไม่สำเร็จ:', e.message); }
            }
            return reply(res.message);
        }

        // ── /announcenew [type] [collection] [query] → แผงเลือก/แก้ไขสินค้าที่จะประกาศ ──
        if (name === 'announcenew') {
            if (!NEW_PRODUCT_PANEL_CHANNEL_ID || !NEW_PRODUCT_ANNOUNCE_CHANNEL_ID)
                return reply('❌ ยังไม่ได้ตั้ง `NEW_PRODUCT_PANEL_CHANNEL_ID` / `NEW_PRODUCT_ANNOUNCE_CHANNEL_ID` (ใน .env หรือในโค้ด)');
            const raw  = (interaction.options.getString('query') ?? '').trim();
            const type = interaction.options.getString('type');
            const collection = (interaction.options.getString('collection') ?? '').trim();
            const all  = loadFrames();

            // เลือกคอลแลกชั่น = ประกาศบันเดิลทั้งหมดในคอลแลกชั่นนั้นรวมเป็นการ์ดเดียว (ราคาดึงจากพาเนลเรท)
            if (collection && !raw.startsWith('sku:')) {
                const q = raw.toLowerCase();
                const colKey = collection.toLowerCase();
                const colNames = loadCollectionNames();
                const exactCols = colNames.filter(n => n.toLowerCase() === colKey);
                const matchCols = exactCols.length ? exactCols : colNames.filter(n => n.toLowerCase().includes(colKey));
                const bundles = loadFramesByCollections(matchCols).filter(f => f.kind === 'Bundles'
                    && (!q || `${f.name} ${f.collection || ''}`.toLowerCase().includes(q)))
                    .sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
                if (!bundles.length) return reply(`❌ ไม่พบบันเดิลในคอลแลกชั่น “${collection}” (ประกาศรวมใช้เฉพาะบันเดิล)`);
                try {
                    await newProductAnnouncer.openCollectionDraft(bundles, { collection: bundles[0].collection });
                } catch (e) {
                    console.error('[announcenew] เปิดแผงตัวอย่างคอลแลกชั่นไม่สำเร็จ:', e.message);
                    return reply(`❌ เปิดแผงตัวอย่างประกาศไม่สำเร็จ: ${e.message}`);
                }
                return reply(`✅ ส่งตัวอย่างประกาศคอลแลกชั่น “${bundles[0].collection}” ${bundles.length} บันเดิล ไปที่ <#${NEW_PRODUCT_PANEL_CHANNEL_ID}> แล้ว — ตรวจ/แก้ไขในแผงก่อนกด 📢 ประกาศ`);
            }

            let hits, exact = false;
            if (raw.startsWith('sku:')) {                       // เลือกจากรายการ autocomplete = สินค้าชิ้นเดียวตรงตัว
                hits = all.filter(f => String(f.sku) === raw.slice(4));
                exact = hits.length === 1;
            } else {
                const q = raw.toLowerCase();
                if (!q && !type && !collection) return reply('❌ พิมพ์ชื่อสินค้า หรือเลือกประเภท/คอลแลกชั่น อย่างน้อยอย่างใดอย่างหนึ่งครับ');
                hits = all.filter(f => (!type || f.kind === type)
                    && (!collection || String(f.collection || '').toLowerCase().includes(collection.toLowerCase()))
                    && (!q || `${f.name} ${f.collection || ''} ${f.kind || ''}`.toLowerCase().includes(q)));
                hits.sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));   // ใหม่สุดก่อน
                hits = hits.slice(0, 25);
            }
            if (!hits.length) return reply(`❌ ไม่พบสินค้าที่ตรงกับที่ค้นใน discord_shop.json`);
            // ทุกเส้นทางต้องเปิดแผงตัวอย่างจริงก่อนกดประกาศ (ไม่ส่งประกาศตรง)
            try {
                await newProductAnnouncer.openCollectionDraft(hits, { collection: collection || hits[0].collection || '' });
            } catch (e) {
                console.error('[announcenew] เปิดแผงตัวอย่างไม่สำเร็จ:', e.message);
                return reply(`❌ เปิดแผงตัวอย่างประกาศไม่สำเร็จ: ${e.message}`);
            }
            return reply(`✅ เปิดแผงตัวอย่างประกาศ ${hits.length} รายการไปที่ <#${NEW_PRODUCT_PANEL_CHANNEL_ID}> แล้ว — ตรวจ/แก้ไขในแผงก่อนกด 📢 ประกาศ`);
        }

        // ── /open  |  /close [note] ──
        if (name === 'open' || name === 'close') {
            const isOpen = name === 'open';
            const note   = isOpen ? '' : (interaction.options.getString('note') ?? '').trim();
            const chan   = await getStatusChannel(interaction.channel);
            if (!chan) return reply('❌ หาห้องประกาศสถานะไม่เจอ ตรวจ `STATUS_CHANNEL_ID` ในโค้ด');
            await postStatus(isOpen, chan, note);
            return reply(`${isOpen ? '🟢 ประกาศเปิดร้านแล้ว' : '🔴 ประกาศปิดร้านแล้ว'} → <#${chan.id}>`);
        }

        // ── /statuspanel ──
        if (name === 'statuspanel') {
            await interaction.channel.send(statusPanelPayload());
            return reply('✅ วางแผงสถานะร้านแล้ว');
        }

        // ── /adminhelp ──
        if (name === 'adminhelp') return replyE(buildAdminHelp());

        // ── /summary [period] ──
        if (name === 'summary') {
            const period = interaction.options.getString('period') ?? 'week';
            const today  = bkkYMD(Date.now());
            const mk     = today.slice(0, 7);
            if (period === 'month')     return replyE(buildMonthEmbed(mk));
            if (period === 'lastmonth') return replyE(buildMonthEmbed(prevMonthKey(mk), { final: true }));

            let from, label;
            if (period === 'today') { from = today;               label = `วันนี้ (${fmtThaiDate(today)})`; }
            else                    { from = weekStartYMD(today); label = `สัปดาห์นี้ (เริ่ม ${fmtThaiDate(from)})`; }
            const list = salesData.filter(x => { const d = bkkYMD(x.ts); return d >= from && d <= today; });
            if (!list.length) return reply(`📊 ${label}: ยังไม่มียอดขายในช่วงนี้ครับ`);

            const shop  = summarize(list);
            const embed = new EmbedBuilder().setColor('#2ECC71').setTitle(`📊 สรุปยอดร้าน — ${label}`)
                .addFields({
                    name: '🏪 ร้านทั้งหมด',
                    value: `ออเดอร์ ${shop.count}\nยอดขาย **${baht(shop.revenue)}**\nต้นทุน ${baht(shop.cost)}\nกำไร **${baht(shop.profit)}**` +
                           (shop.missing ? `\n⚠️ ${shop.missing} รายการยังไม่มีต้นทุน (ยังไม่นับในกำไร) → \`/setcost\`` : '')
                });
            const monthList = salesData.filter(x => monthKeyOf(x.ts) === mk);
            for (const emp of EMPLOYEES) {
                const st = employeeStats(emp.name, list);
                const ms = employeeStats(emp.name, monthList);
                embed.addFields({
                    name: `💼 ${emp.name}`,
                    value: `ช่วงนี้: ออเดอร์จากลูกค้าที่เชิญ ${st.count} · กำไร ${baht(st.profit)}\n` +
                           `เดือนนี้สะสม: ${ms.count} ออเดอร์ → อัตราโบนัส ${tierPct(ms.count)}% · โบนัสสะสม **${baht(ms.bonus)} บาท** (จ่ายสิ้นเดือน)`
                });
            }
            return replyE(embed);
        }

        // ── /setcost ticket cost ──
        if (name === 'setcost') {
            const no   = interaction.options.getInteger('ticket', true);
            const cost = interaction.options.getNumber('cost', true);
            const sale = [...salesData].reverse().find(x => x.ticketNo === no);   // เลขตั๋วซ้ำ = ใช้ใบล่าสุด
            if (!sale) return reply(`❌ ไม่พบยอดขายของตั๋ว #${no} (ต้องกดปิดตั๋วและมียอดจาก QR ก่อน)`);
            const sigBefore = sheetSig(sale);
            sale.cost = cost;
            if (sheetSig(sale) !== sigBefore) sale.synced = false;   // ต้นทุนเปลี่ยนจริง → ส่งทับในรอบซิงค์ถัดไป
            saveSales();
            if (SHEET_SYNC_ON_CLOSE && !sale.synced) syncOne(sale);
            return reply(`✅ ตั๋ว #${no}: ยอดขาย ${baht(sale.price)} · ต้นทุน ${baht(cost)} · กำไร **${baht(sale.price - cost)}**` +
                (SHEET_SYNC_ON_CLOSE || sale.synced ? '' : `\n📅 ชีตจะอัปเดตให้ตอนซิงค์รอบ ${SHEET_SYNC_TIME} (หรือสั่ง \`/syncsheet\` เลย)`));
        }

        // ── /setinviter customer inviter ──
        if (name === 'setinviter') {
            const cust = interaction.options.getUser('customer', true);
            const inv  = interaction.options.getUser('inviter', true);
            await rememberInviter(interaction.guild, cust.id, inv.id, '', true);
            const emp = await resolveEmployee(interaction.guild, cust.id);
            return reply(`✅ บันทึกแล้ว: ${cust} ถูกเชิญโดย ${inv}` +
                (emp ? ` → นับเป็นลูกค้าของพนักงาน **${emp.name}** (มีผลกับออเดอร์ที่ปิดหลังจากนี้)` : ' (ไม่ใช่พนักงานในรายการ)'));
        }

        // ── /topupauto enable ──
        if (name === 'topupauto') {
            topupData.auto = interaction.options.getBoolean('enable', true);
            saveTopup();
            return reply(topupData.auto
                ? '✅ เปิดโหมดอัตโนมัติ — เห็นข้อความเติมเครดิตในห้องบูส บอทจะให้แต้มเองทันที'
                : '✅ โหมดตรวจก่อน — บอทจะโพสต์ตัวอย่างพร้อมปุ่ม ✅ ให้แต้ม ในห้อง log ให้กดยืนยันเอง');
        }

        // ── /backup ──
        if (name === 'backup') {
            if (!backupOn()) return reply('❌ ยังไม่ได้ตั้งการสำรองข้อมูล — ตั้ง `GITHUB_TOKEN` + `GITHUB_BACKUP_REPO` (หรือ `BACKUP_CHANNEL_ID`) ในหน้า Environment Variables แล้ว Restart ครับ');
            let r;
            try { r = await doBackup(); } catch (err) { return reply(`❌ สำรองไม่สำเร็จ: ${err.message}`); }
            if (r.skipped) return reply('⏳ กำลังสำรองอยู่แล้ว รอสักครู่แล้วลองใหม่ครับ');
            if (r.report.some(x => x.ok)) backupReady = true;
            return reply(r.report.map(x => x.ok ? `✅ ${x.to}: สำเร็จ` : `❌ ${x.to}: ${x.msg}`).join('\n') + `\n(${r.summary})`);
        }

        // ── /restorebackup confirm ──
        if (name === 'restorebackup') {
            if (!backupOn()) return reply('❌ ยังไม่ได้ตั้งการสำรองข้อมูลครับ');
            if (!interaction.options.getBoolean('confirm', true))
                return reply('ยกเลิกแล้ว (ต้องใส่ confirm เป็น True ถึงจะกู้ เพราะข้อมูลปัจจุบันจะถูกทับทั้งหมด)');
            let found;
            try { found = await fetchLatestBackup(); } catch (err) { return reply(`❌ ดึงสำเนาไม่สำเร็จ: ${err.message}`); }
            if (!found) return reply('❌ ยังไม่พบสำเนาที่สำรองไว้');
            applyBackup(found.bundle);
            backupReady = true;
            return reply(`✅ กู้ข้อมูลจากสำเนา (จาก${found.from} · เมื่อ ${new Date(found.at).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}) แล้ว · ลูกค้า ${Object.keys(pointsData).length} คน · ยอดขาย ${salesData.length} รายการ`);
        }

        // ── /syncsheet [all] ──  (ปกติส่งเฉพาะรายการที่ยังไม่เคยซิงค์ / all:True = ส่งทุกรายการใหม่ทั้งหมด)
        if (name === 'syncsheet') {
            if (!SHEET_WEBHOOK_URL) return reply('❌ บอทยังไม่เห็น `SHEET_WEBHOOK_URL` — ตั้งในไฟล์ .env (หรือหน้า Environment Variables ของโฮสต์) แล้ว Restart บอทก่อนครับ');
            const all = interaction.options.getBoolean('all') ?? false;
            const pendingN = (all ? salesData.length : salesData.filter(x => !x.synced).length) + sheetState.pendingDeletes.length;
            if (!pendingN)
                return reply(all
                    ? '✅ ลิงก์ชีตใช้ได้ แต่ **ยังไม่มียอดขายในระบบ** — ยอดจะถูกบันทึกตอนปิดตั๋วที่มียอดจาก `/qr` ครับ'
                    : `✅ ไม่มีรายการใหม่ที่ต้องส่ง — ทุกรายการอยู่ในชีตแล้ว (บอทซิงค์เองทุกวัน ${SHEET_SYNC_TIME}) · ถ้าอยากส่งใหม่ทั้งหมดใช้ \`/syncsheet all:True\``);
            try {   // เช็คลิงก์ก่อนว่าใช้ได้ไหม
                const t = await (await fetch(SHEET_WEBHOOK_URL)).text();
                if (!/"ok"\s*:\s*true/.test(t))
                    return reply('❌ ลิงก์ชีตใช้ไม่ได้ — เช็คว่าเป็นลิงก์ `/exec` ของ Web app, ตั้งสิทธิ์เข้าถึงเป็น "ทุกคน" และ Deploy เวอร์ชันล่าสุดแล้ว');
            } catch (err) { return reply(`❌ เปิดลิงก์ชีตไม่ได้: ${err.message}`); }

            const r = await runSheetSync({ all });
            if (r.busy) return reply('⏳ บอทกำลังซิงค์ชีตอยู่ รอให้เสร็จก่อนแล้วสั่งใหม่ได้เลยครับ');
            return reply(r.ok
                ? `✅ ส่งเข้าชีตแล้ว ${r.sent} รายการ ${all ? '(ส่งใหม่ทั้งหมด — ถ้ามีอยู่แล้วจะอัปเดตทับ ไม่ซ้ำ)' : '(เฉพาะรายการที่ยังไม่เคยซิงค์)'}`
                : `⚠️ ส่งสำเร็จ ${r.sent}/${r.total} รายการ — ข้อผิดพลาด: ${r.msg}\nรายการที่ยังไม่สำเร็จจะถูกส่งต่อในรอบถัดไป`);
        }

        // ── /rate list | add | bulk | bulkdel | del  (เรทผูกกับราคา Discord · type = mail → rates.json / gift → gift_rates.json) ──
        if (name === 'rate') {
            const sub   = interaction.options.getSubcommand();
            const kind  = interaction.options.getString('type') === 'gift' ? 'gift' : 'mail';
            const kl    = rateKindLabel(kind);

            if (sub === 'list') {
                const rates = loadRates(kind);
                if (!rates.length) return reply(`ยังไม่มีเรท${kl}ในระบบ`);
                const sorted = rates.slice().sort((a, b) => rateBundleOf(a) - rateBundleOf(b) || Number(a.discordPrice) - Number(b.discordPrice));
                const lines = sorted.slice(0, 40).map(r => `• [${bundleLabel(rateBundleOf(r), kind)}] Discord ${r.discordPrice} → ${r.shopPrice}`);
                return reply(`📋 เรท${kl} (${rates.length} รายการ)\n${lines.join('\n')}`);
            }

            if (sub === 'add') {
                const discordPrice = interaction.options.getInteger('discord_price', true);
                const price        = interaction.options.getNumber('price', true);
                let bundle         = interaction.options.getInteger('bundle') ?? 1;
                if (kind === 'gift') bundle = giftGroupOf(bundle);   // กิฟต์: แยกแค่ ชิ้นเดียว / บันเดิล
                const rates = loadRates(kind);
                const idx   = rates.findIndex(r => Number(r.discordPrice) === discordPrice && rateBundleOf(r) === bundle);
                const entry = { discordPrice, shopPrice: price };
                if (bundle >= 2) entry.bundle = bundle;
                if (idx >= 0) rates[idx] = entry; else rates.push(entry);
                try { saveRates(rates, kind); }
                catch (err) { console.error('❌ บันทึกเรทไม่สำเร็จ:', err); return reply('❌ บันทึกเรทไม่สำเร็จ ลองใหม่อีกครั้ง'); }
                return reply(`✅ ${idx >= 0 ? 'แก้' : 'เพิ่ม'}เรท${kl} [${bundleLabel(bundle, kind)}] Discord **${discordPrice}** → ${price}`);
            }

            if (sub === 'bulk') {
                const { entries, errors } = parseBulkRates(interaction.options.getString('text', true), kind);
                if (!entries.length) return reply(`❌ ไม่พบเรทที่ใช้ได้ — รูปแบบ: \`ราคาDiscord ราคาขาย\` คั่นแต่ละเรทด้วย ; เช่น \`250 60 ; 339 85\``);
                let res;
                try { res = applyBulkRates(entries, kind); }
                catch (err) { console.error('❌ บันทึกเรทไม่สำเร็จ:', err); return reply('❌ บันทึกเรทไม่สำเร็จ ลองใหม่อีกครั้ง'); }
                return reply(`✅ ตั้งเรท${kl}แล้ว: เพิ่ม ${res.added} · แก้ ${res.updated}${errors.length ? `\n⚠️ ข้าม ${errors.length} รายการที่อ่านไม่ได้: ` + errors.slice(0, 5).map(e => `\`${e}\``).join(' ') : ''}`);
            }

            if (sub === 'bulkdel') {
                const { targets, errors } = parseBulkDelete(interaction.options.getString('text', true), kind);
                if (!targets.length) return reply('❌ ไม่พบราคาที่จะลบ — เช่น `250 339 1010` หรือ `b4 1000 1200` หรือ `b3 ทั้งหมด`');
                let res;
                try { res = applyBulkDelete(targets, kind); }
                catch (err) { console.error('❌ บันทึกเรทไม่สำเร็จ:', err); return reply('❌ บันทึกเรทไม่สำเร็จ ลองใหม่อีกครั้ง'); }
                return reply(`🗑️ ลบเรท${kl}แล้ว ${res.removed} รายการ${res.notFound.length ? `\n⚠️ ไม่พบ: ` + res.notFound.slice(0, 15).map(e => `\`${e}\``).join(' ') : ''}${errors.length ? `\n⚠️ อ่านไม่ได้: ` + errors.slice(0, 5).map(e => `\`${e}\``).join(' ') : ''}`);
            }

            if (sub === 'del') {
                const discordPrice = interaction.options.getInteger('discord_price', true);
                let bundle = interaction.options.getInteger('bundle') ?? 1;
                if (kind === 'gift') bundle = giftGroupOf(bundle);
                const rates = loadRates(kind);
                const next  = rates.filter(r => !(Number(r.discordPrice) === discordPrice && rateBundleOf(r) === bundle));
                if (next.length === rates.length) return reply(`❌ ไม่พบเรท${kl} [${bundleLabel(bundle, kind)}] Discord **${discordPrice}**`);
                try { saveRates(next, kind); }
                catch (err) { console.error('❌ บันทึกเรทไม่สำเร็จ:', err); return reply('❌ บันทึกเรทไม่สำเร็จ ลองใหม่อีกครั้ง'); }
                return reply(`🗑️ ลบเรท${kl} [${bundleLabel(bundle, kind)}] Discord **${discordPrice}** แล้ว`);
            }
            return;
        }

        // ── /ratepanel ──
        if (name === 'ratepanel') {
            const pk = interaction.options.getString('type') === 'gift' ? 'gift' : 'mail';
            await interaction.channel.send({ ...buildRatePanel(pk), allowedMentions: { parse: [] } });
            return reply(`✅ วางพาเนลเรท${rateKindLabel(pk)}แล้ว`);
        }

        // ── /setupshop ──
        if (name === 'setupshop') {
            await interaction.channel.send(buildTicketPanel());
            return reply('✅ วางพาเนลเปิดตั๋วแล้ว');
        }

        // ── /qr amount [channel] ──
        if (name === 'qr') {
            const amount = interaction.options.getNumber('amount', true);
            const picked = interaction.options.getChannel('channel') ?? interaction.channel;
            const targetChannel = interaction.guild.channels.cache.get(picked.id);
            if (!targetChannel) return reply('❌ ไม่พบห้องปลายทางนี้ในเซิร์ฟเวอร์ครับ');

            const existing = activeTicketData[targetChannel.id];
            let qNum = existing?.qNum;
            if (!qNum) { qNum = queueCount++; saveQueue(); }

            // เก็บ QR ทุกใบที่สร้างในห้องนี้ (ลูกค้าซื้อหลายอย่างในห้องเดียว) — ตอนปิดห้องแอดมินเลือกว่าใบไหน/สลิปไหนนับจริง
            const qrs = [...(existing?.qrs ?? []), { id: Date.now().toString(36), amount, ts: Date.now(), slips: [] }].slice(-15);
            activeTicketData[targetChannel.id] = {
                ...(existing ?? {}),
                category:  existing?.category ?? 'manual',
                label:     existing?.label ?? 'ชำระเงิน',
                price:     amount,
                userId:    existing?.userId ?? null,
                qNum,
                payMethod: 'promptpay',
                qrs,
                closeSel:  undefined
            };
            saveTickets();

            const qrEmbed = new EmbedBuilder()
                .setTitle('🧾 แจ้งยอดชำระเงิน')
                .setColor('#2ECC71')
                .setDescription(
`💰 ยอดชำระ: **${amount.toLocaleString()} บาท**

📌 สแกน QR พร้อมเพย์ด้านล่างนี้ หรือโอนมาที่เบอร์: \`${PROMPTPAY_NUMBER}\`

📸 **เมื่อโอนเสร็จแล้ว ให้ส่งรูปสลิปลงในห้องนี้ แล้วรอแอดมินตรวจสอบสักครู่นะครับ**`
                )
                .setImage(buildQrUrl(amount))
                .setFooter({ text: 'แอดมินจะตรวจสอบสลิปและดำเนินการให้ครับ' });

            try { await targetChannel.send({ embeds: [qrEmbed] }); }
            catch (err) { console.error('❌ ส่ง QR ไม่สำเร็จ:', err); return reply(`❌ ส่ง QR ไปที่ ${targetChannel} ไม่ได้ (เช็คสิทธิ์บอทในห้องนั้น)`); }
            return reply(`✅ สร้าง QR ยอด **${amount.toLocaleString()} บาท** ส่งไปที่ ${targetChannel} แล้วครับ`);
        }

        // ── /randompanel ──
        if (name === 'randompanel') {
            const embed = new EmbedBuilder().setColor('#F1C40F').setTitle('🎲 ระบบสุ่มรางวัล')
                .setDescription(`ใช้แต้มสะสมสุ่มรางวัลได้เลย (${REWARD_THRESHOLD} แต้ม/ครั้ง)\n\n🎲 **ของรางวัลที่สุ่มได้**\n${spinRewardText()}\n\nกดปุ่มด้านล่างเพื่อดูแต้มและสุ่มรางวัล`);
            await interaction.channel.send({ ...bannerPayload(embed), components: [new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('random_page').setLabel('สุ่มรางวัล').setEmoji('🎲').setStyle(ButtonStyle.Secondary)
            )] });
            return reply('✅ วางหน้าสุ่มรางวัลแล้ว');
        }

        // ── /shoppanel ──
        if (name === 'shoppanel') {
            const embed = new EmbedBuilder().setColor('#5865F2').setTitle('💰 ร้านแลกของรางวัล')
                .setDescription(`แลกแต้มสะสมเป็นของรางวัลได้เลย\n\n💰 **ของรางวัลที่แลกได้**\n${shopRewardText()}\n\nกดปุ่มด้านล่างเพื่อดูสินค้าและสต็อกคงเหลือ`);
            await interaction.channel.send({ ...bannerPayload(embed), components: [new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('shop').setLabel('แลกของรางวัล').setEmoji('💰').setStyle(ButtonStyle.Primary)
            )] });
            return reply('✅ วางหน้าร้านแลกของรางวัลแล้ว');
        }

        // ── /stock ──
        if (name === 'stock') {
            const lines = SHOP_ITEMS.map((it, i) => `${i + 1}. ${it.label} — ${it.price} แต้ม · คงเหลือ **${shopData.stock[it.key] ?? 0}**`).join('\n');
            return reply(lines);
        }

        // ── /setstock item amount ──
        if (name === 'setstock') {
            const it = SHOP_ITEMS[interaction.options.getInteger('item', true)];
            const n  = interaction.options.getInteger('amount', true);
            if (!it) return reply('❌ ไม่พบสินค้านี้');
            shopData.stock[it.key] = n;
            saveShop();
            return reply(`✅ ตั้งสต็อก **${it.label}** เป็น ${n} ชิ้นแล้ว`);
        }

        // ── /rewards ──
        if (name === 'rewards') {
            const pending = rewardsData.filter(r => r.status === 'pending');
            if (!pending.length) return reply('✅ ไม่มีรางวัลค้างส่ง');
            const lines = pending.map(r => `• \`#${r.id}\` <@${r.userId}> — ${PRODUCT_LABEL[r.type]} (ออเดอร์ \`${r.sourceOrderNo}\`)`).join('\n');
            return replyE(new EmbedBuilder().setColor('#E91E63').setTitle(`🎁 รางวัลค้างส่ง ${pending.length} รายการ`).setDescription(lines));
        }

        // ── /pointlog user ──
        if (name === 'pointlog') {
            const target = interaction.options.getUser('user', true);
            const hist = (pointsData[target.id]?.history ?? []).slice(-10).reverse();
            if (!hist.length) return reply('ยังไม่มีประวัติแต้ม');
            const lines = hist.map(h => {
                const when = new Date(h.ts).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' });
                const sg   = (h.points > 0 ? '+' : '') + h.points;
                const pts  = h.undone ? `~~${sg}~~ ❌ ยกเลิกแล้ว` : `${sg} แต้ม`;
                const rw   = h.rewards?.length ? ` · 🎁 ${h.rewards.map(r => PRODUCT_LABEL[r]).join(', ')}` : '';
                return `• ${when} · \`${h.orderNo}\` · ${h.product === 'adjust' ? (h.productName ?? 'ปรับแต้มด้วยมือ') : `${PRODUCT_LABEL[h.product] ?? h.product} ${h.amount ?? 0} บาท`} · ${pts}${rw} · คงเหลือ ${h.balance}`;
            }).join('\n');
            return replyE(new EmbedBuilder().setColor('#F1C40F').setTitle(`📜 ประวัติแต้ม ${target.username}`).setDescription(lines));
        }

        // ── /undo order_no [force] ──
        if (name === 'undo') {
            const orderNo = interaction.options.getString('order_no', true).trim();
            const force   = interaction.options.getBoolean('force') ?? false;

            let uid = null, entry = null;
            for (const [id, rec] of Object.entries(pointsData)) {
                const h = (rec.history ?? []).find(x => x.orderNo === orderNo);
                if (h) { uid = id; entry = h; break; }
            }
            if (!entry) return reply(`❌ ไม่พบออเดอร์ \`${orderNo}\``);
            if (entry.undone) return reply('ออเดอร์นี้ถูกหักแต้มไปแล้ว');

            const sent = rewardsData.filter(r => r.sourceOrderNo === orderNo && r.status === 'sent');
            if (sent.length && !force)
                return reply(`⚠️ ออเดอร์นี้มีรางวัลที่ส่งไปแล้ว ${sent.length} รายการ ถ้ายังจะหักแต้ม ให้ใช้ \`/undo order_no:${orderNo} force:True\``);

            const rec = pointsData[uid];
            rec.points     = Math.max(0, rec.points - entry.points);
            rec.totalSpent = Math.max(0, (rec.totalSpent || 0) - (entry.amount ?? 0));
            entry.undone = true; entry.undoneAt = Date.now(); entry.undoneBy = interaction.user.id;
            rewardsData.forEach(r => { if (r.sourceOrderNo === orderNo && r.status === 'pending') r.status = 'void'; });
            savePoints(); saveRewards();
            const saleOfOrder = salesData.find(x => x.orderNo === orderNo);
            if (saleOfOrder) await removeSale(saleOfOrder.key).catch(() => {});
            await updateLeaderboard();
            return reply(`↩️ ยกเลิกออเดอร์ \`${orderNo}\` แล้ว หัก ${entry.points} แต้มของ <@${uid}> คงเหลือ ${rec.points} แต้ม`);
        }

        // ── /topbuyer ──
        if (name === 'topbuyer') {
            if (leaderboardData.channelId && leaderboardData.messageId) {
                const old = await client.channels.fetch(leaderboardData.channelId).then(c => c.messages.fetch(leaderboardData.messageId)).catch(() => null);
                if (old) await old.delete().catch(() => {});
            }
            const m = await interaction.channel.send({ embeds: [buildLeaderboardEmbed()], components: [buildLeaderboardRow()], allowedMentions: { parse: [] } });
            leaderboardData = { channelId: interaction.channel.id, messageId: m.id };
            saveLeaderboard();
            return reply('✅ วางอันดับลูกค้าแล้ว (อัปเดตเรียลไทม์)');
        }

        // ── /points user ──
        if (name === 'points') {
            const target = interaction.options.getUser('user', true);
            const p = pointsData[target.id]?.points ?? 0;
            return reply(`⭐ แต้มของ ${target} คือ **${p}** แต้ม (อีก ${Math.max(0, REWARD_THRESHOLD - p)} แต้มได้รางวัลสุ่ม)`);
        }

        // ── /addpoints  |  /removepoints ──
        if (name === 'addpoints' || name === 'removepoints') {
            const isAdd  = name === 'addpoints';
            const target = interaction.options.getUser('user', true);
            const n      = interaction.options.getInteger('amount', true);
            const reason = (interaction.options.getString('reason') ?? '').slice(0, 100);

            let r;
            try { r = applyManualPoints(target.id, isAdd ? n : -n, interaction.user.id, reason); }
            catch (err) { console.error(`❌ ${isAdd ? 'บวก' : 'ลบ'}แต้มไม่สำเร็จ:`, err); return reply('❌ บันทึกแต้มไม่สำเร็จ ยังไม่มีการเปลี่ยนแต้ม ลองใหม่อีกครั้ง'); }
            if (!r.ok) return reply(`❌ หักได้สูงสุด ${r.before} แต้ม (${target} มีอยู่ ${r.before} แต้ม)`);

            await updateLeaderboard();
            return replyE(new EmbedBuilder()
                .setColor(isAdd ? '#2ECC71' : '#E74C3C')
                .setTitle(isAdd ? '➕ บวกแต้มสำเร็จ' : '➖ ลบแต้มสำเร็จ')
                .setDescription(`ลูกค้า : ${target}\n${isAdd ? 'บวกแต้ม' : 'หักแต้ม'} : \`${isAdd ? '+' : '-'}${n}\`\nแต้มเดิม : \`${r.before}\` → คงเหลือ : **${r.after}** แต้ม` + (reason ? `\nเหตุผล : ${reason}` : ''))
                .setFooter({ text: `โดย ${interaction.user.username}` }));
        }
    } catch (err) {
        console.error(`❌ คำสั่ง /${name} error:`, err);
        await interaction.editReply({ content: '❌ เกิดข้อผิดพลาดระหว่างทำคำสั่ง ลองใหม่อีกครั้งครับ', allowedMentions: { parse: [] } }).catch(() => {});
    }
}

/** สร้างห้องตั๋วตามหัวข้อที่เลือก (order / inquiry) */
async function openTicket(interaction, kindKey) {
    const k = TICKET_KINDS[kindKey] ?? TICKET_KINDS.order;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    if (MAX_OPEN_TICKETS > 0) {
        const open = Object.entries(activeTicketData)
            .filter(([cid, d]) => d.userId === interaction.user.id && interaction.guild.channels.cache.has(cid));
        if (open.length >= MAX_OPEN_TICKETS)
            return interaction.editReply({ content: `⚠️ คุณมีตั๋วที่ยังเปิดอยู่แล้ว 👉 <#${open[0][0]}>\nกรุณาใช้ห้องนั้นก่อน หรือแจ้งแอดมินให้ปิดห้องเดิมครับ` });
    }

    const ticketNo = queueCount++;   // จองเลขก่อน กันกดพร้อมกันแล้วได้เลขซ้ำ
    saveQueue();
    const channel = await interaction.guild.channels.create({
        name:   `${k.prefix}-${ticketNo}`,
        parent: TICKET_CATEGORY_ID,
        permissionOverwrites: [
            { id: interaction.guild.id, deny:  [PermissionFlagsBits.ViewChannel] },
            { id: interaction.user.id,  allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles] },
            { id: ADMIN_ROLE_ID,         allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }
        ]
    });

    activeTicketData[channel.id] = {
        category:  kindKey,
        label:     k.label,
        price:     0,
        userId:    interaction.user.id,
        qNum:      ticketNo,
        payMethod: 'promptpay'
    };
    saveTickets();

    const embed = new EmbedBuilder()
        .setTitle(`${k.emoji} ${k.label} • #${ticketNo}`)
        .setColor(k.color)
        .setDescription(`สวัสดีครับ <@${interaction.user.id}>\n\n${k.intro}`);

    const btns = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('btn_work').setLabel('รับงาน').setEmoji(btnEmoji('work')).setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('btn_done').setLabel('ปิดห้อง').setEmoji(btnEmoji('done')).setStyle(ButtonStyle.Success)
    );

    const rewardEmbed = buildRewardEmbed(interaction.user.id);
    await channel.send({
        content: `🔔 <@&${ADMIN_ROLE_ID}>`,
        embeds: rewardEmbed ? [embed, rewardEmbed] : [embed],
        components: [btns, ...buildRewardRows(interaction.user.id)]
    });

    return interaction.editReply({ content: `✅ สร้างตั๋วเรียบร้อยแล้ว! แตะที่นี่ได้เลย 👉 ${channel}` });
}

/** สลิป/QR ที่แอดมินเลือกไว้ตอนปิดห้อง (ยังไม่เคยเลือก = ทุกใบ) */
function slipSelection(data) {
    const ids    = new Set(data.closeSel ?? data.paidQrs ?? data.qrs.map(q => q.id));
    const picked = data.qrs.filter(q => ids.has(q.id));
    return { ids, picked, total: picked.reduce((sum, q) => sum + q.amount, 0) };
}

/** ขั้นเลือกสลิป: QR แต่ละใบ + ลิงก์รูปที่ลูกค้าส่งหลัง QR นั้น → ติ๊กใบที่จ่ายจริง */
function buildSlipStep(data) {
    const { ids, picked, total } = slipSelection(data);
    const baht = n => `${Number(n).toLocaleString('en-US')} บาท`;
    const lines = data.qrs.map((q, i) =>
        `${ids.has(q.id) ? '✅' : '⬜'} **${i + 1}.** ${baht(q.amount)} · QR <t:${Math.floor(q.ts / 1000)}:t>` +
        (q.slips?.length ? ` · สลิป: ${q.slips.map((u, j) => `[รูป ${j + 1}](${u})`).join(' ')}` : ' · ⚠️ ยังไม่เห็นรูปจากลูกค้า'));
    const menu = new StringSelectMenuBuilder().setCustomId('close_slips')
        .setPlaceholder('เลือกสลิป/QR ที่นับเป็นออเดอร์นี้ (เลือกได้หลายอัน)')
        .setMinValues(1).setMaxValues(data.qrs.length)
        .addOptions(data.qrs.map((q, i) => ({
            label: `${i + 1}. ${baht(q.amount)}`.slice(0, 100),
            description: (q.slips?.length ? `มีรูปจากลูกค้า ${q.slips.length} รูป` : 'ยังไม่เห็นรูปจากลูกค้า').slice(0, 100),
            value: q.id, default: ids.has(q.id)
        })));
    return {
        content: `🧾 **เลือกสลิปที่ใช้กับออเดอร์นี้** (ห้องนี้มี QR ${data.qrs.length} ใบ)\n${lines.join('\n')}\n\n` +
                 `💰 ยอดรวมที่เลือก: **${baht(total)}** (${picked.length}/${data.qrs.length} ใบ)\n` +
                 `ติ๊กเฉพาะสลิปที่จ่ายจริง — ใบที่ไม่ติ๊ก (เช่น ลูกค้ายกเลิก/ไม่ได้โอน) จะไม่ถูกนับยอดและแต้ม`,
        components: [
            new ActionRowBuilder().addComponents(menu),
            new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('close_slips_ok').setLabel(`ยืนยัน ${baht(total)}`).setEmoji('✅').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId('close_type_cancel').setLabel('ยกเลิกออเดอร์').setEmoji(btnEmoji('close')).setStyle(ButtonStyle.Danger)
            )
        ]
    };
}

/** ขั้นเลือกประเภทสินค้า (Nitro / กรอบรูป / เกม-แอพพรีเมียม / ยกเลิก) */
function buildTypeStep(data) {
    const note = data.award ? '\n♻️ ห้องนี้เคยปิดแล้ว การปิดซ้ำจะคืนแต้มเดิมและคำนวณใหม่ทั้งหมด' : '';
    const priceLine = data.price > 0 ? `\n💰 ยอดออเดอร์นี้: **${Number(data.price).toLocaleString('en-US')} บาท**` : '\n⚠️ ยังไม่มียอดจาก QR';
    return {
        content: '📦 **เลือกประเภทสินค้าของออเดอร์นี้**' + priceLine + '\nถ้าไม่ได้ซื้อ ให้กดยกเลิก (ไม่ได้แต้ม)' + note,
        components: [new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('close_type_nitro').setLabel('Nitro').setEmoji('🎁').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('close_type_frame').setLabel('กรอบรูป').setEmoji('🖼️').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('close_type_goods').setLabel('เกม / แอพพรีเมียม').setEmoji('🎮').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('close_type_cancel').setLabel('ยกเลิก').setEmoji(btnEmoji('close')).setStyle(ButtonStyle.Danger)
        )]
    };
}

/** พิมพ์ค้นสินค้าใน /announcenew แล้วขึ้นรายการให้เลือก (value = sku:<id> ตรงตัว) */
const KIND_ICON = { 'Bundles': '📦', 'กรอบรูป': '🖼️', 'ป้ายชื่อ': '🏷️', 'เอฟเฟกต์โปรไฟล์': '✨' };

/** เช็คแอดมินจาก interaction (รองรับทั้ง member ที่แคชแล้ว และข้อมูลดิบ roles เป็น array) */
function interactionIsAdmin(interaction) {
    const m = interaction.member;
    if (!m) return false;
    if (m.roles?.cache?.has?.(ADMIN_ROLE_ID)) return true;
    if (Array.isArray(m.roles) && m.roles.includes(ADMIN_ROLE_ID)) return true;
    if (interaction.memberPermissions?.has?.(PermissionFlagsBits.Administrator)) return true;
    return false;
}

/** สินค้าทั้งหมดในคอลแลกชั่นที่ระบุ — ไม่ตัดสินค้าที่อยู่หลายคอลแลกชั่นทิ้ง (กันบันเดิลในคอลแลกชั่นหาย) */
function loadFramesByCollections(names) {
    const wanted = new Set((names || []).map(n => String(n || '').toLowerCase()));
    try {
        const raw = JSON.parse(fs.readFileSync(FRAMES_FILE, 'utf-8'));
        const cols = raw.collections || raw.application_collections || [];
        const out = [], seen = new Set();
        for (const col of cols) {
            if (!wanted.has(String(col.name || '').toLowerCase())) continue;
            for (const prod of col.products || []) {
                const item = normalizeShopItem(prod, col);
                const key = String(prod.id ?? prod.name);
                if (!item.name || seen.has(key)) continue;
                seen.add(key); out.push(item);
            }
        }
        return out;
    } catch { return []; }
}

/** รายชื่อคอลแลกชั่นทั้งหมดในไฟล์ (อ่านจากไฟล์ตรง ๆ — กันคอลแลกชั่นหายเพราะสินค้าอยู่หลายคอลแลกชั่น) */
function loadCollectionNames(type) {
    try {
        const raw = JSON.parse(fs.readFileSync(FRAMES_FILE, 'utf-8'));
        const cols = raw.application_collections || raw.collections || [];
        const names = [];
        for (const col of cols) {
            if (!col?.name) continue;
            if (type) {
                const items = (col.products || []).map(p => normalizeShopItem(p, col));
                if (!items.some(i => i.kind === type)) continue;
            }
            if (!names.includes(col.name)) names.push(col.name);
        }
        return names;
    } catch { return []; }
}

async function handleAnnounceAutocomplete(interaction) {
    try {
        if (interaction.commandName !== 'announcenew') return await interaction.respond([]);
        if (!interactionIsAdmin(interaction)) {
            console.warn(`[announcenew] ไม่ใช่แอดมิน (${interaction.user?.id}) — ไม่ส่งตัวเลือก`);
            return await interaction.respond([]);
        }
        const focused = interaction.options.getFocused(true);
        const focusedName = focused?.name;
        const q = String(focused?.value || '').trim().toLowerCase();
        const type = interaction.options.getString('type');
        const collection = interaction.options.getString('collection');

        // คอลแลกชั่น: คืนรายการคอลแลกชั่นที่ไม่ซ้ำ (กรองด้วยประเภทถ้ามี)
        if (focusedName === 'collection') {
            const cols = loadCollectionNames(type);
            const filtered = cols
                .filter(c => !q || c.toLowerCase().includes(q))
                .sort()
                .slice(0, 25);
            console.log(`[announcenew] collection q="${q}" type=${type || '-'} → ${filtered.length}/${cols.length} ตัวเลือก`);
            await interaction.respond(filtered.map(c => ({ name: c.slice(0, 100), value: c })));
            return;
        }

        // สินค้า: กรองด้วยประเภท/คอลแลกชั่น/คำค้น
        const list = loadFrames()
            .filter(f => (!type || f.kind === type)
                && (!collection || String(f.collection || '').toLowerCase().includes(collection.toLowerCase()))
                && (!q || `${f.name} ${f.collection || ''}`.toLowerCase().includes(q)))
            .sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')))
            .slice(0, 25);
        console.log(`[announcenew] query q="${q}" type=${type || '-'} collection=${collection || '-'} → ${list.length} ตัวเลือก`);
        await interaction.respond(list.map(f => ({
            name: `${KIND_ICON[f.kind] || '🛍️'} ${f.name} · ${f.collection || ''} · ${f.price != null ? `${f.price}฿` : '—'}`.slice(0, 100),
            value: `sku:${f.sku}`,
        })));
    } catch (err) {
        console.error('[announcenew] autocomplete ไม่สำเร็จ:', err.message);
        try { await interaction.respond([]); } catch {}
    }
}

client.on('interactionCreate', async (interaction) => {
    try {
        if (interaction.isAutocomplete()) { await handleAnnounceAutocomplete(interaction); return; }
        // ── slash commands ──
        if (interaction.isChatInputCommand()) { await handleSlash(interaction); return; }

        // ── ระบบประกาศ (emb_*) + แผงสถานะร้าน (st_*) ──
        if (interaction.customId) {
            for (const handler of [(i) => newProductAnnouncer.handleInteraction(i), handleStatusPanel, handleEmbedCreator, handleTopupButton]) {
                if (await handler(interaction)) return;
            }
        }

        // ── คลิกขวาข้อความ → ให้บอทตอบกลับ ──
        if (interaction.isMessageContextMenuCommand() && interaction.commandName === 'ให้บอทตอบกลับ') {
            if (!interaction.inGuild() || !interaction.member?.roles?.cache?.has(ADMIN_ROLE_ID))
                return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นครับ', flags: MessageFlags.Ephemeral });
            return interaction.showModal(buildSayModal(interaction.channelId, interaction.targetId));
        }

        // ── ส่งข้อความจากกล่อง /say หรือ ให้บอทตอบกลับ ──
        if (interaction.isModalSubmit() && interaction.customId.startsWith('say_modal:')) {
            if (!interaction.inGuild() || !interaction.member?.roles?.cache?.has(ADMIN_ROLE_ID))
                return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นครับ', flags: MessageFlags.Ephemeral });
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const [, chId, replyId] = interaction.customId.split(':');
            const text = interaction.fields.getTextInputValue('say_text').slice(0, 2000);
            const ch   = await interaction.guild.channels.fetch(chId).catch(() => null);
            if (!ch?.isTextBased()) return interaction.editReply({ content: '❌ ไม่พบห้องปลายทาง' });

            const payload = { content: text, allowedMentions: { parse: ['users', 'roles'], repliedUser: true } };   // กัน @everyone/@here
            if (replyId && replyId !== '0') payload.reply = { messageReference: replyId, failIfNotExists: false };
            try { await ch.send(payload); }
            catch (err) { console.error('❌ /say ส่งไม่ได้:', err); return interaction.editReply({ content: '❌ ส่งไม่ได้ (เช็คสิทธิ์ Send Messages ของบอทในห้องนั้น)' }); }
            return interaction.editReply({ content: `✅ ส่งข้อความแล้ว ${ch}` });
        }

        // ─────────────────────────────────────────────────────────
        //  create_ticket → สร้างห้องตั๋วทันที
        // ─────────────────────────────────────────────────────────
        if (interaction.isButton() && interaction.customId === 'create_ticket') {   // ปุ่มเก่า (พาเนลที่วางไว้ก่อนหน้า)
            return openTicket(interaction, 'order');
        }

        // เมนูเลือกหัวข้อบนพาเนล
        if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_menu') {
            const kind = interaction.values[0];
            if (!TICKET_KINDS[kind]) return interaction.reply({ content: '❌ ไม่พบหัวข้อนี้ครับ', flags: MessageFlags.Ephemeral });
            await openTicket(interaction, kind);
            // รีเซ็ตเมนูให้กลับไปเป็นค่าเริ่มต้น (กดหัวข้อเดิมซ้ำได้)
            interaction.message.edit({ components: interaction.message.components }).catch(() => {});
            return;
        }

        // ════════════════════════════════════════════════════════════
        //  ADMIN TICKET BUTTONS
        // ════════════════════════════════════════════════════════════

        if (interaction.isButton() && interaction.customId === 'btn_work') {
            if (!interaction.member.roles.cache.has(ADMIN_ROLE_ID)) return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นครับ', flags: MessageFlags.Ephemeral });
            const data = activeTicketData[interaction.channel.id];
            if (!data) return interaction.reply({ content: '❌ ไม่พบข้อมูลตั๋วของห้องนี้', flags: MessageFlags.Ephemeral });

            await interaction.reply({ content: `👨‍💻 <@${interaction.user.id}> รับงานนี้แล้วครับ กำลังดำเนินการให้${data.userId ? ` <@${data.userId}>` : ''}` });
            data.accepted = true;
            saveTickets();
            return interaction.channel.setName(`🛠️-${data.qNum}`).catch(() => {});
        }

        // ── หน้าสุ่มรางวัล (แสดงแต้มของตัวเอง, ไม่โชว์เปอร์เซ็นต์) ──
        if (interaction.isButton() && interaction.customId === 'random_page') {
            const uid = interaction.user.id;
            const rec = pointsData[uid] ?? { points: 0, totalSpent: 0, history: [] };
            const pending = pendingRewardsOf(uid).length;
            const embed = new EmbedBuilder().setColor('#F1C40F').setTitle('🎲 ระบบสุ่มรางวัล')
                .setDescription(
                    `${progressBar(rec.points)}  **${rec.points}/${REWARD_THRESHOLD}** แต้ม\n` +
                    `อีก **${Math.max(0, REWARD_THRESHOLD - rec.points)}** แต้มได้สุ่ม 1 ครั้ง\n\n` +
                    `🛒 ซื้อสะสม **${rec.totalSpent ?? 0}** บาท\n` +
                    `📦 รางวัลที่รอรับ: **${pending}** รายการ\n\n` +
                    `🎁 **ของรางวัลที่สุ่มได้**\n${spinRewardText()}`
                );
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('spin').setLabel(`สุ่มรางวัล (${REWARD_THRESHOLD} แต้ม)`).setEmoji('🎲')
                    .setStyle(ButtonStyle.Success).setDisabled(rec.points < REWARD_THRESHOLD)
            );
            return interaction.reply({ embeds: [embed], components: [row], flags: MessageFlags.Ephemeral });
        }

        // ── กดสุ่ม: หัก 300 แต้ม แล้วสุ่มตามตาราง ──
        if (interaction.isButton() && interaction.customId === 'spin') {
            const uid = interaction.user.id;
            const rec = (pointsData[uid] ??= { points: 0, totalSpent: 0, history: [] });
            if (rec.points < REWARD_THRESHOLD)
                return interaction.reply({ content: `❌ แต้มไม่พอ ต้องมี ${REWARD_THRESHOLD} แต้มถึงจะสุ่มได้`, flags: MessageFlags.Ephemeral });

            rec.points -= REWARD_THRESHOLD;
            const lines = [];
            let o = rollSpin(), guard = 0;
            while (o.key === 'reroll' && guard++ < 10) { lines.push('🔁 สุ่มฟรี 1 ครั้ง'); o = rollSpin(); }

            if (o.pts) {
                rec.points += o.pts;
                lines.push(`⭐ แต้มฟรี **${o.pts}** แต้ม`);
            } else {
                const id = newRewardId();
                rewardsData.push({ id, userId: uid, type: o.key, sourceOrderNo: `SPIN-${id}`, status: 'pending', createdAt: Date.now() });
                saveRewards();
                lines.push(`🎁 **${PRODUCT_LABEL[o.key]}**  ·  เลขรางวัล \`#${id}\``);
            }
            savePoints();
            const hasItem = lines.some(l => l.startsWith('🎁'));
            const embed = new EmbedBuilder().setColor(hasItem ? '#E91E63' : '#2ECC71').setTitle('🎲 ผลการสุ่ม')
                .setDescription(`${lines.join('\n')}\n\nแต้มคงเหลือ **${rec.points}** แต้ม` +
                    (hasItem ? '\n\n📸 แคปหน้าจอนี้ไว้ แล้วเปิดตั๋วเพื่อรับรางวัลกับแอดมินได้เลยครับ' : ''));
            return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
        }

        // ── ร้านแลกของรางวัล: เลือกสินค้าจากเมนู ──
        if (interaction.isButton() && interaction.customId === 'shop') {
            const rec = pointsData[interaction.user.id] ?? { points: 0 };
            const menu = new StringSelectMenuBuilder().setCustomId('shop_select').setPlaceholder('เลือกของรางวัลที่ต้องการแลก')
                .addOptions(SHOP_ITEMS.map(it => ({
                    label: it.label,
                    description: `${it.price} แต้ม · คงเหลือ ${shopData.stock[it.key] ?? 0} ชิ้น`,
                    value: it.key
                })));
            const embed = new EmbedBuilder().setColor('#5865F2').setTitle('💰 แลกของรางวัล')
                .setDescription(`แต้มของคุณ **${rec.points}** แต้ม\n\n` +
                    SHOP_ITEMS.map(it => `• **${it.label}** — ${it.price} แต้ม · คงเหลือ ${shopData.stock[it.key] ?? 0} ชิ้น`).join('\n'));
            return interaction.reply({ embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
        }

        // ── เลือกสินค้าในร้าน: ตรวจแต้มและสต็อก แล้วหักแต้ม ──
        if (interaction.isStringSelectMenu() && interaction.customId === 'shop_select') {
            const uid  = interaction.user.id;
            const item = SHOP_ITEMS.find(it => it.key === interaction.values[0]);
            const rec  = (pointsData[uid] ??= { points: 0, totalSpent: 0, history: [] });
            if (!item) return interaction.reply({ content: '❌ ไม่พบสินค้านี้', flags: MessageFlags.Ephemeral });
            if ((shopData.stock[item.key] ?? 0) <= 0)
                return interaction.reply({ content: `❌ ${item.label} หมดสต็อกแล้วครับ`, flags: MessageFlags.Ephemeral });
            if (rec.points < item.price)
                return interaction.reply({ content: `❌ แต้มไม่พอ ต้องใช้ ${item.price} แต้ม (คุณมี ${rec.points})`, flags: MessageFlags.Ephemeral });

            rec.points -= item.price;
            shopData.stock[item.key] -= 1;
            const id = newRewardId();
            rewardsData.push({ id, userId: uid, type: item.key, sourceOrderNo: `SHOP-${id}`, status: 'pending', createdAt: Date.now() });
            savePoints(); saveShop(); saveRewards();
            return interaction.reply({ embeds: [new EmbedBuilder().setColor('#2ECC71').setTitle('✅ แลกของรางวัลสำเร็จ')
                .setDescription(`**${item.label}** · เลขรางวัล \`#${id}\`\nแต้มคงเหลือ **${rec.points}** แต้ม\n\n📸 แคปหน้าจอนี้ไว้ แล้วเปิดตั๋วเพื่อรับของกับแอดมินได้เลยครับ`)], flags: MessageFlags.Ephemeral });
        }

        // ── เช็คอันดับของตัวเอง: อันดับ จำนวนชิ้น ออเดอร์ และสินค้าที่เคยซื้อ ──
        if (interaction.isButton() && interaction.customId === 'lb_mine') {
            const uid = interaction.user.id;
            const rank = rankedUsers().findIndex(([id]) => id === uid) + 1;
            const rec  = pointsData[uid];
            if (!rank || !rec)
                return interaction.reply({ content: 'ยังไม่มีประวัติการซื้อของคุณครับ', flags: MessageFlags.Ephemeral });

            const live = (rec.history ?? []).filter(h => !h.undone);
            const byProduct = {};
            for (const h of live) {
                byProduct[h.product] ??= { qty: 0, orders: 0 };
                byProduct[h.product].qty    += h.amount ?? 0;
                byProduct[h.product].orders += 1;
            }
            const itemLines = Object.entries(byProduct)
                .map(([k, v]) => `• ${PRODUCT_LABEL[k] ?? k} — ${v.qty} บาท (${v.orders} ออเดอร์)`)
                .join('\n') || '_ยังไม่มี_';

            const embed = new EmbedBuilder().setColor('#F1C40F').setTitle(`🔍 อันดับของคุณ #${rank}`)
                .setDescription(`🛒 ซื้อสะสม **${rec.totalSpent ?? 0}** บาท · **${live.length}** ออเดอร์\n\n**สินค้าที่เคยซื้อ**\n${itemLines}`);
            return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
        }

        // ── แอดมินกดส่งรางวัลแล้ว → อัปเดตปุ่ม โพสต์โชว์ ──
        if (interaction.isButton() && interaction.customId.startsWith('reward_sent_')) {
            if (!interaction.member.roles.cache.has(ADMIN_ROLE_ID))
                return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นครับ', flags: MessageFlags.Ephemeral });

            const id = interaction.customId.slice('reward_sent_'.length);
            const rw = rewardsData.find(r => r.id === id);
            if (!rw || rw.status !== 'pending')
                return interaction.reply({ content: '❌ ไม่พบรายการนี้ หรือส่งไปแล้ว', flags: MessageFlags.Ephemeral });

            rw.status = 'sent'; rw.sentAt = Date.now(); rw.sentBy = interaction.user.id;
            saveRewards();

            const rowsLeft = buildRewardRows(rw.userId);
            const embedLeft = buildRewardEmbed(rw.userId);
            await interaction.update({ embeds: embedLeft ? [interaction.message.embeds[0], embedLeft] : [interaction.message.embeds[0]], components: [interaction.message.components[0], ...rowsLeft] }).catch(() => {});

            const payload = { userId: rw.userId, productType: rw.type, productName: PRODUCT_LABEL[rw.type] ?? rw.type, price: 0, orderNo: `RW-${rw.id}`, closeAt: rw.sentAt };
            const showCh = await client.channels.fetch(itemChannel(rw.type)).catch(() => null);
            if (showCh) await showCh.send({ embeds: [await buildOrderEmbed(payload)], allowedMentions: { parse: [] } }).catch(() => {});
            return interaction.followUp({ content: `✅ ส่งรางวัล \`#${rw.id}\` แล้ว`, flags: MessageFlags.Ephemeral });
        }

        // ── พาเนลเรท: ปุ่มและฟอร์ม (เฉพาะแอดมิน) — customId ลงท้าย :gift = พาเนลลิงก์กิฟต์ · ไม่มี = เมลพาส ──
        if ((interaction.isButton() || interaction.isModalSubmit()) && /^rate_/.test(interaction.customId)) {
            if (!interaction.member?.roles.cache.has(ADMIN_ROLE_ID))
                return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้น', flags: MessageFlags.Ephemeral });

            const [rid, rtag] = interaction.customId.split(':');
            const kind = rtag === 'gift' ? 'gift' : 'mail';
            const sfx  = kind === 'gift' ? ':gift' : '';
            const kl   = rateKindLabel(kind);
            const refreshPanel = () => interaction.message ? interaction.message.edit(buildRatePanel(kind)).catch(() => {}) : null;

            if (interaction.isButton() && rid === 'rate_refresh')
                return interaction.update(buildRatePanel(kind));

            if (interaction.isButton() && (rid === 'rate_add' || rid === 'rate_bulk')) {
                // ใส่เรทปัจจุบันลงในช่องให้เลย → แก้ตัวเลขตรงนั้น / เพิ่มบรรทัดใหม่ แล้วกดส่ง (บรรทัดที่ลบออกจะ "ไม่ถูกลบ" ใช้ปุ่มลบเรทแทน)
                const cur = exportRatesText(kind);
                const input = new TextInputBuilder().setCustomId('bulk')
                    .setLabel(kind === 'gift' ? 'ดิส ราคากิฟต์ (บรรทัดละเรท)' : 'ดิส ราคาเมลพาส (บรรทัดละเรท)')
                    .setStyle(TextInputStyle.Paragraph).setMaxLength(4000).setRequired(true)
                    .setPlaceholder(kind === 'gift' ? '250 60\nบันเดิล\n1000 230' : '250 60\nบันเดิล 4\n1000 230');
                if (cur) input.setValue(cur);
                const modal = new ModalBuilder().setCustomId('rate_bulk_modal' + sfx).setTitle(`เพิ่ม/แก้เรท · ${kl}`).addComponents(
                    new ActionRowBuilder().addComponents(input)
                );
                return interaction.showModal(modal);
            }

            if (interaction.isModalSubmit() && rid === 'rate_bulk_modal') {
                const { entries, errors } = parseBulkRates(interaction.fields.getTextInputValue('bulk'), kind);
                if (!entries.length)
                    return interaction.reply({ content: `❌ ไม่พบเรทที่ใช้ได้ — รูปแบบ: \`ดิส ราคาขาย\` เช่น \`250 60\` (บรรทัดละเรท)${errors.length ? '\nอ่านไม่ได้: ' + errors.slice(0, 5).map(e => `\`${e}\``).join(' ') : ''}`, flags: MessageFlags.Ephemeral });
                let res;
                try { res = applyBulkRates(entries, kind); }
                catch (err) { console.error('❌ บันทึกเรทไม่สำเร็จ:', err); return interaction.reply({ content: '❌ บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง', flags: MessageFlags.Ephemeral }); }
                await interaction.reply({ content: `✅ ตั้งเรท${kl}แล้ว: เพิ่ม ${res.added} · แก้ ${res.updated}${errors.length ? `\n⚠️ ข้าม ${errors.length} บรรทัดที่อ่านไม่ได้: ` + errors.slice(0, 5).map(e => `\`${e}\``).join(' ') : ''}`, flags: MessageFlags.Ephemeral });
                await refreshPanel();
                return;
            }

            if (interaction.isButton() && rid === 'rate_del') {
                const modal = new ModalBuilder().setCustomId('rate_del_modal' + sfx).setTitle(`ลบเรท · ${kl}`).addComponents(
                    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('discord').setLabel('ราคา Discord ที่จะลบ (ได้หลายอัน)')
                        .setStyle(TextInputStyle.Paragraph).setMaxLength(4000).setRequired(true)
                        .setPlaceholder(kind === 'gift' ? '250 339 1010\nบันเดิล\n1000 1200\nบันเดิล ทั้งหมด' : '250 339 1010\nบันเดิล 4\n1000 1200\nb3 ทั้งหมด'))
                );
                return interaction.showModal(modal);
            }

            if (interaction.isModalSubmit() && rid === 'rate_del_modal') {
                const { targets, errors } = parseBulkDelete(interaction.fields.getTextInputValue('discord'), kind);
                if (!targets.length)
                    return interaction.reply({ content: `❌ ไม่พบราคาที่จะลบ — เช่น \`250 339 1010\` หรือ \`b4 1000 1200\` หรือ \`b3 ทั้งหมด\`${errors.length ? '\nอ่านไม่ได้: ' + errors.slice(0, 5).map(e => `\`${e}\``).join(' ') : ''}`, flags: MessageFlags.Ephemeral });
                let res;
                try { res = applyBulkDelete(targets, kind); }
                catch (err) { console.error('❌ บันทึกเรทไม่สำเร็จ:', err); return interaction.reply({ content: '❌ บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง', flags: MessageFlags.Ephemeral }); }
                await interaction.reply({ content: `🗑️ ลบเรท${kl}แล้ว ${res.removed} รายการ${res.notFound.length ? `\n⚠️ ไม่พบ: ` + res.notFound.slice(0, 15).map(e => `\`${e}\``).join(' ') : ''}${errors.length ? `\n⚠️ อ่านไม่ได้: ` + errors.slice(0, 5).map(e => `\`${e}\``).join(' ') : ''}`, flags: MessageFlags.Ephemeral });
                await refreshPanel();
                return;
            }
        }

        // ── กดปิดห้อง (ขั้นที่ 1): ถามยืนยันก่อน กันเผลอกดปิด ──
        if (interaction.isButton() && interaction.customId === 'btn_done') {
            const data = activeTicketData[interaction.channel.id];
            if (!data) return interaction.reply({ content: '❌ ไม่พบข้อมูลตั๋วของห้องนี้ (ข้อมูลอาจหายหลังบอทรีสตาร์ท)', flags: MessageFlags.Ephemeral });
            if (!interaction.member.roles.cache.has(ADMIN_ROLE_ID))
                return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นที่ปิดห้องได้ครับ', flags: MessageFlags.Ephemeral });

            const note = data.award ? '\n♻️ ห้องนี้เคยปิดแล้ว ถ้ายืนยัน จะคืนแต้มเดิมและคำนวณใหม่ทั้งหมด' : '';
            return interaction.reply({
                content: `⚠️ **ยืนยันปิดห้อง #${data.qNum} ?**\nกด "ยืนยันปิดห้อง" ก่อน ถึงจะไปขั้นเลือกประเภทสินค้า · ถ้าเผลอกด ให้กด "ไม่ปิด"` + note,
                components: [new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId('btn_done_confirm').setLabel('ยืนยันปิดห้อง').setEmoji(btnEmoji('close')).setStyle(ButtonStyle.Danger),
                    new ButtonBuilder().setCustomId('btn_done_abort').setLabel('ไม่ปิด').setEmoji('↩️').setStyle(ButtonStyle.Secondary)
                )],
                flags: MessageFlags.Ephemeral
            });
        }

        // ── ไม่ปิด ──
        if (interaction.isButton() && interaction.customId === 'btn_done_abort') {
            return interaction.update({ content: '👌 ไม่ปิดห้อง — ยกเลิกแล้วครับ', components: [] });
        }

        // ── ยืนยันปิดห้อง (ขั้นที่ 2): ถ้ามี QR หลายใบ → ให้แอดมินเลือกสลิปที่นับก่อน แล้วค่อยเลือกประเภท (ปิดซ้ำได้) ──
        if (interaction.isButton() && interaction.customId === 'btn_done_confirm') {
            const data = activeTicketData[interaction.channel.id];
            if (!data) return interaction.reply({ content: '❌ ไม่พบข้อมูลตั๋วของห้องนี้ (ข้อมูลอาจหายหลังบอทรีสตาร์ท)', flags: MessageFlags.Ephemeral });
            if (!interaction.member.roles.cache.has(ADMIN_ROLE_ID))
                return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นที่ปิดห้องได้ครับ', flags: MessageFlags.Ephemeral });

            if (data.qrs?.length > 1) return interaction.update(buildSlipStep(data));   // หลาย QR → เลือกสลิปก่อน
            if (data.qrs?.length === 1) { data.price = data.qrs[0].amount; saveTickets(); }
            return interaction.update(buildTypeStep(data));
        }

        // ── เลือกสลิป/QR ที่นับ (เลือกได้หลายอัน) ──
        if (interaction.isStringSelectMenu() && interaction.customId === 'close_slips') {
            const data = activeTicketData[interaction.channel.id];
            if (!interaction.member.roles.cache.has(ADMIN_ROLE_ID)) return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นครับ', flags: MessageFlags.Ephemeral });
            if (!data?.qrs?.length) return interaction.reply({ content: '❌ ไม่พบข้อมูลตั๋ว', flags: MessageFlags.Ephemeral });
            data.closeSel = interaction.values;
            saveTickets();
            return interaction.update(buildSlipStep(data));
        }

        // ── ยืนยันสลิปที่เลือก → รวมยอดเป็นราคาออเดอร์ → ไปเลือกประเภทสินค้า ──
        if (interaction.isButton() && interaction.customId === 'close_slips_ok') {
            const data = activeTicketData[interaction.channel.id];
            if (!interaction.member.roles.cache.has(ADMIN_ROLE_ID)) return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นครับ', flags: MessageFlags.Ephemeral });
            if (!data?.qrs?.length) return interaction.reply({ content: '❌ ไม่พบข้อมูลตั๋ว', flags: MessageFlags.Ephemeral });
            const { total, picked } = slipSelection(data);
            if (!picked.length) return interaction.reply({ content: '❌ ยังไม่ได้เลือกสลิปเลยครับ', flags: MessageFlags.Ephemeral });
            data.price = total;
            data.paidQrs = picked.map(q => q.id);
            saveTickets();
            return interaction.update(buildTypeStep(data));
        }

        // ── เลือกประเภท / ยกเลิก ──
        if (interaction.isButton() && ['close_type_nitro', 'close_type_frame', 'close_type_goods', 'close_type_cancel'].includes(interaction.customId)) {
            const data = activeTicketData[interaction.channel.id];
            if (!interaction.member.roles.cache.has(ADMIN_ROLE_ID)) return interaction.reply({ content: '❌ เฉพาะแอดมินเท่านั้นครับ', flags: MessageFlags.Ephemeral });
            if (!data) return interaction.reply({ content: '❌ ไม่พบข้อมูลตั๋ว', flags: MessageFlags.Ephemeral });

            if (interaction.customId === 'close_type_cancel') {
                await interaction.deferReply();
                try {
                    await commitClose(interaction.channel, data, { cancel: true });
                } catch (err) {
                    console.error('❌ ยกเลิกออเดอร์ไม่สำเร็จ:', err);
                    return interaction.editReply({ content: '❌ ยกเลิกไม่สำเร็จ ยังไม่มีการเปลี่ยนแต้ม กรุณากดใหม่อีกครั้ง' });
                }
                interaction.channel.setName(`❌-${data.qNum}`).catch(() => {});
                return interaction.editReply({ embeds: [new EmbedBuilder().setColor('#E74C3C').setTitle('❌ ยกเลิกออเดอร์แล้ว')
                    .setDescription('ออเดอร์นี้ถูกยกเลิก ไม่มีการให้แต้ม (แต้มเดิมของตั๋วนี้ถูกคืนแล้ว ถ้ามี)\nระบบจะลบห้องภายใน 1 วัน')] });
            }

            const type    = interaction.customId.slice('close_type_'.length);   // nitro | frame | goods
            // ปิดซ้ำ → ใช้ชื่อเดิมที่แอดมินยืนยันแล้ว
            const suggested = data.productName || null;

            const input = new TextInputBuilder().setCustomId('product_name')
                .setLabel(suggested ? 'ชื่อสินค้า (ชื่อเดิม แก้ได้)' : 'ชื่อสินค้า')
                .setStyle(TextInputStyle.Short).setPlaceholder(type === 'goods' ? 'เช่น Netflix 1 เดือน / Spotify Premium' : 'เช่น กากสุด').setMaxLength(100).setRequired(true);
            if (suggested) input.setValue(String(suggested).slice(0, 100));

            const costInput = new TextInputBuilder().setCustomId('cost').setLabel(type === 'goods' ? 'ต้นทุน (บาท)' : 'ต้นทุน (ไม่ใส่ = ใช้ตามเรทที่ตั้งไว้)')
                .setStyle(TextInputStyle.Short).setPlaceholder('เช่น 34.07').setMaxLength(12).setRequired(false);
            const prevCost = salesData.find(x => x.key === `C${interaction.channel.id}`)?.cost;
            if (prevCost != null) costInput.setValue(String(prevCost));

            const modal = new ModalBuilder().setCustomId(`close_info_${type}`).setTitle('📦 ข้อมูลสินค้า')
                .addComponents(new ActionRowBuilder().addComponents(input), new ActionRowBuilder().addComponents(costInput));
            return interaction.showModal(modal);
        }

        // ── กรอกข้อมูลแล้ว → ให้แต้ม (ถ้า error จะไม่ให้แต้มเลย) ──
        if (interaction.isModalSubmit() && interaction.customId.startsWith('close_info_')) {
            const type = interaction.customId.slice('close_info_'.length);
            const data = activeTicketData[interaction.channel.id];
            if (!data) return interaction.reply({ content: '❌ ไม่พบข้อมูลตั๋วนี้', flags: MessageFlags.Ephemeral });
            const productName = interaction.fields.getTextInputValue('product_name').trim();
            let costRaw = '';
            try { costRaw = interaction.fields.getTextInputValue('cost').trim(); } catch { /* ฟอร์มเก่าไม่มีช่องต้นทุน */ }
            const costNum = costRaw === '' ? null : Number(costRaw.replace(/,/g, ''));
            if (costRaw !== '' && !(costNum >= 0))
                return interaction.reply({ content: '❌ ต้นทุนต้องเป็นตัวเลข เช่น 34.07 (เว้นว่างได้)', flags: MessageFlags.Ephemeral });
            await interaction.deferReply();   // ตอบก่อน 3 วินาที

            let result;
            try {
                result = await commitClose(interaction.channel, data, { type, productName, cost: costNum });
            } catch (err) {
                console.error('❌ ปิดห้องไม่สำเร็จ:', err);
                return interaction.editReply({ content: '❌ ปิดห้องไม่สำเร็จ **ยังไม่มีการให้แต้ม** กรุณากดปิดห้องใหม่อีกครั้ง' });
            }

            const embed = new EmbedBuilder()
                .setColor('#2ECC71').setTitle('✅ ปิดห้องแล้ว')
                .setDescription(`ห้องนี้ถูกปิดแล้วครับ ระบบจะลบห้องภายใน 1 วัน (ถ้ามีการปิดอีกจะนับเวลาใหม่)\n\n` +
                    (result.pts ? `⭐ ได้รับ ${result.pts} แต้ม (คงเหลือ ${result.balance} แต้ม)` : '⚠️ ไม่ได้แต้ม (ไม่พบยอดจาก QR หรือไม่มีตัวตนลูกค้า)') +
                    (result.reclosed ? '\n♻️ ปิดซ้ำ: คืนแต้มเดิมและคำนวณใหม่แล้ว' : '') +
                    `\n\n💖 ขอบคุณที่ใช้บริการครับ ฝากรีวิวได้ที่ <#${REVIEW_CHANNEL_ID}>`);
            await interaction.editReply({ embeds: [embed] });
            interaction.channel.setName(`✅-${data.qNum}`).catch(() => {});
            return;
        }

    } catch (err) {
        console.error('❌ Error:', err);
        try {
            if (interaction && !interaction.replied && !interaction.deferred)
                await interaction.reply({ content: '❌ เกิดข้อผิดพลาด กรุณาลองใหม่', flags: MessageFlags.Ephemeral });
            else if (interaction && interaction.deferred)
                await interaction.followUp({ content: '❌ เกิดข้อผิดพลาดในการประมวลผล', flags: MessageFlags.Ephemeral });
        } catch (_) {}
    }
});

// ==========================================
// [ 8. Login ]
// ==========================================
// ⚠️ ห้ามเขียนโทเคนตรงๆ ในโค้ด — ใส่ไว้ในไฟล์ .env เป็น TOKEN=your_token_here
// ══════════════════════════════════════════════════════════
//  เช็คเรทกรอบรูป (𝐂𝐎𝐌𝐄𝐓 𝐍𝐄𝐖) — ห้องเช็คเรทเท่านั้น
// ══════════════════════════════════════════════════════════
const RATE_CHECK_CHANNEL_ID = '1554881839422906498';   // ห้องเช็คเรท (นอกจากนี้ทำงานเฉพาะห้องทิคเก็ตของลูกค้าที่เปิดไว้)
const RATE_SHOP_NAME        = '𝐂𝐎𝐌𝐄𝐓 𝐍𝐄𝐖';

// ไฟล์เรทที่แอดมินแก้เองได้ (ผูกกับราคา Discord ไม่ใช้ชื่อสินค้า) — แยก 2 ไฟล์:
//   rates.json       = เรทเมลพาส      [{"discordPrice":739,"shopPrice":270}, {"discordPrice":1000,"shopPrice":230,"bundle":4}, ...]
//   gift_rates.json  = เรทลิงก์กิฟต์   [{"discordPrice":739,"shopPrice":300}, ...]   (ช่อง shopPrice = ราคาขายของไฟล์นั้น · bundle ไม่ใส่ = ชิ้นเดียว)
const RATES_FILE      = require('path').join(__dirname, 'rates.json');
const GIFT_RATES_FILE = require('path').join(__dirname, 'gift_rates.json');
const rateFileOf    = kind => (kind === 'gift' ? GIFT_RATES_FILE : RATES_FILE);
const rateKindLabel = kind => (kind === 'gift' ? 'ลิงก์กิฟต์' : 'เมลพาส');

// เรทในโค้ด: ใช้เป็นค่าฐานเสมอ (ไม่มี rates.json / เรทในไฟล์ขาด → ใช้ชุดนี้ ไม่ขึ้น "รอเรท")
// แก้ใน /ratepanel หรือ /rate แล้วบอทจะเขียนชุดเรทล่าสุดลงบล็อกนี้ให้เอง (ไม่ต้องแก้มือ)
// >>> RATES_CODE_BEGIN
const DEFAULT_MAIL_RATES = [
    { discordPrice: 209, shopPrice: 45 },
    { discordPrice: 250, shopPrice: 55 },
    { discordPrice: 295, shopPrice: 80 },
    { discordPrice: 339, shopPrice: 90 },
    { discordPrice: 359, shopPrice: 95 },
    { discordPrice: 380, shopPrice: 110 },
    { discordPrice: 425, shopPrice: 120 },
    { discordPrice: 440, shopPrice: 130 },
    { discordPrice: 459, shopPrice: 160 },
    { discordPrice: 475, shopPrice: 170 },
    { discordPrice: 539, shopPrice: 200 },
    { discordPrice: 380, shopPrice: 100, bundle: 2 },
    { discordPrice: 440, shopPrice: 130, bundle: 2 },
    { discordPrice: 475, shopPrice: 140, bundle: 2 },
    { discordPrice: 490, shopPrice: 150, bundle: 2 },
    { discordPrice: 510, shopPrice: 160, bundle: 2 },
    { discordPrice: 539, shopPrice: 170, bundle: 2 },
    { discordPrice: 560, shopPrice: 180, bundle: 2 },
    { discordPrice: 589, shopPrice: 220, bundle: 2 },
    { discordPrice: 639, shopPrice: 260, bundle: 2 },
    { discordPrice: 689, shopPrice: 270, bundle: 2 },
    { discordPrice: 739, shopPrice: 285, bundle: 2 },
    { discordPrice: 860, shopPrice: 345, bundle: 2 },
    { discordPrice: 475, shopPrice: 115, bundle: 3 },
    { discordPrice: 539, shopPrice: 130, bundle: 3 },
    { discordPrice: 589, shopPrice: 200, bundle: 3 },
    { discordPrice: 660, shopPrice: 220, bundle: 3 },
    { discordPrice: 710, shopPrice: 255, bundle: 3 },
    { discordPrice: 739, shopPrice: 260, bundle: 3 },
    { discordPrice: 789, shopPrice: 310, bundle: 3 },
    { discordPrice: 860, shopPrice: 375, bundle: 3 },
    { discordPrice: 1010, shopPrice: 475, bundle: 3 },
    { discordPrice: 560, shopPrice: 150, bundle: 4 },
    { discordPrice: 660, shopPrice: 170, bundle: 4 },
    { discordPrice: 710, shopPrice: 220, bundle: 4 },
    { discordPrice: 880, shopPrice: 399, bundle: 4 },
    { discordPrice: 909, shopPrice: 400, bundle: 4 },
    { discordPrice: 1760, shopPrice: 499, bundle: 4 },
    { discordPrice: 689, shopPrice: 220, bundle: 5 },
    { discordPrice: 810, shopPrice: 250, bundle: 5 },
];
const DEFAULT_GIFT_RATES = [
    { discordPrice: 250, shopPrice: 75 },
    { discordPrice: 339, shopPrice: 90 },
    { discordPrice: 380, shopPrice: 110 },
    { discordPrice: 425, shopPrice: 125 },
    { discordPrice: 440, shopPrice: 140 },
    { discordPrice: 475, shopPrice: 155 },
    { discordPrice: 539, shopPrice: 170 },
    { discordPrice: 440, shopPrice: 150, bundle: 2 },
    { discordPrice: 475, shopPrice: 160, bundle: 2 },
    { discordPrice: 510, shopPrice: 170, bundle: 2 },
    { discordPrice: 539, shopPrice: 190, bundle: 2 },
    { discordPrice: 560, shopPrice: 190, bundle: 2 },
    { discordPrice: 589, shopPrice: 195, bundle: 2 },
    { discordPrice: 639, shopPrice: 200, bundle: 2 },
    { discordPrice: 660, shopPrice: 215, bundle: 2 },
    { discordPrice: 739, shopPrice: 245, bundle: 2 },
    { discordPrice: 860, shopPrice: 330, bundle: 2 },
    { discordPrice: 909, shopPrice: 350, bundle: 2 },
    { discordPrice: 1010, shopPrice: 390, bundle: 2 },
];
// <<< RATES_CODE_END

function readRateFile(file) {
    try {
        const data = JSON.parse(require('fs').readFileSync(file, 'utf-8'));
        return Array.isArray(data) ? data : [];
    } catch (err) {
        if (err.code !== 'ENOENT') console.error(`❌ อ่าน ${require('path').basename(file)} ไม่ได้:`, err.message);
        return [];
    }
}

/** ครั้งแรกที่ยังไม่มี gift_rates.json → ดึงราคากิฟต์เดิมจาก rates.json (ช่อง giftPrice) มาสร้างให้ ไม่ต้องตั้งใหม่ */
function ensureGiftRates() {
    if (require('fs').existsSync(GIFT_RATES_FILE)) return;
    let gift = readRateFile(RATES_FILE)
        .filter(r => r.giftPrice != null && r.giftPrice !== '' && Number.isFinite(Number(r.giftPrice)))
        .map(r => { const e = { discordPrice: r.discordPrice, shopPrice: Number(r.giftPrice) }; if (rateBundleOf(r) >= 2) e.bundle = rateBundleOf(r); return e; });
    if (!gift.length) gift = DEFAULT_GIFT_RATES.map(r => ({ ...r }));   // ไม่มีราคากิฟต์เก่า → ใช้เรทกิฟต์ในโค้ด
    try { writeAtomic(GIFT_RATES_FILE, JSON.stringify(gift, null, 2)); console.log(`[เรท] สร้าง gift_rates.json จากเรทกิฟต์เดิม ${gift.length} รายการ`); }
    catch (err) { console.error('❌ สร้าง gift_rates.json ไม่สำเร็จ:', err.message); }
}

/** โหลดเรททุกครั้งที่ใช้ kind = 'mail' | 'gift' — เอาค่าจากไฟล์ทับค่าฐานในโค้ด (ไม่มีไฟล์ / ไฟล์ขาด → ยังได้เรทจากโค้ด) */
function loadRates(kind = 'mail') {
    ensureGiftRates();
    const gift = kind === 'gift';
    const keyOf = r => `${gift ? giftGroupOf(rateBundleOf(r)) : rateBundleOf(r)}:${Number(r.discordPrice)}`;
    const m = new Map();
    for (const r of (gift ? DEFAULT_GIFT_RATES : DEFAULT_MAIL_RATES)) m.set(keyOf(r), { ...r });
    for (const r of readRateFile(rateFileOf(kind))) m.set(keyOf(r), r);
    const list = [...m.values()];
    return gift ? normalizeGiftRates(list) : list;
}
/** ลิงก์กิฟต์มีแค่ 2 หมวด: ชิ้นเดียว / บันเดิล (ไม่แยกจำนวนชิ้น) → bundle ≥ 2 รวมเป็นหมวดบันเดิลหมวดเดียว (เก็บเป็น bundle: 2) · ราคา Discord ซ้ำในหมวดเดียวกันให้ตัวหลังชนะ */
const giftGroupOf = n => (Number(n) >= 2 ? 2 : 1);
function normalizeGiftRates(list) {
    const m = new Map();
    for (const r of list) {
        const g = giftGroupOf(rateBundleOf(r));
        const e = { ...r };
        delete e.bundle;
        if (g >= 2) e.bundle = 2;
        m.set(`${g}:${Number(r.discordPrice)}`, e);
    }
    return [...m.values()];
}
function saveRates(list, kind = 'mail') {
    ensureGiftRates();   // กันราคากิฟต์เก่าหายก่อนจะเขียนทับ rates.json
    const clean = kind === 'gift' ? list : list.map(({ giftPrice, ...r }) => r);   // rates.json ไม่เก็บราคากิฟต์อีกแล้ว
    writeAtomic(rateFileOf(kind), JSON.stringify(clean, null, 2));
    syncRatesToCode(kind, clean);   // แก้ใน /ratepanel แล้วเขียนลงโค้ด (DEFAULT_*_RATES) ให้ตรงกัน
    // ราคาขายในพาเนลเปลี่ยน → ซิงก์ราคาขึ้นเว็บใหม่ทันที
    try { if (dataSync && dataSync.pushCatalog) dataSync.pushCatalog().catch(() => {}); } catch {}
}

/** ข้อความตัวแปรเรทในโค้ด (บล็อก RATES_CODE_BEGIN … RATES_CODE_END) */
function rateCodeText(list, name, gift) {
    const lines = list.map(r => {
        const b = rateBundleOf(r);
        const bundle = b >= 2 ? `, bundle: ${gift ? 2 : b}` : '';
        return `    { discordPrice: ${Number(r.discordPrice)}, shopPrice: ${Number(r.shopPrice)}${bundle} },`;
    });
    return `const ${name} = [\n${lines.join('\n')}\n];`;
}

/** เขียนเรทล่าสุดกลับลงโค้ด index.js — ไฟล์เรทกับเรทในโค้ดตรงกันเสมอ (เขียนไม่สำเร็จ = แค่เตือน ไม่ทำให้บันทึกเรทพัง) */
function syncRatesToCode(kind, list) {
    try {
        const src   = fs.readFileSync(__filename, 'utf8');
        const begin = src.indexOf(RATES_CODE_BEGIN);
        const end   = src.indexOf(RATES_CODE_END);
        if (begin < 0 || end < begin) return;
        const mail = kind === 'gift' ? loadRates('mail') : list;
        const gift = kind === 'gift' ? normalizeGiftRates(list) : loadRates('gift');
        const block = `${RATES_CODE_BEGIN}\n${rateCodeText(mail, 'DEFAULT_MAIL_RATES', false)}\n${rateCodeText(gift, 'DEFAULT_GIFT_RATES', true)}\n`;
        const next = src.slice(0, begin) + block + src.slice(end);
        if (next === src) return;
        const tmp = __filename + '.tmp';
        fs.writeFileSync(tmp, next);
        fs.renameSync(tmp, __filename);
    } catch (err) {
        console.error('⚠️ เขียนเรทลงโค้ดไม่สำเร็จ (บันทึกไฟล์เรทแล้ว):', err.message);
    }
}

// ── OCR ในเครื่อง (tesseract.js) — ไม่ใช้ AI/API ภายนอก ──
// ติดตั้ง: npm i tesseract.js   (ครั้งแรกจะโหลดไฟล์ภาษา tha+eng แล้วเก็บไว้ในโฟลเดอร์ ocr-cache)
let ocrWorkerPromise = null;
function getOcrWorker() {
    if (!ocrWorkerPromise) {
        // require อยู่ใน promise เพื่อให้ "ไม่ได้ติดตั้งโมดูล" กลายเป็น error ที่จับได้ ไม่ใช่ทำให้บอททั้งตัวล่ม
        ocrWorkerPromise = Promise.resolve()
            .then(() => require('tesseract.js'))
            .then(T => T.createWorker(['tha', 'eng'], 1, { cachePath: require('path').join(__dirname, 'ocr-cache') }))
            .catch(err => { ocrWorkerPromise = null; throw err; });
    }
    return ocrWorkerPromise;
}

/** ดึงราคา (จำนวนเต็ม) ทั้งหมดจากข้อความหนึ่งบรรทัด เช่น "ไม่มี Nitro ฿1,099.00" → [1099] */
function numbersIn(line) {
    const out = [];
    for (const m of String(line).matchAll(/(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?/g)) {
        const raw = m[1].replace(/,/g, '');
        const n = parseInt(raw, 10);
        if (n >= 10) out.push(n);
        // OCR มักอ่านสัญลักษณ์ ฿ เป็นเลข 8 (เช่น ฿250 → 8250) → ลองตัด 8 ตัวหน้าออกอีกค่าหนึ่งด้วย
        if (!m[1].includes(',') && raw.length === 4 && raw[0] === '8') {
            const stripped = parseInt(raw.slice(1), 10);
            if (stripped >= 10) out.push(stripped);
        }
    }
    return out;
}

/** ทำชื่อให้เทียบกันได้: ตัดช่องว่าง/วรรคตอน/วรรณยุกต์-สระบนล่าง, ตัวพิมพ์เล็ก (OCR ไทยมักเพี้ยนตรงพวกนี้) */
function normProductName(t) {
    return String(t).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}
function diceSimilarity(a, b) {
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    const grams = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
    const A = grams(a), B = grams(b);
    let inter = 0;
    for (const [g, c] of A) inter += Math.min(c, B.get(g) || 0);
    return (2 * inter) / ((a.length - 1) + (b.length - 1));
}

/**
 * หาสินค้าจากรูป: อ่านแค่ 2 อย่างจากข้อความ OCR = "ชื่อสินค้า" (ใต้รูป) + "ตัวเลขราคา" แล้วไปหาใน discord_shop.json
 *  1) ชื่อ — เทียบทีละบรรทัดแบบยืดหยุ่น (ตัดวรรคตอน/วรรณยุกต์ + ความคล้ายของตัวอักษร) เพราะ OCR ไทยมักเพี้ยนเล็กน้อย
 *  2) ราคา — เลขที่อ่านได้ต้องตรงกับ price หรือ priceNitro ของสินค้านั้น (ใช้ยืนยัน/ตัดสินเมื่อชื่อคล้ายหลายชิ้น)
 * คืน { name, price, priceConfirmed } ของสินค้าที่ตรงที่สุด หรือ null ถ้าไม่มั่นใจพอ
 * (price ที่คืน = ราคา Discord ใน discord_shop.json ซึ่งเอาไปเทียบกับเรทพาเนลต่อ)
 */
const NAME_MATCH_MIN = 0.7;
function matchRateText(text, frames = loadFrames()) {
    const lines = String(text).split(/\r?\n/).map(normProductName).filter(l => l.length >= 2);
    if (!lines.length) return null;
    const nums = new Set(String(text).split(/\r?\n/).flatMap(numbersIn));   // ตัวเลขราคาทั้งหมดที่อ่านได้จากรูป
    const priceHit = f => nums.has(f.price) || (f.priceNitro > 0 && nums.has(f.priceNitro));

    let scored = [];
    for (const f of frames) {
        const n = normProductName(f.name || '');
        if (n.length < 2) continue;
        let sc = 0;
        for (const l of lines) {
            let v = 0;
            if (l === n) v = 1;
            else if (n.length >= 4) {
                // ชื่อโผล่ในบรรทัดและครอบคลุมเกือบทั้งบรรทัด = เกือบแน่ (กันชื่อสั้นอย่าง "ผีเสื้อ" ไปแอบอยู่ในชื่อยาวของสินค้าอื่น)
                v = (l.includes(n) && n.length / l.length >= 0.8) ? 0.95 : diceSimilarity(l, n);
            }   // ชื่อสั้นกว่า 4 ตัว: ต้องตรงทั้งบรรทัดเท่านั้น กันเดามั่ว
            if (v > sc) sc = v;
        }
        if (sc >= NAME_MATCH_MIN) scored.push({ f, sc, hit: priceHit(f) });
    }
    if (!scored.length) return null;

    // อ่านราคาได้และมีสินค้าที่ "ชื่อคล้าย + ราคาตรง" → เหลือเฉพาะพวกนั้น (ราคาช่วยตัดสินเวลาชื่อคล้ายกันหลายชิ้น)
    const confirmed = scored.filter(x => x.hit);
    const priceConfirmed = confirmed.length > 0;
    if (priceConfirmed) scored = confirmed;

    scored.sort((a, b) => b.sc - a.sc);
    const top = scored[0];
    // มีชื่ออื่นที่คะแนนสูสีมากและเป็นคนละสินค้า (และราคาก็ไม่ช่วยแยก) → ไม่เดา
    const rival = scored.find(x => x.f.name !== top.f.name && top.sc - x.sc < 0.05);
    if (rival) return null;
    return { name: top.f.name, price: top.f.price, priceConfirmed };
}

/**
 * ตรวจว่าในรูปเป็น "บันเดิล" ไหม จากข้อความ OCR
 *  - เจอคำว่า บันเดิล/bundle  หรือ  "ประกอบไปด้วยไอเทม N รายการ" / "includes N items"
 *  - จำนวนชิ้น = เลข N (2-20) ถ้าอ่านเลขไม่ได้ → count = 0 (ให้แอดมินยืนยัน ไม่เดาเป็น 1 ชิ้น)
 *  - ราคา: หาคู่เลข (ราคาเต็ม, ราคาลด) ที่ส่วนลดตรงกับ "(-NN%)" ในรูป → ราคาเต็ม = ราคาไม่มี Nitro, ราคาลด = ราคามี Nitro
 */
function detectBundle(text) {
    const t = String(text);
    const nameHit  = /บัน\s*เดิล|bundle/i.test(t);
    const countM   = t.match(/(?:ไอ\s*เทม|item)\s*(\d{1,2})\s*รายการ/i) || t.match(/(\d{1,2})\s*(?:รายการ|items?\b)/i);
    const countRaw = countM ? parseInt(countM[1], 10) : 0;
    const count    = countRaw >= 2 && countRaw <= 20 ? countRaw : 0;
    if (!nameHit && !(count && /ประกอบ|includes/i.test(t))) return null;

    // บรรทัดชื่อบันเดิล (ใช้แสดงผล) — ข้ามบรรทัดคำอธิบาย/ข้อกำหนด เช่น "เมื่อคลิก ซื้อบันเดิล แสดงว่ายอมรับ..."
    const lines = t.split(/\r?\n/).map(l => l.trim());
    const isNoise = l => /ประกอบ|includes|เมื่อคลิก|ยอมรับ|ข้อกำหนด|ให้บริการ|ชำระเงิน|แสดงว่า|ซื้อ/i.test(l);
    const bundleRe = /บั?น?\s*เด\s*[ิ็]?\s*ล|bundle/i;
    const titleLine = lines.find(l => l && l.length <= 80 && !isNoise(l) && bundleRe.test(l))
        || lines.find(l => l && !isNoise(l) && bundleRe.test(l)) || '';
    const title = titleLine.replace(/\s+/g, ' ').trim();

    // ราคา: ใช้ % ส่วนลดยืนยันคู่เลข
    // OCR มักอ่านสัญลักษณ์ ฿ เป็นตัวเลขติดหน้า (฿1,140 → 81140 / 91140, ฿589 → 8589) → ลองทั้งแบบเดิมและแบบตัดเลขหน้าออก
    // แล้วให้ % ส่วนลดเป็นตัวตัดสินว่าคู่ไหนถูก (ไม่ตรง % = ไม่ใช้)
    const candsOf = (line) => {
        const out = new Set();
        for (const m of String(line).matchAll(/\d[\d,]*/g)) {
            const raw = m[0].replace(/,/g, '');
            if (raw.length < 2 || raw.length > 6) continue;
            const n = parseInt(raw, 10);
            if (n >= 10) out.add(n);
            if (raw.length >= 4 && /^[0-9]/.test(raw)) {              // ตัดเลขหน้า 1 ตัว (฿ ที่ถูกอ่านเป็นเลข)
                const st = parseInt(raw.slice(1), 10);
                if (st >= 10) out.add(st);
            }
        }
        return [...out].filter(n => n < 100000);
    };
    let priceNo = null, priceNitro = null;
    const pctLine = lines.find(l => /-\s*\d{1,2}\s*%/.test(l));
    const pctM = (pctLine || t).match(/-\s*(\d{1,2})\s*%/);
    if (pctM) {
        const d = parseInt(pctM[1], 10);
        const pick = (nums) => {
            let best = null;
            for (const a of nums) for (const b of nums) {
                if (b >= a || a < 50) continue;
                if (Math.abs(Math.round((1 - b / a) * 100) - d) <= 1 && (!best || a > best.a)) best = { a, b };
            }
            return best;
        };
        // เริ่มจากบรรทัดที่มี % (ราคาอยู่บรรทัดเดียวกัน) ไม่เจอค่อยลองทั้งรูป
        const best = (pctLine && pick(candsOf(pctLine))) || pick(candsOf(t));
        if (best) { priceNo = best.a; priceNitro = best.b; }
    }
    // OCR อ่าน % / ราคาไม่ออก → ไม่สนตัวอักษรสกุลเงิน (THB/THE/฿/ตัวเพี้ยน) อ่านเฉพาะ "ตัวเลขรูปแบบ N.00"
    // ราคามี Nitro ถูกกว่าไม่มี Nitro เสมอ → ตัวมาก = ไม่มี Nitro, ตัวน้อย = มี Nitro (ไม่สนลำดับในรูป)
    if (priceNo == null || priceNitro == null) {
        // 1) ตัวเลขหลังสกุลเงิน (THB-860.00 / ฿860 / THB 710.00) — ทนต่อ OCR ที่อ่าน ฿/THB เพี้ยน
        const curAmts = [...t.matchAll(/(?:THB|฿|บาท)[^\d\n]{0,5}(\d[\d,]*(?:\.\d{1,2})?)/gi)]
            .map(m => parseFloat(m[1].replace(/,/g, '')))
            .filter(n => n >= 50 && n < 100000);
        // 2) ตัวเลขรูปแบบ N.00 ทั้งข้อความ
        const decAmts = [...t.matchAll(/(\d[\d,]*)\.(\d{2})(?!\d)/g)]
            .map(m => parseFloat(m[1].replace(/,/g, '') + '.' + m[2]))
            .filter(n => n >= 50 && n < 100000);
        const amts = curAmts.length ? curAmts : decAmts;
        // ฿ ที่ถูกอ่านเป็นเลขติดหน้า (฿1,160 → 81160) → ถ้ายาว 5 หลักขึ้นไปลองตัดเลขหน้าออกด้วย
        const fix = (n, other) => (n >= 10000 && other != null && n > other * 5) ? parseFloat(String(Math.trunc(n)).slice(1)) : n;
        const uniq = [...new Set(amts)];
        if (uniq.length >= 2) {
            // ราคามี Nitro ถูกกว่าไม่มี Nitro เสมอ → ตัวมาก = ไม่มี Nitro, ตัวน้อย = มี Nitro
            const a = fix(uniq[0], uniq[1]);
            const c = fix(uniq[1], a);
            const full = Math.max(a, c), sale = Math.min(a, c);
            if (full > sale) {
                if (priceNo == null) priceNo = full;
                if (priceNitro == null) priceNitro = sale;
            }
        } else if (uniq.length === 1 && priceNo == null) {
            priceNo = uniq[0];   // เจอตัวเดียว = ราคาเต็ม (ไม่มี Nitro) · ราคาลดไม่เดา
        }
    }
    return { count, title, priceNo, priceNitro };
}

/** อ่านการ์ดสินค้าจากรูปด้วย OCR ในเครื่อง แล้วจับคู่กับ discord_shop.json */
async function readRateCard(attachment) {
    // รูปใหญ่ (กว้าง > OCR_MAX_WIDTH) → ให้ Discord ย่อให้ก่อนโหลด (เร็วขึ้น) ถ้าย่อไม่ได้ค่อยใช้รูปเดิม
    const OCR_MAX_WIDTH = 1000;
    let r = null;
    if (attachment.width && attachment.width > OCR_MAX_WIDTH && attachment.proxyURL) {
        try {
            const u = new URL(attachment.proxyURL);
            u.searchParams.set('width', String(OCR_MAX_WIDTH));
            u.searchParams.set('format', 'png');
            const rr = await fetch(u, { signal: AbortSignal.timeout(10000) });
            if (rr.ok) r = rr;
        } catch (_) { /* ใช้รูปเดิมแทน */ }
    }
    if (!r) r = await fetch(attachment.url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`โหลดรูปไม่ได้ (${r.status})`);
    const buf = Buffer.from(await r.arrayBuffer());
    const worker = await getOcrWorker();
    const { data } = await worker.recognize(buf);
    const text = data.text || '';
    const bundle = detectBundle(text);
    if (bundle) {
        console.log(`[เรท] ตรวจพบบันเดิล: "${bundle.title}" ${bundle.count || '?'} ชิ้น | ไม่มี Nitro ${bundle.priceNo} · มี Nitro ${bundle.priceNitro}\n${text.slice(0, 400)}`);
        return { name: null, price: null, bundle, text };
    }
    const hit = matchRateText(text);
    console.log(`[เรท] OCR อ่านได้ ${text.length} ตัวอักษร → ${hit ? 'สินค้า ' + hit.name + ' (ราคา ' + hit.price + (hit.priceConfirmed ? ' ✓ ตรงกับราคาในรูป' : ' ⚠ ไม่เห็นราคานี้ในรูป — ใช้ชื่อตัดสิน') + ')' : 'จับคู่ชื่อสินค้าไม่ได้'}\n${text.slice(0, 400)}`);
    return hit ?? { name: null, price: null };
}

// ── ฐานข้อมูลสินค้าจากหน้าร้าน Discord: อ่านจาก discord_shop.json (ไฟล์เดียวกับที่ตัวเช็คร้านอัปเดตให้เอง — ไม่ใช้ frames.json แล้ว) ──
const FRAMES_FILE = require('path').join(__dirname, process.env.SHOP_FILE || 'discord_shop.json');
let framesCache = { mtime: 0, list: [] };

const KIND_BY_TYPE = { 0: 'กรอบรูป', 1: 'เอฟเฟกต์โปรไฟล์', 2: 'ป้ายชื่อ', 1000: 'Bundles' };

/** ราคาบาทของ sku (ไม่สนตัวพิมพ์ currency) */
function thbPrice(sku, tier) {
    const arr = sku?.prices?.[tier]?.country_prices?.prices || [];
    const e = arr.find(p => String(p.currency).toLowerCase() === 'thb');
    return e ? e.amount / Math.pow(10, e.exponent ?? 2) : null;
}

/** แปลงสินค้าหนึ่งชิ้น — ถ้า toShopItem ใช้ไม่ได้/ได้ราคา null ให้เติมจากข้อมูลดิบเอง */
function normalizeShopItem(prod, col) {
    let item = null;
    try { item = toShopItem(prod, col); } catch {}
    if (!item) item = {};
    const sku  = prod.skus?.[0] || {};
    const meta = sku.tenant_metadata?.collectibles || {};
    if (!item.name)       item.name       = prod.name;
    if (!item.sku)        item.sku        = String(sku.id || prod.id);
    if (!item.productId)  item.productId  = String(prod.id);
    if (!item.collection) item.collection = col?.name || prod.collection || '';
    if (!item.kind || item.kind === 'สินค้า') item.kind = prod.kind || KIND_BY_TYPE[meta.type] || 'สินค้า';
    if (item.price == null)      item.price      = prod.price ?? thbPrice(sku, '0');
    if (item.priceNitro == null) item.priceNitro = prod.priceNitro ?? thbPrice(sku, '4');
    return item;
}

/** โหลดสินค้าจาก discord_shop.json แปลงเป็นรายการ { sku, name, kind, collection, price, priceNitro, bundle, image/asset } — ไฟล์เปลี่ยนจะโหลดใหม่เอง ไม่ต้องรีสตาร์ท */
function loadFrames() {
    try {
        const mtime = require('fs').statSync(FRAMES_FILE).mtimeMs;
        if (mtime !== framesCache.mtime) {
            const raw = JSON.parse(require('fs').readFileSync(FRAMES_FILE, 'utf-8'));
            const byProduct = new Map();   // สินค้าเดียวอยู่หลายคอลเลกชัน → เอาอันแรก
            const rawCols = raw.collections || raw.application_collections || [];
            for (const col of rawCols)
                for (const prod of col.products || [])
                    if (!byProduct.has(prod.id ?? prod.name)) byProduct.set(prod.id ?? prod.name, normalizeShopItem(prod, col));
            const list = [...byProduct.values()].filter(f => f.name);
            const priced = list.filter(f => f.price != null).length;
            framesCache = { mtime, list };
            console.log(`[ร้านค้า] โหลด ${require('path').basename(FRAMES_FILE)} → ${list.length} สินค้า (มีราคา ${priced})`);
        }
    } catch (err) {
        if (err.code !== 'ENOENT') console.error(`❌ อ่าน ${require('path').basename(FRAMES_FILE)} ไม่ได้:`, err.message);
    }
    return framesCache.list;
}


const RATE_CARD_COLOR = 0xFFFFFF;
// รูปใหญ่ของลูกค้าใต้ชื่อสินค้า (แกลเลอรี) — ค่าเริ่มต้นปิด ใช้รูปสินค้าเล็กมุมขวาแบบเดียวกับบอทเมโลดี้แทน (เปลี่ยนเป็น true ถ้าอยากได้รูปใหญ่ด้วย)
const RATE_CARD_SHOW_IMAGE = false;

/** หาสินค้าจากราคา Discord (ไม่มี Nitro) — ถ้าราคาซ้ำหลายชิ้นให้เลือกจากชื่อที่คล้ายที่สุด */
function lookupFrame(name, price) {
    const same = loadFrames().filter(f => f.price === price);
    if (!same.length) return null;
    if (same.length === 1) return same[0];
    const norm = t => String(t).replace(/\s+/g, '').toLowerCase();
    const n = norm(name);
    return same.find(f => norm(f.name) === n)
        ?? same.find(f => n.includes(norm(f.name)) || norm(f.name).includes(n))
        ?? same[0];
}

/** ห้องที่เช็คเรทได้: ห้องเช็คเรทโดยเฉพาะ / ห้องทิคเก็ตของลูกค้า (เจ้าของตั๋ว) / แอดมินส่งรูปที่ห้องไหนก็ได้ */
function rateCheckContext(message) {
    if (message.channel.id === RATE_CHECK_CHANNEL_ID) return 'channel';
    // แอดมินส่งรูปห้องไหนก็ได้ → ตอบกลับ (โหมดเงียบถ้าอ่านรูปไม่ออก เพราะอาจเป็นรูปทั่วไป)
    if (message.member?.roles.cache.has(ADMIN_ROLE_ID)) return 'ticket';
    const t = activeTicketData[message.channel.id];
    if (t && message.author.id === t.userId) return 'ticket';
    return null;
}

/**
 * หาเรทใน rates.json (ตัวเดียวกับพาเนล) ด้วย "ราคา Discord" ตรงตัว — ไม่ใช้สูตร ไม่ใช้ชื่อสินค้า
 * ไม่เจอ = null
 */
function findRate(discordPrice, rates = loadRates(), bundle = 1) {
    if (discordPrice == null) return null;
    // bundle: 1 = ชิ้นเดียว (เรทเก่าที่ไม่มีช่อง bundle ถือเป็นชิ้นเดียว) · 2,3,4,5… = บันเดิลกี่ชิ้น
    return rates.find(r => Number(r.discordPrice) === Number(discordPrice) && rateBundleOf(r) === Number(bundle || 1)) ?? null;
}
const rateBundleOf = r => { const n = Number(r?.bundle); return Number.isInteger(n) && n >= 2 ? n : 1; };
const bundleLabel  = (n, kind = 'mail') => (n >= 2 ? (kind === 'gift' ? 'บันเดิล' : `บันเดิล ${n} ชิ้น`) : 'ชิ้นเดียว');

const rateNum = v => (v != null && v !== '' && Number.isFinite(Number(v))) ? Number(v) : 0;

/**
 * ราคาขายของสินค้าหนึ่งชิ้น = ดึงจากเรทพาเนลล้วนๆ (ไม่มีสูตรคำนวณ)
 *   เมลพาส ไม่มี Nitro Boost = เรทของ "ราคา Discord (ไม่มี Nitro)"
 *   เมลพาส มี Nitro Boost    = เรทของ "ราคา Discord (มี Nitro)"
 *   ลิงก์ของขวัญ              = ราคากิฟต์ของเรท "ราคา Discord (ไม่มี Nitro)"
 * ถ้ายังไม่มีเรทนั้นในพาเนล → แสดง 0 รอแอดมินเพิ่มเรท
 */
function calcSellPrices(frame, name, bundle = 1) {
    // รายการที่ไม่มีราคา (ข้อมูลเก่า/ข้อมูลที่ส่งมาไม่ครบ) → เติมราคา/จำนวนชิ้นจาก discord_shop.json ก่อนคิดเรท
    if (frame && (frame.price == null || frame.priceNitro == null)) {
        const hit = loadFrames().find(f => (frame.sku && String(f.sku) === String(frame.sku))
            || (frame.productId && String(f.productId) === String(frame.productId))
            || (frame.name && f.name === frame.name && (!frame.kind || f.kind === frame.kind)));
        if (hit) {
            frame = {
                ...frame,
                name: frame.name || hit.name,
                price: frame.price ?? hit.price,
                priceNitro: frame.priceNitro ?? hit.priceNitro,
                bundle: frame.bundle ?? hit.bundle,
            };
        }
    }
    bundle = Number(bundle) >= 2 ? Number(bundle) : (Number(frame?.bundle) >= 2 ? Number(frame.bundle) : 1);
    // ราคามี Nitro ถูกกว่าไม่มี Nitro เสมอ → ถ้าข้อมูลสลับข้างกัน ให้สลับกลับ
    if (frame?.price != null && frame?.priceNitro != null && Number(frame.priceNitro) > Number(frame.price)) {
        frame = { ...frame, price: frame.priceNitro, priceNitro: frame.price };
    }
    const mailRates = loadRates('mail');
    const giftRates = loadRates('gift');
    const rNo     = findRate(frame.price, mailRates, bundle);
    const rNitro  = findRate(frame.priceNitro, mailRates, bundle);
    // กิฟต์: ดึงจากเรทกิฟต์ด้วย "ราคา Discord" เท่านั้น (ราคาเดียวกันทั้งมี/ไม่มี Nitro) · แยกแค่ ชิ้นเดียว / บันเดิล (ไม่สนจำนวนชิ้น)
    const gb      = giftGroupOf(bundle);
    const rGift   = findRate(frame.price, giftRates, gb);
    const sell = {
        mailNo:      rateNum(rNo?.shopPrice),
        mailNitro:   rateNum(rNitro?.shopPrice),
        gift:        rateNum(rGift?.shopPrice),
        mailMissing: !rNo && !rNitro,   // ยังไม่ได้ตั้งเรทเมลพาสของราคา/จำนวนชิ้นนี้
        giftMissing: !rGift,            // ยังไม่ได้ตั้งเรทกิฟต์
    };
    console.log(`[เรท] ${frame.name}${bundle >= 2 ? ' (บันเดิล ' + bundle + ' ชิ้น)' : ''} | ไม่มี Nitro ${frame.price} → ${rNo ? `เมล ${sell.mailNo}` : 'ไม่พบเรทเมล'}, ${rGift ? `กิฟต์ ${sell.gift}` : 'ไม่พบเรทกิฟต์'} | มี Nitro ${frame.priceNitro} → ${rNitro ? `เมล ${sell.mailNitro}` : 'ไม่พบเรท'}`);
    return sell;
}

// ── รูปสินค้าบนโปรไฟล์ลูกค้า: เอารูปโปรไฟล์คนที่ส่งรูปมา + กรอบ/ของตกแต่งของสินค้า ซ้อนกัน แล้วแนบเป็นรูปเล็กมุมขวาของการ์ด ──
// ต้องติดตั้ง: npm i @napi-rs/canvas   (ถ้าไม่ได้ติดตั้ง/ดึงข้อมูลไม่ได้ → ใช้รูปตัวอย่างเดิมจาก discord_shop.json แทน ไม่พัง)
const decoAssetCache = new Map();   // sku → { asset, at }
let canvasWarned = false;

/** หา asset ของกรอบรูป (avatar decoration) จาก discord_shop.json (ช่อง asset) หรือ API ร้านค้าของ Discord ด้วย sku */
async function resolveDecoAsset(frame) {
    const direct = frame.asset || frame.decoAsset || frame.decoration || frame.deco;
    if (direct) return String(direct);
    if (!frame.sku) return null;
    const hit = decoAssetCache.get(frame.sku);
    if (hit && (hit.asset || Date.now() - hit.at < 10 * 60 * 1000)) return hit.asset;   // เจอแล้วจำตลอด · ไม่เจอจำ 10 นาที
    let asset = null;
    try {
        const r = await fetch(`https://discord.com/api/v9/collectibles-products/${frame.sku}`, { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (r.ok) {
            const j = await r.json();
            asset = (j.items || []).find(i => i && i.asset && (i.type === 0 || i.type === undefined))?.asset || null;
        } else console.log(`[เรท] ดึงข้อมูลสินค้า ${frame.sku} ไม่ได้ (${r.status})`);
    } catch (err) { console.log(`[เรท] ดึงข้อมูลสินค้า ${frame.sku} ไม่ได้: ${err.message}`); }
    decoAssetCache.set(frame.sku, { asset, at: Date.now() });
    return asset;
}

// ── รูปสินค้าบนการ์ดเช็คราคา: ใช้รูป \"ตัวสินค้า\" ล้วนๆ ไม่เอารูปโปรไฟล์/รูปที่ลูกค้าส่งมา ──
//   กรอบรูป → วาดกรอบลงบนรูปโปรไฟล์ตัวอย่าง (ไฟล์ ./preview_avatar.png หรือ PREVIEW_AVATAR_URL) บนพื้นดำมุมมน เหมือนหน้าร้าน
//   เอฟเฟกต์โปรไฟล์ / ป้ายชื่อ → ใช้รูปจากช่อง image / preview / thumbnail ใน discord_shop.json (ใส่ลิงก์รูปสินค้าไว้ในช่องใดช่องหนึ่ง)
const PREVIEW_AVATAR_FILE = require('path').join(__dirname, 'preview_avatar.png');
const PREVIEW_AVATAR_URL  = '';   // ลิงก์รูปโปรไฟล์ตัวอย่าง (ว่าง = ใช้ไฟล์ preview_avatar.png · ไม่มีทั้งคู่ = วงกลมสีเทา)

/** ลิงก์รูปสินค้าตรงๆ จาก discord_shop.json (ถ้ามี) */
function productImageUrl(frame) {
    const u = frame.image || frame.preview || frame.thumbnail || frame.thumb || frame.imageUrl || frame.fallbackImage;
    if (/^https?:\/\//i.test(String(u || ''))) return String(u);
    // กรอบรูป (avatar decoration) ที่ไม่มีรูปลิงก์: ใช้รูปกรอบจาก CDN แทน
    if (frame.asset) return `https://cdn.discordapp.com/avatar-decoration-presets/${frame.asset}.png?size=256`;
    return null;
}

/** วาดกรอบสินค้าลงบนรูปโปรไฟล์ตัวอย่าง → { name, buffer } (ไม่สำเร็จ = null) */
async function makeDecoThumb(frame, no) {
    let lib;
    try { lib = require('@napi-rs/canvas'); }
    catch (_) { if (!canvasWarned) { canvasWarned = true; console.log('[เรท] ยังไม่ได้ติดตั้ง @napi-rs/canvas (npm i @napi-rs/canvas) → ไม่มีรูปสินค้า'); } return null; }
    try {
        const asset = await resolveDecoAsset(frame);
        if (!asset) return null;
        const get = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`โหลดรูปไม่ได้ (${r.status})`); return Buffer.from(await r.arrayBuffer()); };
        const decoBuf = await get(`https://cdn.discordapp.com/avatar-decoration-presets/${asset}.png?size=288&passthrough=false`);
        let av = null;
        try {
            if (require('fs').existsSync(PREVIEW_AVATAR_FILE)) av = await lib.loadImage(require('fs').readFileSync(PREVIEW_AVATAR_FILE));
            else if (PREVIEW_AVATAR_URL) av = await lib.loadImage(await get(PREVIEW_AVATAR_URL));
        } catch (e) { console.log('[เรท] โหลดรูปโปรไฟล์ตัวอย่างไม่ได้:', e.message); }
        const deco = await lib.loadImage(decoBuf);
        const S = 288, A = 240, off = (S - A) / 2;           // กรอบใหญ่กว่ารูปโปรไฟล์ 1.2 เท่า (เหมือนที่ Discord แสดง)
        const cv = lib.createCanvas(S, S), ctx = cv.getContext('2d');
        // พื้นดำมุมมน
        const r = 40;
        ctx.fillStyle = '#0b0b0d';
        ctx.beginPath(); ctx.moveTo(r, 0); ctx.arcTo(S, 0, S, S, r); ctx.arcTo(S, S, 0, S, r); ctx.arcTo(0, S, 0, 0, r); ctx.arcTo(0, 0, S, 0, r); ctx.closePath(); ctx.fill();
        // รูปโปรไฟล์ตัวอย่าง (วงกลม)
        ctx.save(); ctx.beginPath(); ctx.arc(S / 2, S / 2, A / 2, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
        if (av) ctx.drawImage(av, off, off, A, A); else { ctx.fillStyle = '#4e5058'; ctx.fillRect(off, off, A, A); }
        ctx.restore();
        ctx.drawImage(deco, 0, 0, S, S);
        return { name: `deco_${no || 0}.png`, buffer: cv.toBuffer('image/png') };
    } catch (err) {
        console.log(`[เรท] วาดรูปสินค้าไม่สำเร็จ (${frame.name}): ${err.message}`);
        return null;
    }
}

/**
 * สร้างการ์ดราคา (Components V2) การ์ดเดียว — ลูกค้าส่งมาหลายรูปก็ตอบทีเดียว
 * items = [{ frame, sell }, ...]  แต่ละสินค้าเรียงต่อกันลงมาแบบเดียวกัน (ชื่อ/ประเภท/คอลเลกชัน → เมลพาส → ลิงก์ของขวัญ)
 * Discord จำกัด component รวมไม่เกิน 40 ชิ้นต่อข้อความ: แบบเต็ม (มีปุ่มตัวอย่างสินค้าทุกชิ้น) ใช้ได้ถึง 3 สินค้า
 * เกินนั้นสลับเป็นแบบกะทัดรัด (ลิงก์ตัวอย่างสินค้าเป็นข้อความแทนปุ่ม) รองรับได้ 5 สินค้า
 */
function buildRateCardMode(items, imageCount, guildId, full, withImg) {
    const D = require('discord.js');
    const baht = n => `${n.toFixed(2)} บาท`;
    const text = c => new D.TextDisplayBuilder().setContent(c);
    const sep = () => new D.SeparatorBuilder().setDivider(true).setSpacing(D.SeparatorSpacingSize.Small);
    const link = (label, url, emoji) => new D.ButtonBuilder()
        .setStyle(D.ButtonStyle.Link).setLabel(label).setURL(url).setEmoji(emoji);
    const MAIL_EMOJI = '<a:1394253628729987074:1565030898917707967>';
    const GIFT_EMOJI = '<a:Bnitro_Gift_melody:1576608383606198346>';
    const multi = imageCount > 1;   // หลายรูป → ใส่ป้าย "ภาพที่ X/N" ให้แต่ละรายการ

    const container = new D.ContainerBuilder().setAccentColor(RATE_CARD_COLOR);
    container.addTextDisplayComponents(text(`## <a:1486114861787254874:1564570857165037568> ตรวจสอบราคาสินค้า จำนวน ${imageCount} รูป`));
    if (!multi) container.addSeparatorComponents(sep());

    for (const { frame, sell, imageUrl, imageNo, thumbFile } of items) {
        const shopUrl = `https://discord.com/shop#itemSkuId=${frame.sku}`;
        const noRate = sell.mailMissing ? '\n⚠️ ยังไม่ได้ตั้งเรทเมลพาสของรายการนี้' : '';
        const mailPrices = `\`ไม่มี Nitro Boost ${baht(sell.mailNo)}\`\n\`มี Nitro Boost ${baht(sell.mailNitro)}\`${noRate}`;
        const giftBlock  = `### ${GIFT_EMOJI} ราคาขาย · ลิงก์ของขวัญ\n\`${baht(sell.gift)}\`${sell.giftMissing ? '\n⚠️ ยังไม่ได้ตั้งเรทกิฟต์ของรายการนี้' : ''}`;

        // หลายรูป: บอกว่ารายการนี้มาจากภาพที่เท่าไหร่ (ใต้หัวการ์ด / ก่อนชื่อสินค้า)
        if (multi && imageNo) {
            container.addTextDisplayComponents(text(`ภาพที่ ${imageNo}/${imageCount}`));
            container.addSeparatorComponents(sep());
        }
        // ชื่อสินค้า + รูปเล็กมุมขวา: รูปตัวสินค้า (กรอบวาดบนโปรไฟล์ตัวอย่าง / รูปจาก discord_shop.json) — ไม่ใช้รูปโปรไฟล์หรือรูปที่ลูกค้าส่งมา
        const thumbUrl = thumbFile ? `attachment://${thumbFile.name}` : productImageUrl(frame);   // รูปตัวสินค้าเท่านั้น
        const detail = `ประเภท : ${frame.kind}${frame.collection ? `\nคอลเลกชัน : ${frame.collection}` : ''}` + (full || !frame.sku ? '' : `\n[🛍️ ตัวอย่างสินค้า](${shopUrl})`);
        const infoText = `### ${frame.name}\n${detail}`;
        if (thumbUrl) {
            container.addSectionComponents(new D.SectionBuilder().addTextDisplayComponents(text(infoText)).setThumbnailAccessory(new D.ThumbnailBuilder().setURL(thumbUrl)));
        } else {
            container.addTextDisplayComponents(text(infoText));
        }
        // รูปสินค้า = รูปที่ลูกค้าส่งมา (เห็นสินค้าบนโปรไฟล์ของลูกค้าเอง)
        if (withImg && imageUrl) {
            container.addMediaGalleryComponents(
                new D.MediaGalleryBuilder().addItems(new D.MediaGalleryItemBuilder().setURL(imageUrl))
            );
        }
        container.addSeparatorComponents(sep());

        if (full && frame.sku) {
            // เมล + พาส  (ปุ่มตัวอย่างสินค้าอยู่ขวาของหัวข้อ)
            container.addSectionComponents(
                new D.SectionBuilder()
                    .addTextDisplayComponents(text(`### ${MAIL_EMOJI} ราคาขาย · เมลพาส`))
                    .setButtonAccessory(link('ตัวอย่างสินค้า', shopUrl, '🛍️'))
            );
            container.addTextDisplayComponents(text(mailPrices), text(giftBlock));
        } else {
            container.addTextDisplayComponents(text(`### ${MAIL_EMOJI} ราคาขาย · เมลพาส\n${mailPrices}\n${giftBlock}`));
        }
        container.addSeparatorComponents(sep());
    }

    container.addActionRowComponents(
        new D.ActionRowBuilder().addComponents(
            link('เมลพาส · เรท', `https://discord.com/channels/${guildId}/${RATE_MAIL_CHANNEL_ID}`, MAIL_EMOJI),
            link('ลิงก์ของขวัญ · เรท', `https://discord.com/channels/${guildId}/${RATE_GIFT_CHANNEL_ID}`, GIFT_EMOJI)
        )
    );
    return { components: [container], flags: D.MessageFlags.IsComponentsV2, allowedMentions: { repliedUser: false } };
}

/** นับ component ทั้งหมดในข้อความ (Discord จำกัด 40 รวมของที่ซ้อนอยู่ข้างใน — นับรูปในแกลเลอรีเป็น 1 ด้วยเพื่อความปลอดภัย) */
function countRateComponents(payload) {
    let c = 0;
    const walk = x => {
        if (Array.isArray(x)) return x.forEach(walk);
        if (x && typeof x === 'object') {
            if (typeof x.type === 'number') c++;
            else if (x.media) c++;   // รายการรูปในแกลเลอรี
            Object.values(x).forEach(walk);
        }
    };
    walk(payload.components.map(co => (co.toJSON ? co.toJSON() : co)));
    return c;
}

/** เลือกรูปแบบการ์ดที่ใหญ่ที่สุดที่ยังไม่เกิน 40 component: เต็ม+รูป → กะทัดรัด+รูป → เต็มไม่มีรูป → กะทัดรัดไม่มีรูป */
function buildRateCard(items, imageCount, guildId) {
    const modes = [];
    for (const img of (RATE_CARD_SHOW_IMAGE ? [true, false] : [false]))
        for (const full of [true, false]) modes.push([full, img]);
    let last = null;
    for (const [full, withImg] of modes) {
        last = buildRateCardMode(items, imageCount, guildId, full, withImg);
        if (countRateComponents(last) <= 40) break;
    }
    // แนบรูปสินค้าบนโปรไฟล์ที่วาดเอง (attachment://...)
    const files = items.filter(i => i.thumbFile).map(i => new AttachmentBuilder(i.thumbFile.buffer, { name: i.thumbFile.name }));
    if (files.length) last.files = files;
    return last;
}

async function handleRateCheck(message, ctx = 'channel') {
    const inTicket = ctx === 'ticket';
    let images = [...message.attachments.values()].filter(a => OCR_MIME.includes(a.contentType?.split(';')[0]));
    if (!images.length) return;
    if (inTicket) images = images.slice(0, 5);   // ในห้องทิคเก็ตมีสลิปปนได้ จำกัดจำนวนรูปต่อข้อความกันกินโควตา

    const adminPing = { content: `<@&${ADMIN_ROLE_ID}>`, allowedMentions: { roles: [ADMIN_ROLE_ID], repliedUser: false } };
    const toAdmin = (text) => message.reply({ ...adminPing, content: `${text} <@&${ADMIN_ROLE_ID}>` });

    const items = [];   // สินค้าที่อ่านเจอจากทุกรูป → ตอบรวมการ์ดเดียว
    for (const [imgIdx, a] of images.entries()) {
        let card;
        try {
            card = await readRateCard(a);
        } catch (err) {
            console.error('❌ อ่านการ์ดไม่สำเร็จ:', err);
            if (!inTicket) await toAdmin(`⚠️ อ่านรูปนี้ตอนนี้ไม่ได้ (${err.message}) ช่วยตรวจราคาให้หน่อยครับ`);
            continue;
        }
        const { name, price } = card;

        // ── บันเดิล: ไม่ใช้เรทชิ้นเดียว → ใช้เรทตามจำนวนชิ้น (ไม่มีจำนวน/ไม่มีราคา → เรียกแอดมิน) ──
        if (card.bundle) {
            const b = card.bundle;
            // จับคู่กับสินค้าประเภท Bundles ใน discord_shop.json จากชื่อ/ข้อความ OCR → ได้ราคา/จำนวนชิ้น/รูปที่ถูกต้อง
            try {
                const bundleFrames = loadFrames().filter(f => f.kind === 'Bundles');
                const hit = (b.title && matchRateText(b.title, bundleFrames)) || matchRateText(card.text || '', bundleFrames);
                const bf = hit && bundleFrames.find(f => f.name === hit.name);
                if (bf) {
                    b.shopFrame = bf;
                    if (bf.name) b.title = bf.name;
                    if (bf.price != null) b.priceNo = bf.price;
                    if (bf.priceNitro != null) b.priceNitro = bf.priceNitro;
                    if (bf.bundle >= 2) b.count = bf.bundle;
                }
            } catch (_) { /* ใช้ค่าที่ OCR อ่านได้แทน */ }
            if (!b.count || b.priceNo == null) {
                await toAdmin(`📦 รูปนี้เป็น **บันเดิล** แต่อ่าน${!b.count ? 'จำนวนชิ้น' : 'ราคาเต็ม (ไม่มี Nitro)'}ไม่ชัด${b.priceNitro != null ? ` (ราคามี Nitro ที่อ่านได้: ${b.priceNitro})` : ''} ช่วยตรวจราคาให้หน่อยครับ`);
                continue;
            }
            const frame = {
                name: b.title || 'บันเดิล', kind: `แพ็ครวม · ${b.count} ชิ้น`, collection: b.shopFrame?.collection || '',
                price: b.priceNo, priceNitro: b.priceNitro, bundleCount: b.count,
            };
            // ดึงรูปสินค้า (มุมขวาบน) จาก discord_shop.json ถ้ามี
            const bf = b.shopFrame || loadFrames().find(f => f.kind === 'Bundles' && Number(f.price) === Number(b.priceNo));
            if (bf) Object.assign(frame, { image: bf.image, preview: bf.preview, thumbnail: bf.thumbnail, asset: bf.asset, fallbackImage: bf.fallbackImage, sku: bf.sku });
            items.push({ frame, sell: calcSellPrices(frame, frame.name, b.count), imageUrl: a.url, imageNo: imgIdx + 1 });
            continue;
        }

        // หาชื่อสินค้าไม่เจอใน discord_shop.json → เงียบ (ไม่ตอบ ไม่แท็กแอดมิน)
        if (!name || price == null) {
            console.log('[เรท] หาชื่อสินค้าไม่เจอ → เงียบ');
            continue;
        }

        const frame = lookupFrame(name, price);
        if (!frame) { console.log('[เรท] ไม่พบสินค้าใน discord_shop.json → เงียบ'); continue; }

        items.push({ frame, sell: calcSellPrices(frame, name), imageUrl: a.url, imageNo: imgIdx + 1 });
    }

    if (!items.length) return;
    // วาดรูปตัวสินค้า (ทำพร้อมกัน ไม่สำเร็จก็ข้าม — จะไม่ใช้รูปโปรไฟล์/รูปของลูกค้าแทน)
    await Promise.all(items.map(async it => {
        if (it.frame.sku) it.thumbFile = await makeDecoThumb(it.frame, it.imageNo);
    }));
    await message.reply(buildRateCard(items, images.length, message.guild.id));
}

/** พาเนลจัดการเรท: รายการเรทตามราคา Discord + ปุ่ม เพิ่ม/ลบ/รีเฟรช (ข้อมูลอ่านจาก rates.json ทุกครั้ง) */
function buildRatePanel(kind = 'mail') {
    const gift = kind === 'gift';
    const sfx  = gift ? ':gift' : '';
    const all  = loadRates(kind);
    const fmt  = r => `**${r.discordPrice}** → ${r.shopPrice} บาท`;
    const groups = new Map();   // bundle → รายการเรท
    for (const r of all) { const k = rateBundleOf(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    for (const k of (gift ? [1, 2] : [1, 2, 3, 4, 5])) if (!groups.has(k)) groups.set(k, []);   // เมลพาสโชว์ 5 หมวด · กิฟต์โชว์ 2 หมวด (ชิ้นเดียว / บันเดิล)
    const embed = new EmbedBuilder()
        .setColor(gift ? '#E91E63' : '#9B59B6')
        .setTitle(gift ? '🎁 จัดการเรท · ลิงก์กิฟต์' : '🎵 จัดการเรท · เมลพาส')
        .setDescription(gift
            ? 'รูปแบบ: **ราคา Discord** → ราคาขายลิงก์กิฟต์\nราคาเดียวกันทั้งมี/ไม่มี Nitro · แยกแค่ ชิ้นเดียว / บันเดิล'
            : `รูปแบบ: **ราคา Discord** → ราคาขายเมลพาส\nแยกตามจำนวนชิ้น (ชิ้นเดียว / บันเดิล 2-5 ชิ้น)`);
    for (const k of [...groups.keys()].sort((a, b) => a - b)) {
        const list = groups.get(k).slice().sort((a, b) => Number(a.discordPrice) - Number(b.discordPrice));
        let val = '', shown = 0;
        for (const r of list) {
            const line = fmt(r) + '\n';
            if ((val + line).length > 900) break;
            val += line; shown++;
        }
        if (list.length > shown) val += `และอีก ${list.length - shown} รายการ`;
        embed.addFields({ name: `${k === 1 ? '🖼️' : '📦'} ${bundleLabel(k, kind)} (${list.length})`, value: val || '_ยังไม่มีเรท_' });
    }
    embed.setFooter({ text: `ทั้งหมด ${all.length} เรท · ตั้งเรทบันเดิล: พิมพ์ ${gift ? '"บันเดิล"' : '"บันเดิล 3"'} ขึ้นบรรทัดก่อนรายการ` });
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('rate_add' + sfx).setLabel('เพิ่ม/แก้เรท').setEmoji('➕').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('rate_del' + sfx).setLabel('ลบเรท').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('rate_refresh' + sfx).setLabel('รีเฟรช').setStyle(ButtonStyle.Secondary)
    );
    return { embeds: [embed], components: [row] };
}

/**
 * ตั้งหลายเรททีเดียว: แต่ละรายการ = "ราคาDiscord ราคาร้านเมลพาส [ราคากิฟต์]"
 * คั่นรายการด้วยขึ้นบรรทัดใหม่หรือ ;   คั่นตัวเลขด้วยช่องว่าง / = : หรือ →   ตัวอย่าง: 250 60 64 ; 339 85 90
 * กิฟต์ไม่ใส่ = คงค่าเดิม · พิมพ์ - = ล้างราคากิฟต์
 */
function parseBulkRates(text, kind = 'mail') {
    const gift = kind === 'gift';   // กิฟต์: "บันเดิล" ไม่ต้องใส่จำนวนชิ้น (ใส่ก็ได้ แต่ถือเป็นหมวดบันเดิลหมวดเดียว)
    const entries = new Map();   // "bundle:discordPrice" → entry (ซ้ำในข้อความเดียวกันให้ตัวหลังชนะ)
    const errors = [];
    let group = 1;               // หมวดปัจจุบัน: 1 = ชิ้นเดียว · 2+ = บันเดิลกี่ชิ้น
    // หัวข้อหมวด/คำนำหน้าบรรทัด:  "บันเดิล 3"  "b3"  "bundle3:"  → ตั้งหมวด  |  "ชิ้นเดียว" "single" → กลับเป็นชิ้นเดียว
    const HEAD = gift
        ? /^(?:บันเดิล|บันเดล|bundle|b)\s*(\d{1,2})?\s*(?:ชิ้น)?\s*[:：]?\s*(.*)$/i
        : /^(?:บันเดิล|บันเดล|bundle|b)\s*(\d{1,2})\s*(?:ชิ้น)?\s*[:：]?\s*(.*)$/i;
    const SINGLE = /^(?:ชิ้นเดียว|เดี่ยว|single|s)\s*[:：]?\s*(.*)$/i;
    for (const seg of String(text).split(/[\n;]+/)) {
        let line = seg.trim();
        if (!line) continue;
        let lineGroup = group;
        let m = line.match(HEAD);
        if (m) {
            const n = (gift && !m[1]) ? 2 : parseInt(m[1], 10);
            if (n < 2 || n > 20) { errors.push(line); continue; }
            lineGroup = gift ? 2 : n; line = m[2].trim();
            if (!line) { group = lineGroup; continue; }   // ทั้งบรรทัดเป็นหัวข้อ → มีผลกับบรรทัดต่อไป
        } else if ((m = line.match(SINGLE))) {
            lineGroup = 1; line = m[1].trim();
            if (!line) { group = 1; continue; }
        }
        const t = line.split(/[\s=:→>\/|]+/).filter(Boolean);
        const discordPrice = t.length === 2 ? parsePrice(t[0], false) : null;
        const shopPrice    = t.length === 2 ? parsePrice(t[1]) : null;
        if (discordPrice === null || shopPrice === null) { errors.push(seg.trim()); continue; }
        entries.set(`${lineGroup}:${discordPrice}`, { discordPrice, shopPrice, bundle: lineGroup });
    }
    return { entries: [...entries.values()], errors };
}

/** บันทึกเรทหลายรายการทีเดียว (เขียนไฟล์ครั้งเดียว) คืนจำนวนที่เพิ่ม/แก้ — kind = 'mail' | 'gift' */
function applyBulkRates(entries, kind = 'mail') {
    const rates = loadRates(kind);
    let added = 0, updated = 0;
    for (const e of entries) {
        const bundle = e.bundle >= 2 ? (kind === 'gift' ? 2 : e.bundle) : 1;   // กิฟต์: บันเดิลทุกจำนวนชิ้น = หมวดเดียว
        const idx = rates.findIndex(r => Number(r.discordPrice) === e.discordPrice && rateBundleOf(r) === bundle);
        const entry = { discordPrice: e.discordPrice, shopPrice: e.shopPrice };
        if (bundle >= 2) entry.bundle = bundle;           // ชิ้นเดียว = ไม่ใส่ช่อง bundle
        if (idx >= 0) { rates[idx] = entry; updated++; } else { rates.push(entry); added++; }
    }
    saveRates(rates, kind);
    return { added, updated };
}

/** ส่งออกเรททั้งหมดเป็นข้อความ (เอาไปใส่ในฟอร์มแก้เรท) — เรียงเป็นหมวด ชิ้นเดียว → บันเดิล 2,3,4… */
function exportRatesText(kind = 'mail', maxLen = 3900) {
    const all = loadRates(kind);
    const groups = new Map();
    for (const r of all) { const k = rateBundleOf(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    let out = '';
    for (const k of [...groups.keys()].sort((a, b) => a - b)) {
        const list = groups.get(k).sort((a, b) => Number(a.discordPrice) - Number(b.discordPrice));
        let block = k === 1 ? '' : (kind === 'gift' ? 'บันเดิล\n' : `บันเดิล ${k}\n`);
        if (k === 1 && groups.size > 1) block = 'ชิ้นเดียว\n';
        for (const r of list) block += `${r.discordPrice} ${r.shopPrice}\n`;
        if ((out + block).length > maxLen) break;
        out += block;
    }
    return out.trim();
}

/**
 * ลบหลายเรททีเดียว — รูปแบบเดียวกับตั้งเรท:
 *   250 339 1010        → ลบเรทชิ้นเดียวราคา Discord 250, 339, 1010   (คั่นด้วยช่องว่าง , หรือขึ้นบรรทัดใหม่)
 *   บันเดิล 4           → หัวข้อหมวด ราคาในบรรทัดถัดไปเป็นของบันเดิล 4 ชิ้น
 *   b3 800 900          → ลบบันเดิล 3 ชิ้น ราคา 800, 900
 *   b3 ทั้งหมด / b3 all → ลบทุกเรทของบันเดิล 3 ชิ้น    (ชิ้นเดียว ทั้งหมด = ลบเรทชิ้นเดียวทั้งหมด)
 */
function parseBulkDelete(text, kind = 'mail') {
    const gift = kind === 'gift';
    const targets = [];   // { bundle, price | 'all' }
    const errors = [];
    let group = 1;
    const HEAD = gift
        ? /^(?:บันเดิล|บันเดล|bundle|b)\s*(\d{1,2})?\s*(?:ชิ้น)?\s*[:：]?\s*(.*)$/i
        : /^(?:บันเดิล|บันเดล|bundle|b)\s*(\d{1,2})\s*(?:ชิ้น)?\s*[:：]?\s*(.*)$/i;
    const SINGLE = /^(?:ชิ้นเดียว|เดี่ยว|single|s)\s*[:：]?\s*(.*)$/i;
    for (const seg of String(text).split(/[\n;]+/)) {
        let line = seg.trim();
        if (!line) continue;
        let g = group, m = line.match(HEAD);
        if (m) {
            const n = (gift && !m[1]) ? 2 : parseInt(m[1], 10);
            if (n < 2 || n > 20) { errors.push(line); continue; }
            g = gift ? 2 : n; line = m[2].trim();
            if (!line) { group = g; continue; }
        } else if ((m = line.match(SINGLE))) {
            g = 1; line = m[1].trim();
            if (!line) { group = 1; continue; }
        }
        for (const tok of line.split(/[\s,，]+/).filter(Boolean)) {
            if (/^(?:ทั้งหมด|all)$/i.test(tok)) { targets.push({ bundle: g, price: 'all' }); continue; }
            const price = parsePrice(tok, false);
            if (price === null) errors.push(tok); else targets.push({ bundle: g, price });
        }
    }
    return { targets, errors };
}

/** ลบตาม targets คืนจำนวนที่ลบ + รายการที่ไม่พบ — kind = 'mail' | 'gift' */
function applyBulkDelete(targets, kind = 'mail') {
    let rates = loadRates(kind);
    let removed = 0; const notFound = [];
    for (const t of targets) {
        const before = rates.length;
        const tb = kind === 'gift' ? giftGroupOf(t.bundle) : t.bundle;
        rates = rates.filter(r => !(rateBundleOf(r) === tb && (t.price === 'all' || Number(r.discordPrice) === t.price)));
        const n = before - rates.length;
        if (n === 0) notFound.push(`${tb >= 2 ? (kind === 'gift' ? 'บันเดิล ' : 'b' + tb + ' ') : ''}${t.price}`); else removed += n;
    }
    if (removed) saveRates(rates, kind);
    return { removed, notFound };
}

/** แปลงค่าราคาจากฟอร์ม: ตัวเลขจำนวนเต็ม ไม่ติดลบ (discord ต้องมากกว่า 0) */
function parsePrice(text, allowZero = true) {
    const n = Number(String(text).replace(/,/g, '').trim());
    if (!Number.isInteger(n) || n < 0 || (!allowZero && n === 0)) return null;
    return n;
}

// ==========================================
// [ 9. ปิดบอทอย่างเรียบร้อย + เช็ก IP โฮสต์ ]
// ==========================================
// ปิดบอท (Ctrl+C / โฮสต์สั่งหยุด): รอให้งานเขียนกระเป๋าเครดิตที่ค้างอยู่เสร็จก่อนค่อยออก
// ไฟล์กระเป๋าเขียนแบบ atomic อยู่แล้ว ต่อให้ถูกฆ่ากลางคัน ออเดอร์/การเติมเงินที่ค้างก็จะถูกกู้ตอนเปิดใหม่
let shuttingDown = false;
const shutdown = async (sig) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`ได้รับ ${sig} — กำลังปิดบอท (รอบันทึกกระเป๋าเครดิตให้เสร็จ)...`);
    const force = setTimeout(() => process.exit(1), 8_000);
    if (force.unref) force.unref();
    try { if (webBridge && webBridge.stop) webBridge.stop(); } catch (_) {}
    try { if (dataSync && dataSync.stop) dataSync.stop(); } catch (_) {}
    try { if (boostShop && boostShop.drain) await boostShop.drain(); } catch (_) {}
    try { await client.destroy(); } catch (_) {}
    process.exit(0);
};
process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// แสดง IP/ประเทศของโฮสต์ใน console ตอนเริ่ม (ไว้ดูว่า TrueMoney จะบล็อกไหม — ต้องเป็นไทยถึงจะรับซองได้ปกติ)
fetch('https://ipinfo.io/json', { signal: AbortSignal.timeout(8000) })
    .then((r) => r.json())
    .then((j) => console.log(`[host] IP: ${j.ip} | ประเทศ: ${j.country} | ผู้ให้บริการ: ${j.org}`))
    .catch((e) => console.log('[host] เช็ก IP ไม่ได้:', e.message));

// โทเคนบอท: ใช้ DISCORD_TOKEN (ชื่อเดียวกับบอทบูสต์เดิม) — ยังรองรับชื่อเก่าของบอทตั๋วคือ DISCORDTOKEN / TOKEN
const BOT_TOKEN = (process.env.DISCORD_TOKEN || process.env.DISCORDTOKEN || process.env.TOKEN || '').trim();
if (!BOT_TOKEN || BOT_TOKEN.toUpperCase().startsWith('YOUR_')) {
    console.error('ไม่พบ DISCORD_TOKEN ในไฟล์ .env (คัดลอก .env.example เป็น .env แล้วใส่โทเค็นบอท)');
    process.exit(1);
}
client.login(BOT_TOKEN).catch((err) => {
    console.error('login ไม่สำเร็จ:', err.message);
    process.exit(1);
});