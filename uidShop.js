'use strict';
/**
 * uidShop.js — หน้าร้านเติมเกมแบบ "กรอก UID" (ROV / Free Fire)
 *
 * ใช้ระบบเดียวกับ robuxShop.js ทั้งหมด:
 *   - กระเป๋าเครดิตเดียวกัน (wallet.debitRef / refundDebit / settleDebit)
 *   - ปุ่มเติมเงิน / เช็คยอด ใช้ payMenu ของหน้าร้านบูสต์
 *   - ห้อง ticket ให้แอดมิน + หน้าสถานะขึ้นห้องสถานะเดียวกับระบบบูสต์
 *
 * ต่างจากโรบัคแค่:
 *   - ลูกค้ากรอก **UID** (ตัวเลข) แทน Roblox Username
 *   - ไม่มีโปรไฟล์/รูปให้ตรวจ — แต่ยังมีการ์ด "ยืนยัน" ให้กดยืนยันก่อนหักเครดิต
 *   - หลังแอดมินกดส่งของเสร็จ หน้าสถานะเดิมถูกแทนด้วย "ของที่ส่งแล้ว"
 *
 * ENV (ไม่บังคับ):
 *   ROV_SHOP_BANNER_URL / FF_SHOP_BANNER_URL
 *   ROV_TICKET_CATEGORY_ID / FF_TICKET_CATEGORY_ID
 *   ROV_STATUS_CHANNEL_ID / FF_STATUS_CHANNEL_ID (ดีฟอลต์ 1565009038733877369 — ห้องสถานะของเกม แยกจากบูสต์)
 *   ROV_ORDERS_FILE / FF_ORDERS_FILE
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { syncGameOrder } = require('./sheetBridge');

const CONFIRM_WAIT_MS = 5 * 60_000;
const TICKET_DELETE_AFTER_MS = 2 * 60_000;
const UID_RE = /^[0-9]{5,20}$/;
const DEFAULT_STATUS_CHANNEL_ID = '1565009038733877369'; // ห้องสถานะของเกม (แยกจากบูสต์)

// ---------- อีโมจิ + แอดมินที่ให้ติดต่อ ----------
const EMOJI_LOADING = '<a:Loading:1561005733577752586>'; // กำลังดำเนินการ
const EMOJI_DELIVERED = '<a:1486114861787254874:1564570857165037568>'; // ส่งของเสร็จ
const ADMIN_CONTACT_ID = '1554881839422906496'; // ไอดี "ห้อง" สำหรับให้ลูกค้าติดต่อแอดมิน
const adminContact = () => `<#${ADMIN_CONTACT_ID}>`;

// ---------- แพ็ก ROV (ราคาตามรูปเรท) — base = ยอดจริง, bonus = ยอดโบนัส, amount = รวม ----------
const pack = (id, price, base, bonus, name) =>
  base == null
    ? { id, price, base: null, bonus: null, amount: null, name }
    : { id, price, base, bonus, amount: base + bonus };

const ROV_PACKS = [
  pack('rov-10', 10, 10, 1),
  pack('rov-20', 20, 20, 4),
  pack('rov-30', 30, 30, 5),
  pack('rov-50', 50, 50, 10),
  pack('rov-80', 80, 60, 24),
  pack('rov-90', 90, 100, 10),
  pack('rov-150', 150, 150, 25),
  pack('rov-200', 200, 210, 30),
  pack('rov-300', 300, 340, 30),
  pack('rov-500', 500, 575, 45),
  pack('rov-1000', 1000, 1100, 140),
];

// ---------- แพ็ก Free Fire (ราคาตามรูปเรท) — base = เพชรจริง, bonus = เพชรโบนัส ----------
const FF_PACKS = [
  pack('ff-10', 10, 30, 3),
  pack('ff-20', 20, 60, 8),
  pack('ff-30', 30, 90, 11),
  pack('ff-50', 50, 168, 4),
  pack('ff-70', 70, 228, 12),
  pack('ff-90', 90, 300, 10),
  pack('ff-100', 100, 336, 8),
  pack('ff-120', 120, 390, 21),
  pack('ff-140', 140, 468, 14),
  pack('ff-150', 150, 500, 17),
  pack('ff-170', 170, 560, 25),
  pack('ff-200', 200, 675, 15),
  pack('ff-220', 220, 735, 23),
  pack('ff-300', 300, 1038, 14),
  pack('ff-320', 320, 1098, 22),
  pack('ff-350', 350, 1206, 18),
  pack('ff-390', 390, 1338, 24),
  pack('ff-450', 450, 1538, 31),
  pack('ff-500', 500, 1780, 21),
  pack('ff-550', 550, 1948, 25),
  pack('ff-590', 590, 2080, 31),
  pack('ff-650', 650, 2280, 38),
  pack('ff-700', 700, 2455, 36),
  pack('ff-800', 800, 2818, 35),
  pack('ff-1000', 1000, 3670, 28),
  pack('ff-1090', 1090, 3970, 38),
  pack('ff-1150', 1150, 4170, 45),
  pack('ff-1200', 1200, 4345, 43),
  pack('ff-1300', 1300, 4708, 42),
  pack('ff-1500', 1500, 5450, 49),
  pack('ff-2000', 2000, 7340, 56),
  pack('ff-3000', 3000, 11010, 84),
  pack('ff-mem-day', 33, null, null, 'สมาชิก รายวัน'),
  pack('ff-mem-week', 65, null, null, 'สมาชิก รายสัปดาห์'),
  pack('ff-mem-month', 300, null, null, 'สมาชิก รายเดือน'),
];

const GAMES = {
  rov: {
    key: 'rov',
    prefix: 'rov',
    command: 'rovshop',
    emoji: '<:rov_1:1581906550518186075>', // ไอคอนเกม ROV
    currency: '<:rov:1581913260603744347>', // ไอคอนคูปอง ROV
    shopName: 'ROV',
    unit: 'ปอง',
    packWord: 'แพ็ก ROV',
    statusTag: 'STATUS ROV',
    ticketTitle: 'ออเดอร์เติม ROV',
    doneWord: 'ส่งปอง ROV',
    env: {
      banner: 'ROV_SHOP_BANNER_URL',
      category: 'ROV_TICKET_CATEGORY_ID',
      status: 'ROV_STATUS_CHANNEL_ID',
      orders: 'ROV_ORDERS_FILE',
    },
    packs: ROV_PACKS,
    placeholder: 'เลือกแพ็กปอง ROV',
  },
  freefire: {
    key: 'freefire',
    prefix: 'ff',
    command: 'ffshop',
    emoji: '<:emoji_149:1581906650359660574>', // ไอคอนเกม Free Fire
    currency: '<:emoji_158:1581913143448313986>', // ไอคอนเพชร Free Fire
    shopName: 'Free Fire',
    unit: 'เพชร',
    packWord: 'แพ็ก Free Fire',
    statusTag: 'STATUS FREE FIRE',
    ticketTitle: 'ออเดอร์เติม Free Fire',
    doneWord: 'ส่งเพชร Free Fire',
    env: {
      banner: 'FF_SHOP_BANNER_URL',
      category: 'FF_TICKET_CATEGORY_ID',
      status: 'FF_STATUS_CHANNEL_ID',
      orders: 'FF_ORDERS_FILE',
    },
    packs: FF_PACKS,
    placeholder: 'เลือกแพ็กเพชร Free Fire',
  },
};

const fmtNum = (n) => Number(n).toLocaleString('th-TH');

function setupUidShop(ctx, gameKey) {
  const game = GAMES[gameKey];
  if (!game) throw new Error(`ไม่รู้จักเกม: ${gameKey}`);
  const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    PermissionFlagsBits,
    SlashCommandBuilder,
    ChannelType,
  } = require('discord.js');

  const {
    client,
    wallet,
    withWalletLock,
    notifyAdmins,
    isAdmin,
    adminIds,
    adminRoleIds,
    fmtBaht,
    SHOP_FOOTER,
    slipCategoryId,
    walletFile,
    payMenu,
    clearLater,
    dm,
  } = ctx;

  const P = game.prefix;
  const cleanUrl = (v) => {
    const s = String(v || '').trim();
    if (!s) return null;
    try {
      const u = new URL(s);
      return u.protocol === 'https:' || u.protocol === 'http:' ? s : null;
    } catch {
      return null;
    }
  };
  const bannerUrl = cleanUrl(process.env[game.env.banner]);
  const thumbUrl = ctx.shopThumbUrl || null;
  const footerIconUrl = ctx.shopFooterIconUrl || null;
  const rainbowBarUrl = ctx.rainbowBarUrl || null;
  const categoryId = (process.env[game.env.category] || '').trim() || slipCategoryId;
  const statusChannelId = (process.env[game.env.status] || '').trim() || DEFAULT_STATUS_CHANNEL_ID;
  const ordersFile = path.resolve(
    (process.env[game.env.orders] || '').trim() || path.join(path.dirname(walletFile), `${game.key}_orders.json`),
  );

  const allPacks = game.packs;
  const packById = (id) => allPacks.find((p) => p.id === String(id)) || null;
  // แสดงแบบ "จริง+โบนัส = รวม" เช่น 168+4 = 172 เพชร / 60+24 = 84 ปอง
  const packLabel = (p) =>
    p.base == null ? p.name : `${fmtNum(p.base)}+${fmtNum(p.bonus)} = ${fmtNum(p.base + p.bonus)} ${game.unit}`;
  const mono = (v) => `\`${String(v ?? '-').replace(/`/g, "'")}\``;
  const footer = () => ({ text: SHOP_FOOTER, ...(footerIconUrl ? { iconURL: footerIconUrl } : {}) });
  const log = (...a) => console.log(`[${game.key}-shop]`, ...a);
  const errlog = (...a) => console.error(`[${game.key}-shop]`, ...a);

  // ---------- ที่เก็บออเดอร์ ----------
  let orders = {};
  try {
    orders = JSON.parse(fs.readFileSync(ordersFile, 'utf8')) || {};
    if (typeof orders !== 'object' || Array.isArray(orders)) throw new Error('รูปแบบไฟล์ไม่ถูกต้อง');
  } catch (e) {
    orders = {};
    if (e && e.code !== 'ENOENT') {
      errlog(`🚨 อ่านไฟล์ออเดอร์ไม่ได้ (${e.message}) — เก็บไฟล์เดิมไว้เป็น .corrupt`);
      try {
        fs.renameSync(ordersFile, `${ordersFile}.corrupt-${Date.now()}`);
      } catch {
        /* ignore */
      }
    }
  }
  function saveOrders() {
    try {
      const tmp = `${ordersFile}.tmp`;
      fs.mkdirSync(path.dirname(ordersFile), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(orders, null, 2));
      fs.renameSync(tmp, ordersFile);
    } catch (err) {
      errlog('บันทึกไฟล์ออเดอร์ไม่ได้:', err && err.message);
    }
  }
  const busy = new Set();
  const pendingConfirm = new Map(); // token -> { userId, pack, uid, exp }

  // ---------- หน้าร้าน ----------
  const PANEL_TEXT = [
    `# ${game.emoji} เติม ${game.shopName} ${game.emoji}`,
    '',
    '# !  อ่านก่อนสั่งเติมทุกครั้ง ! ',
    '﹒',
    `-# • ตรวจสอบ **UID** ให้ถูกต้อง ระบบเติมตาม UID ที่ลูกค้าส่งมาเท่านั้น (ไม่ใช่ชื่อในเกม) หากกรอกผิด ร้านไม่สามารถยกเลิก คืนเงิน หรือย้ายของได้`,
    '﹒',
    '-# • เติมแล้วไม่รับเปลี่ยน/คืนเงิน เมื่อระบบดำเนินการสำเร็จแล้ว ไม่สามารถแก้ไขได้ทุกกรณี',
    '﹒',
    '-# • ตรวจจำนวนและแพ็กเกจที่เลือกให้ตรงก่อนชำระเงิน',
    '﹒',
    '-# • หากยอดไม่เข้า ทักแอดมินพร้อมแนบหลักฐานการสั่งซื้อได้ทันที',
    '',
    `${game.emoji} เมื่อแน่ใจว่าข้อมูลถูกต้องทั้งหมดแล้ว จึงกดยืนยันการสั่งซื้อได้เลยครับ`,
  ].join('\n');

  // การ์ดแพ็ก (ตอบเป็นข้อความชั่วคราวเฉพาะคนกด) — แสดงได้ทีละ 25 แพ็กตามลิมิต Discord
  const PAGE_SIZE = 25;
  const pageCount = Math.max(1, Math.ceil(allPacks.length / PAGE_SIZE));

  function buildCard(page = 0) {
    const cur = Math.min(Math.max(0, Number(page) || 0), pageCount - 1);
    const slice = allPacks.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
    const embed = new EmbedBuilder().setColor(0x5865f2).setDescription(PANEL_TEXT).setFooter(footer());
    if (bannerUrl) embed.setImage(bannerUrl);
    if (thumbUrl) embed.setThumbnail(thumbUrl);

    const select = new StringSelectMenuBuilder()
      .setCustomId(`${P}:pack:${cur}`)
      .setPlaceholder(pageCount > 1 ? `${game.placeholder} (${cur + 1}/${pageCount})` : game.placeholder)
      .addOptions(
        slice.map((pk) =>
          new StringSelectMenuOptionBuilder()
            .setLabel(packLabel(pk))
            .setDescription(`ราคา ${fmtBaht(pk.price)}`)
            .setEmoji(game.currency) // ไอคอนเพชร/คูปอง หน้าแต่ละแพ็ก
            .setValue(pk.id),
        ),
      );

    const buttons = [
      new ButtonBuilder().setCustomId(`${P}:topup`).setLabel('เติมเงินร้าน').setStyle(ButtonStyle.Success).setEmoji('💳'),
      new ButtonBuilder().setCustomId(`${P}:balance`).setLabel('เช็คยอดเงิน').setStyle(ButtonStyle.Primary).setEmoji('💰'),
      new ButtonBuilder().setCustomId('gs:games').setLabel('เปลี่ยนเกม').setStyle(ButtonStyle.Secondary).setEmoji('🎮'),
    ];
    if (pageCount > 1) {
      const next = (cur + 1) % pageCount;
      buttons.push(
        new ButtonBuilder()
          .setCustomId(`${P}:page:${next}`)
          .setLabel(cur + 1 < pageCount ? 'ดูแพ็กเพิ่ม' : 'กลับหน้าแรก')
          .setStyle(ButtonStyle.Secondary)
          .setEmoji(cur + 1 < pageCount ? '➡️' : '⬅️'),
      );
    }
    return {
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(select), new ActionRowBuilder().addComponents(buttons)],
    };
  }

  // เรียกจาก gameShop.js เมื่อลูกค้าเลือกเกมนี้จากการ์ดเลือกเกม
  async function openCard(interaction, page = 0) {
    await interaction.reply({ ...buildCard(page), ephemeral: true });
  }

  async function postShop(channel) {
    return channel.send(buildCard(0));
  }

  // ---------- หน้าสถานะ ----------
  function buildStatusEmbed(o, state) {
    const colors = { processing: 0xfee75c, completed: 0x57f287, refunded: 0xed4245 };
    const stateText = {
      processing: `${EMOJI_LOADING} กำลังส่ง${game.unit === 'เพชร' ? 'เพชร' : 'ปอง'}`,
      completed: `${EMOJI_DELIVERED} ส่งของเรียบร้อยแล้ว — เช็คสินค้าได้ที่หน้าเกม หากมีปัญหา ติดต่อแอดมิน ${adminContact()}`,
      refunded: '❌ ไม่สำเร็จ (คืนเครดิตแล้ว)',
    }[state];
    const lines = [
      `### ── ○ • ${mono(`  ${game.statusTag}  `)}`,
      '',
      `• **ผู้ใช้ :** ${mono(o.discordName)}`,
      `• **แพ็ก :** ${game.currency} ${mono(`${o.packLabel} | ${fmtBaht(o.price)}`)}`,
      `• **UID :** ${mono(o.uid)}`,
      '',
    ];
    if (state === 'completed') {
      lines.push(`• **ของที่ส่งแล้ว :** ${game.currency} ${mono(o.packLabel)} → ${mono(`UID ${o.uid}`)}`);
      lines.push(`• **ผู้ส่ง :** <@${o.deliveredBy || '0'}>`);
    }
    lines.push(`• **สถานะ :** ${stateText}`);
    const embed = new EmbedBuilder()
      .setColor(colors[state] || 0x5865f2)
      .setDescription(lines.join('\n'))
      .setFooter(footer());
    const thumb = o.avatar || thumbUrl;
    if (thumb) embed.setThumbnail(thumb);
    if (rainbowBarUrl) embed.setImage(rainbowBarUrl);
    return embed;
  }
  async function postStatus(o) {
    try {
      const ch = await client.channels.fetch(statusChannelId);
      if (ch && ch.isTextBased()) return await ch.send({ embeds: [buildStatusEmbed(o, 'processing')], allowedMentions: { parse: [] } });
    } catch (err) {
      errlog('ส่งหน้าสถานะไม่ได้:', err && err.message);
    }
    return null;
  }
  async function updateStatus(o, state) {
    if (!o.statusChannelId || !o.statusMessageId) return;
    try {
      const ch = await client.channels.fetch(o.statusChannelId);
      const msg = await ch.messages.fetch(o.statusMessageId);
      await msg.edit({ content: '', embeds: [buildStatusEmbed(o, state)], allowedMentions: { parse: [] } });
    } catch (err) {
      errlog('อัปเดตหน้าสถานะไม่ได้:', err && err.message);
    }
  }

  // ---------- ห้อง ticket ให้แอดมิน ----------
  function ticketPayload(o) {
    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setDescription(
        [
          `# ${game.emoji} ${game.ticketTitle}`,
          `**ลูกค้า:** <@${o.userId}> (${o.discordName})`,
          `**UID:** ${mono(o.uid)}`,
          `**แพ็ก:** ${game.currency} **${o.packLabel}**`,
          `**ยอดที่หักเครดิตแล้ว:** ${fmtBaht(o.price)}`,
          `**รหัสออเดอร์:** ${mono(o.id)}`,
          '',
          `${EMOJI_LOADING} ${game.doneWord}ให้ลูกค้าตาม UID ด้านบน เสร็จแล้วกดปุ่ม **ส่งของเรียบร้อย**`,
          '-# ถ้าส่งไม่ได้ (UID ผิด/ของหมด ฯลฯ) กด "ยกเลิก + คืนเครดิต" — ห้องนี้ไม่มีลูกค้า',
        ].join('\n'),
      )
      .setFooter(footer());
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${P}:done:${o.id}`).setLabel('ส่งของเรียบร้อย').setStyle(ButtonStyle.Success).setEmoji(EMOJI_DELIVERED),
      new ButtonBuilder().setCustomId(`${P}:cancel:${o.id}`).setLabel('ยกเลิก + คืนเครดิต').setStyle(ButtonStyle.Danger).setEmoji('↩️'),
    );
    return { embed, row };
  }

  async function openOrderTicket(o) {
    const category = await client.channels.fetch(categoryId).catch(() => null);
    let guild = category && category.guild;
    if (!guild) {
      const fallback = await client.channels.fetch(statusChannelId).catch(() => null);
      guild = fallback && fallback.guild;
    }
    if (!guild) throw new Error('ไม่พบเซิร์ฟเวอร์สำหรับสร้างห้องออเดอร์');

    const view = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages];
    await guild.roles.fetch().catch(() => {});
    const roleIds = [...adminRoleIds].filter((id) => guild.roles.cache.has(id));
    const adminUserOverwrites = [];
    for (const id of adminIds) {
      const m = await guild.members.fetch(id).catch(() => null);
      if (m) adminUserOverwrites.push({ id, allow: view });
    }
    const baseOverwrites = [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: client.user.id, allow: [...view, PermissionFlagsBits.EmbedLinks] },
    ];
    const adminOverwrites = [...roleIds.map((id) => ({ id, allow: view })), ...adminUserOverwrites];
    const attempts = [
      { parent: categoryId, permissionOverwrites: [...baseOverwrites, ...adminOverwrites] },
      { parent: undefined, permissionOverwrites: [...baseOverwrites, ...adminOverwrites] },
    ];
    let channel = null;
    let lastErr = null;
    for (const at of attempts) {
      try {
        channel = await guild.channels.create({
          name: `${P}-${String(o.uid).slice(-8)}`,
          type: ChannelType.GuildText,
          parent: at.parent,
          topic: `${P}-order:${o.id}`,
          permissionOverwrites: at.permissionOverwrites,
          reason: `ออเดอร์ ${game.ticketTitle} ${o.id}`,
        });
        break;
      } catch (err) {
        lastErr = err;
        errlog(`สร้างห้องออเดอร์ไม่สำเร็จ (code ${err && err.code}): ${err && err.message}`);
      }
    }
    if (!channel) throw lastErr || new Error('สร้างห้องไม่สำเร็จ');

    const { embed, row } = ticketPayload(o);
    await channel.send({
      content: roleIds.length ? roleIds.map((id) => `<@&${id}>`).join(' ') : '',
      embeds: [embed],
      components: [row],
      allowedMentions: { roles: roleIds },
    });
    return channel;
  }

  function scheduleDeleteChannel(channelId, ms = TICKET_DELETE_AFTER_MS) {
    const t = setTimeout(async () => {
      const ch = await client.channels.fetch(channelId).catch(() => null);
      if (ch) await ch.delete('ปิดออเดอร์').catch((e) => errlog('ลบห้องออเดอร์ไม่สำเร็จ:', e && e.message));
    }, ms);
    if (t.unref) t.unref();
  }

  // ---------- ซิงค์ชีตก่อนปิดห้อง (เชื่อมระบบของ index.js ผ่าน sheetBridge.js) ----------
  // ส่งข้อมูลออเดอร์เข้าชีตก่อน ⇒ ซิงค์สำเร็จแล้วค่อยลบห้อง
  // ซิงค์ไม่สำเร็จ ⇒ ห้องเปิดค้างไว้ ไม่ลบอัตโนมัติ
  async function closeAfterSheetSync(o, state) {
    const res = await syncGameOrder({
      action: state === 'completed' ? 'upsert' : 'delete',
      orderId: o.id,
      productName: `เติมเกม ${game.shopName} - ${o.packLabel}`,
      price: state === 'completed' ? o.price : '',
      uid: o.uid,
    });
    if (res && res.ok) {
      scheduleDeleteChannel(o.channelId);
      return;
    }
    const why = (res && res.msg) || 'ไม่ทราบสาเหตุ';
    errlog(`ซิงค์ชีตออเดอร์ ${o.id} ไม่สำเร็จ → ห้องเปิดค้างไว้:`, why);
    const ch = await client.channels.fetch(o.channelId).catch(() => null);
    if (ch && ch.isTextBased()) {
      await ch
        .send({
          content: `⚠️ **ยังไม่ปิดห้องนี้** — ซิงค์ชีตไม่สำเร็จ: ${why}\n-# ระบบจะไม่ลบห้องอัตโนมัติ ปิดห้องเองได้หลังซิงค์เข้าชีตเรียบร้อย`,
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
    }
    notifyAdmins(0xe67e22, `⚠️ ซิงค์ชีตออเดอร์ ${game.packWord} ไม่สำเร็จ (ห้อง ticket ยังเปิดอยู่)`, [
      `**ลูกค้า:** <@${o.userId}>`,
      `**แพ็ก:** ${o.packLabel} (${fmtBaht(o.price)})`,
      `**สาเหตุ:** ${why}`,
      'แก้ `SHEET_WEBHOOK_URL` หรือตัวชีตแล้วสั่ง `/syncsheet` — หรือปิดห้องนั้นเองได้',
    ]).catch(() => {});
  }

  // ---------- สร้างออเดอร์หลังลูกค้ายืนยัน UID ----------
  async function createOrder({ userId, discordName, pack, uid }) {
    const o = {
      id: `${P}-${crypto.randomBytes(5).toString('hex')}`,
      game: game.key,
      userId,
      discordName,
      uid,
      packId: pack.id,
      packLabel: packLabel(pack),
      price: pack.price,
      status: 'charging',
      channelId: null,
      statusChannelId: null,
      statusMessageId: null,
      createdAt: new Date().toISOString(),
    };
    orders[o.id] = o;
    saveOrders();

    let debit;
    try {
      debit = await withWalletLock(() =>
        wallet.debitRef(userId, pack.price, o.id, { kind: game.key, uid, pack: pack.id }),
      );
    } catch (err) {
      delete orders[o.id];
      saveOrders();
      throw err;
    }
    if (!debit.ok) {
      delete orders[o.id];
      saveOrders();
      return { ok: false, balance: debit.balance };
    }
    o.status = 'open';
    saveOrders();

    try {
      const ch = await openOrderTicket(o);
      o.channelId = ch.id;
      saveOrders();
    } catch (err) {
      errlog('สร้างห้องออเดอร์ไม่ได้ → คืนเครดิตอัตโนมัติ:', err && err.message);
      const rf = await withWalletLock(() => wallet.refundDebit(o.id, { reason: 'ticket_failed' })).catch(() => null);
      delete orders[o.id];
      saveOrders();
      notifyAdmins(0xed4245, `🚨 สร้างห้องออเดอร์ ${game.packWord} ไม่ได้ (คืนเครดิตลูกค้าอัตโนมัติแล้ว)`, [
        `**ลูกค้า:** <@${userId}>`,
        `**แพ็ก:** ${o.packLabel} (${fmtBaht(o.price)})`,
        `**สาเหตุ:** ${(err && err.message) || 'ไม่ทราบ'}${err && err.code ? ` (code ${err.code})` : ''}`,
        'เช็กว่าบอทมีสิทธิ์ **Manage Channels** + **View Channel/Send Messages** ในหมวดหมู่ออเดอร์',
      ]).catch(() => {});
      return { ok: false, ticketFailed: true, balance: rf ? rf.balance : null };
    }

    const statusMsg = await postStatus(o);
    if (statusMsg) {
      o.statusChannelId = statusMsg.channelId;
      o.statusMessageId = statusMsg.id;
      saveOrders();
    }
    return { ok: true, order: o, balance: debit.balance, statusUrl: statusMsg ? statusMsg.url : null };
  }

  // ---------- แอดมินกดปุ่มในห้อง ticket ----------
  async function finishOrder(interaction, orderId, action) {
    if (!isAdmin(interaction.member, interaction.user.id)) {
      await interaction.reply({ content: '⛔ ปุ่มนี้ใช้ได้เฉพาะแอดมิน', ephemeral: true });
      return;
    }
    const o = orders[orderId];
    if (!o || o.status !== 'open') {
      await interaction.reply({ content: '⚠️ ออเดอร์นี้ถูกปิดไปแล้ว (หรือไม่พบออเดอร์)', ephemeral: true });
      return;
    }
    if (busy.has(orderId)) {
      await interaction.reply({ content: '⏳ กำลังดำเนินการออเดอร์นี้อยู่', ephemeral: true });
      return;
    }
    busy.add(orderId);
    try {
      await interaction.deferUpdate();
      const by = interaction.user.id;
      let embedLine;
      let customerMsg;
      let state;
      if (action === 'done') {
        const ok = await withWalletLock(() => wallet.settleDebit(orderId, { by }));
        if (!ok) errlog(`ไม่พบรายการหักของ ${orderId} ตอนปิดงาน (อาจถูกปิด/คืนไปแล้ว)`);
        state = 'completed';
        o.deliveredBy = by;
        embedLine = `# ${EMOJI_DELIVERED} ส่งของเรียบร้อยแล้ว\nเช็คสินค้าได้ที่หน้าเกม หากมีปัญหา ติดต่อแอดมิน ${adminContact()}\n-# โดย <@${by}> — ห้องนี้จะปิดหลังระบบซิงค์ชีตเสร็จ`;
        customerMsg = {
          embeds: [
            new EmbedBuilder()
              .setColor(0x57f287)
              .setDescription(
                [
                  `# ${EMOJI_DELIVERED} เติม ${game.shopName} เรียบร้อยแล้ว`,
                  `เช็คสินค้าได้ที่หน้าเกม หากมีปัญหา ติดต่อแอดมิน ${adminContact()}`,
                  '-# พร้อมรหัสออเดอร์ ' + mono(o.id),
                  `**${o.packLabel}** เข้า UID ${mono(o.uid)}`,
                  '',
                  'ถ้ายอดไม่เข้า ทักแอดมินพร้อมรหัสออเดอร์ ' + mono(o.id),
                ].join('\n'),
              )
              .setFooter(footer()),
          ],
        };
      } else {
        const rf = await withWalletLock(() => wallet.refundDebit(orderId, { reason: `cancelled_by:${by}` }));
        state = 'refunded';
        embedLine = `# ↩️ ยกเลิกออเดอร์ + คืนเครดิตแล้ว${rf.refunded ? ` (${fmtBaht(rf.amount)})` : ''}\nโดย <@${by}> — ห้องนี้จะปิดหลังระบบซิงค์ชีตเสร็จ`;
        customerMsg = {
          embeds: [
            new EmbedBuilder()
              .setColor(0xed4245)
              .setDescription(
                [
                  `# ↩️ ออเดอร์ถูกยกเลิก`,
                  `แพ็ก **${o.packLabel}** (UID ${mono(o.uid)}) ส่งไม่สำเร็จ ระบบคืนเครดิต **${fmtBaht(o.price)}** ให้แล้ว${rf.balance != null ? ` (คงเหลือ **${fmtBaht(rf.balance)}**)` : ''}`,
                  '',
                  'สอบถามเพิ่มเติมทักแอดมินพร้อมรหัสออเดอร์ ' + mono(o.id),
                ].join('\n'),
              )
              .setFooter(footer()),
          ],
        };
      }
      o.status = state;
      const snapshot = { ...o };
      delete orders[orderId];
      saveOrders();

      await interaction
        .editReply({
          embeds: [new EmbedBuilder().setColor(state === 'completed' ? 0x57f287 : 0xed4245).setDescription(embedLine).setFooter(footer())],
          components: [],
        })
        .catch(() => {});
      await updateStatus(snapshot, state);
      await dm(snapshot.userId, customerMsg);
      notifyAdmins(state === 'completed' ? 0x57f287 : 0xe67e22, state === 'completed' ? `✅ ส่งของ ${game.packWord} เรียบร้อย` : `↩️ ยกเลิกออเดอร์ ${game.packWord} + คืนเครดิต`, [
        `**ลูกค้า:** <@${snapshot.userId}>`,
        `**UID:** ${mono(snapshot.uid)}`,
        `**แพ็ก:** ${snapshot.packLabel} (${fmtBaht(snapshot.price)})`,
        `**ผู้ดำเนินการ:** <@${by}>`,
        `**รหัสออเดอร์:** ${mono(snapshot.id)}`,
      ]).catch(() => {});
      if (snapshot.channelId) await closeAfterSheetSync(snapshot, state);
    } finally {
      busy.delete(orderId);
    }
  }

  // ---------- คำสั่ง / ----------
  // ไม่มีคำสั่งของตัวเองแล้ว — ใช้ /gameshop จาก gameShop.js เป็นทางเดียว
  const commandsData = [];

  // ---------- ตัวรับ interaction ----------
  client.on('interactionCreate', async (interaction) => {
    try {
      const cid = interaction.customId;
      if (typeof cid !== 'string' || !cid.startsWith(`${P}:`)) return;

      // เปลี่ยนหน้าแพ็ก (Free Fire มีแพ็กเกิน 25)
      if (interaction.isButton() && cid.startsWith(`${P}:page:`)) {
        await interaction.update(buildCard(Number(cid.slice(`${P}:page:`.length))));
        return;
      }

      // เติมเงิน / เช็คยอด — ใช้ระบบเดียวกับหน้าร้านบูสต์
      if (interaction.isButton() && cid === `${P}:topup`) {
        await interaction.reply({ ...payMenu(), ephemeral: true });
        clearLater(interaction);
        return;
      }
      if (interaction.isButton() && cid === `${P}:balance`) {
        const bal = await withWalletLock(() => wallet.balance(interaction.user.id));
        const embed = new EmbedBuilder()
          .setColor(0x57f287)
          .setDescription([`# 💰  เครดิตคงเหลือของคุณ`, `## ${fmtBaht(bal)}`].join('\n'));
        await interaction.reply({ embeds: [embed], ephemeral: true });
        clearLater(interaction);
        return;
      }

      // เลือกแพ็ก -> ฟอร์มกรอก UID
      if (interaction.isStringSelectMenu() && cid.startsWith(`${P}:pack:`)) {
        const pack = packById(interaction.values[0]);
        if (!pack) return;
        const modal = new ModalBuilder()
          .setCustomId(`${P}:uidmodal:${pack.id}`)
          .setTitle(`เติม ${packLabel(pack)}`)
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('uid')
                .setLabel('UID ในเกม (ตัวเลขเท่านั้น)')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('เช่น 123456789')
                .setRequired(true)
                .setMinLength(5)
                .setMaxLength(20),
            ),
          );
        await interaction.showModal(modal);
        interaction.message.edit(buildCard(Number(cid.split(':')[2]) || 0)).catch(() => {});
        return;
      }

      // กรอก UID แล้ว -> การ์ดยืนยัน
      if (interaction.isModalSubmit() && cid.startsWith(`${P}:uidmodal:`)) {
        await interaction.deferReply({ ephemeral: true });
        const pack = packById(cid.slice(`${P}:uidmodal:`.length));
        if (!pack) {
          await interaction.editReply('⚠️ ไม่พบแพ็กนี้ ลองเลือกใหม่อีกครั้ง');
          return;
        }
        const uid = interaction.fields.getTextInputValue('uid').replace(/\s/g, '');
        if (!UID_RE.test(uid)) {
          await interaction.editReply('⚠️ UID ไม่ถูกต้อง (ต้องเป็นตัวเลข 5-20 หลัก) กรุณากรอก UID ในเกม ไม่ใช่ชื่อ');
          return;
        }
        const bal = await withWalletLock(() => wallet.balance(interaction.user.id));
        if (bal < pack.price) {
          await interaction.editReply(
            `⛔ เครดิตไม่พอ แพ็ก **${packLabel(pack)}** ราคา **${fmtBaht(pack.price)}** แต่คุณมี **${fmtBaht(bal)}** — กดปุ่ม "เติมเงิน" ที่หน้าร้านก่อนนะ`,
          );
          return;
        }
        const token = crypto.randomBytes(6).toString('hex');
        pendingConfirm.set(token, { userId: interaction.user.id, pack, uid, exp: Date.now() + CONFIRM_WAIT_MS });
        const t = setTimeout(() => pendingConfirm.delete(token), CONFIRM_WAIT_MS + 1000);
        if (t.unref) t.unref();

        const embed = new EmbedBuilder()
          .setColor(0x5865f2)
          .setDescription(
            [
              `# ${game.emoji} ตรวจสอบก่อนยืนยัน`,
              'ตรวจ UID และแพ็กให้ถูกต้องก่อนกดยืนยัน',
              '',
              `**UID:** ${mono(uid)}`,
              `**แพ็ก:** ${game.currency} **${packLabel(pack)}** — ${fmtBaht(pack.price)}`,
              `**เครดิตคงเหลือหลังสั่ง:** ${fmtBaht(bal - pack.price)}`,
              '',
              '-# กดยืนยันแล้วระบบจะหักเครดิตทันที',
            ].join('\n'),
          )
          .setFooter(footer());
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`${P}:yes:${token}`).setLabel('ยืนยันการสั่งซื้อ').setStyle(ButtonStyle.Success).setEmoji('✅'),
          new ButtonBuilder().setCustomId(`${P}:no:${token}`).setLabel('ไม่ใช่').setStyle(ButtonStyle.Danger).setEmoji('✖️'),
        );
        await interaction.editReply({ content: '', embeds: [embed], components: [row] });
        return;
      }

      // ลูกค้ากด "ไม่ใช่"
      if (interaction.isButton() && cid.startsWith(`${P}:no:`)) {
        const token = cid.slice(`${P}:no:`.length);
        const p = pendingConfirm.get(token);
        if (p && p.userId !== interaction.user.id) return void (await interaction.deferUpdate());
        pendingConfirm.delete(token);
        await interaction.update({ content: 'ยกเลิกแล้ว (ยังไม่มีการหักเครดิต) — เลือกแพ็กใหม่แล้วกรอก UID ได้เลย', embeds: [], components: [] });
        clearLater(interaction);
        return;
      }

      // ลูกค้ากด "ยืนยัน" -> หักเครดิต + สร้างห้องให้แอดมิน
      if (interaction.isButton() && cid.startsWith(`${P}:yes:`)) {
        const token = cid.slice(`${P}:yes:`.length);
        const p = pendingConfirm.get(token);
        if (!p || p.userId !== interaction.user.id || p.exp < Date.now()) {
          await interaction.update({ content: '⌛ หมดเวลายืนยัน (หรือกดไปแล้ว) กรุณาเลือกแพ็กใหม่อีกครั้ง', embeds: [], components: [] });
          clearLater(interaction);
          return;
        }
        pendingConfirm.delete(token);
        await interaction.update({
          content: '',
          embeds: [new EmbedBuilder().setColor(0xfee75c).setDescription(`# ${EMOJI_LOADING} กำลังสร้างออเดอร์...`)],
          components: [],
        });
        let res;
        try {
          res = await createOrder({ userId: interaction.user.id, discordName: interaction.user.username, pack: p.pack, uid: p.uid });
        } catch (err) {
          errlog('สร้างออเดอร์พลาด:', err);
          await interaction.editReply({ content: '⚠️ เกิดข้อผิดพลาดตอนสร้างออเดอร์ ถ้าเครดิตถูกหักให้ติดต่อแอดมิน', embeds: [], components: [] }).catch(() => {});
          return;
        }
        if (!res.ok) {
          const msg = res.ticketFailed
            ? '⚠️ ระบบสร้างห้องออเดอร์ไม่สำเร็จ ระบบคืนเครดิตให้แล้ว ลองใหม่อีกครั้งหรือติดต่อแอดมิน'
            : `⛔ เครดิตไม่พอ (ยอดเปลี่ยนไประหว่างตรวจสอบ) คุณมี **${fmtBaht(res.balance ?? 0)}**`;
          await interaction.editReply({ content: msg, embeds: [], components: [] }).catch(() => {});
          return;
        }
        const ack = new EmbedBuilder()
          .setColor(0xfee75c)
          .setDescription(
            [
              `# ${EMOJI_LOADING} รับออเดอร์แล้ว กำลังส่งของ`,
              res.statusUrl ? `ดูหน้าสถานะได้ที่ ${res.statusUrl}` : '',
              '',
              `**แพ็ก:** ${game.currency} ${res.order.packLabel} → ${mono(`UID ${res.order.uid}`)}`,
              `**ยอดที่หัก:** ${fmtBaht(res.order.price)}`,
              `**เครดิตคงเหลือ:** ${fmtBaht(res.balance)}`,
              '*โปรดรอแอดมินดำเนินการ อย่ากดสั่งซ้ำ*',
            ]
              .filter((x) => x !== '')
              .join('\n'),
          )
          .setFooter(footer());
        await interaction.editReply({ content: '', embeds: [ack], components: [] }).catch(() => {});
        return;
      }

      // แอดมินกดปุ่มในห้อง ticket
      if (interaction.isButton() && (cid.startsWith(`${P}:done:`) || cid.startsWith(`${P}:cancel:`))) {
        const action = cid.startsWith(`${P}:done:`) ? 'done' : 'cancel';
        await finishOrder(interaction, cid.slice(cid.indexOf(':', P.length + 2) + 1), action);
        return;
      }
    } catch (err) {
      errlog('interaction error:', err);
      try {
        const msg = { content: '⚠️ เกิดข้อผิดพลาด ลองใหม่อีกครั้ง', ephemeral: true };
        if (interaction.deferred || interaction.replied) await interaction.followUp(msg);
        else await interaction.reply(msg);
      } catch {
        /* ignore */
      }
    }
  });

  // ---------- กู้ออเดอร์ค้างตอนบอทเริ่มใหม่ ----------
  async function recoverOnStartup() {
    for (const o of Object.values(orders)) {
      try {
        if (o.status === 'charging') {
          const d = await withWalletLock(() => wallet.getDebit(o.id));
          if (!d) {
            delete orders[o.id];
            saveOrders();
            continue;
          }
          o.status = 'open';
          saveOrders();
        }
        if (o.status !== 'open') {
          delete orders[o.id];
          saveOrders();
          continue;
        }
        const ch = o.channelId ? await client.channels.fetch(o.channelId).catch(() => null) : null;
        if (ch) continue;
        try {
          const nc = await openOrderTicket(o);
          o.channelId = nc.id;
          saveOrders();
          if (!o.statusMessageId) {
            const sm = await postStatus(o);
            if (sm) {
              o.statusChannelId = sm.channelId;
              o.statusMessageId = sm.id;
              saveOrders();
            }
          }
          notifyAdmins(0xe67e22, `♻️ กู้ออเดอร์ ${game.packWord} หลังบอทเริ่มใหม่ (สร้างห้องใหม่)`, [
            `**ลูกค้า:** <@${o.userId}>`,
            `**แพ็ก:** ${o.packLabel}`,
            `**รหัสออเดอร์:** ${mono(o.id)}`,
          ]).catch(() => {});
        } catch (err) {
          errlog(`กู้ออเดอร์ ${o.id} สร้างห้องไม่ได้ → คืนเครดิต:`, err && err.message);
          const rf = await withWalletLock(() => wallet.refundDebit(o.id, { reason: 'recover_ticket_failed' })).catch(() => null);
          delete orders[o.id];
          saveOrders();
          await updateStatus(o, 'refunded');
          if (rf && rf.refunded) {
            await dm(o.userId, {
              content: `ℹ️ ออเดอร์ของคุณสะดุดหลังระบบรีสตาร์ท ระบบคืนเครดิต **${fmtBaht(rf.amount)}** ให้แล้ว (คงเหลือ **${fmtBaht(rf.balance)}**) สั่งใหม่ได้เลย`,
            });
          }
        }
      } catch (err) {
        errlog(`กู้ออเดอร์ ${o && o.id} ไม่สำเร็จ:`, err && err.message);
      }
    }
    // ล้างห้องออเดอร์ที่ปิดงานไปแล้วแต่ยังไม่ถูกลบ
    try {
      const category = await client.channels.fetch(categoryId).catch(() => null);
      if (!category || !category.guild) return;
      const all = await category.guild.channels.fetch();
      const live = new Set(Object.values(orders).map((x) => x.channelId).filter(Boolean));
      for (const c of all.values()) {
        if (c && String(c.topic || '').startsWith(`${P}-order:`) && !live.has(c.id)) {
          await c.delete('ล้างห้องออเดอร์ที่ปิดแล้ว').catch(() => {});
        }
      }
    } catch (err) {
      errlog('ล้างห้องออเดอร์ค้างไม่สำเร็จ:', err && err.message);
    }
  }
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    recoverOnStartup().catch((e) => errlog('กู้ออเดอร์ค้างพลาด:', e));
  };
  if (typeof client.isReady === 'function' && client.isReady()) start();
  else {
    client.once('ready', start);
    client.once('clientReady', start);
  }

  log(`พร้อมใช้งาน (${allPacks.length} แพ็ก, ไฟล์ออเดอร์: ${ordersFile})`);
  return { commandsData, postShop, openCard };
}

module.exports = { setupUidShop, ROV_PACKS, FF_PACKS, GAMES };
