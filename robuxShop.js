'use strict';
/**
 * robuxShop.js — หน้าร้านเติมโรบัคออโต้ (ใช้กระเป๋าเครดิต/ระบบเติมเงินชุดเดียวกับหน้าร้านบูสต์)
 *
 * ขั้นตอน:
 *  1) ลูกค้าเลือกแพ็กโรบัคจากเมนูบนหน้าร้าน -> กรอก Roblox Username ในฟอร์ม
 *  2) บอทหาบัญชี Roblox + รูปโปรไฟล์ แล้วส่งให้ลูกค้ายืนยัน "ใช่คนนี้ไหม" (ใช่/ไม่ใช่)
 *  3) ลูกค้ากดใช่ -> หักเครดิตทันที -> สร้างห้อง ticket ให้แอดมิน (ไม่ดึงลูกค้าเข้าห้อง)
 *     พร้อมโพสต์หน้าสถานะ "กำลังส่งโรบัค" ขึ้นห้องสถานะเหมือนระบบบูสต์
 *  4) แอดมินเติมโรบัคให้ลูกค้าเอง แล้วกดปุ่ม "เติมเรียบร้อย" ในห้อง ticket
 *     -> หน้าสถานะเปลี่ยนเป็นสำเร็จ + DM แจ้งลูกค้า + ลบห้อง ticket
 *     (หรือกด "ยกเลิก + คืนเครดิต" ถ้าส่งไม่ได้ เช่น ลิมิตเต็ม/ชื่อผิด)
 *
 * ความปลอดภัยของเงิน:
 *  - การหักเครดิตจดไว้ใน wallet.debits (แยกจาก orders ของระบบบูสต์) -> คืนซ้ำไม่ได้ หักซ้ำไม่ได้
 *  - ออเดอร์ที่ค้างอยู่เก็บในไฟล์ robux_orders.json ปุ่มในห้อง ticket ยังใช้ได้หลังบอทรีสตาร์ท
 *  - ถ้าหักเครดิตแล้วสร้างห้องไม่ได้ ระบบคืนเครดิตให้อัตโนมัติ
 *
 * ENV (ไม่บังคับทั้งหมด):
 *   ROBUX_SHOP_BANNER_URL     — รูปแบนเนอร์ตารางราคา (ใต้ข้อความหน้าร้าน)
 *   ROBUX_TICKET_CATEGORY_ID  — หมวดหมู่ที่ใช้สร้างห้องออเดอร์ (ดีฟอลต์ใช้หมวดเดียวกับห้องสลิป)
 *   ROBUX_STATUS_CHANNEL_ID   — ห้องแสดงสถานะ (ดีฟอลต์ 1565009038733877369 — ห้องสถานะของเกม แยกจากบูสต์)
 *   ROBUX_ORDERS_FILE         — ไฟล์เก็บออเดอร์ที่ค้าง (ดีฟอลต์ robux_orders.json ข้างไฟล์กระเป๋า)
 *
 * โพสต์หน้าร้านด้วย /robuxshop (เฉพาะแอดมิน)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { syncGameOrder } = require('./sheetBridge');

// แพ็กโรบัค (เรท 2.5 โรบัค = 1 บาท) — แก้ราคา/เพิ่มแพ็กได้ที่นี่
const ROBUX_PACKS = [
  { robux: 25, price: 10 },
  { robux: 50, price: 20 },
  { robux: 75, price: 30 },
  { robux: 125, price: 50 },
  { robux: 150, price: 60 },
  { robux: 250, price: 100 },
  { robux: 400, price: 160 },
  { robux: 500, price: 200 },
  { robux: 750, price: 300 },
  { robux: 875, price: 350 },
  { robux: 1000, price: 400 },
  { robux: 1250, price: 500 },
];

const E = {
  GAME: '<:rbx:1581916694522363986>', // ไอคอนเกม Roblox
  ROBUX: '<:bobox:1557407082850951300>', // ไอคอนโรบัค
  MONEY: '<a:1394253628729987074:1565030898917707967>',
  WARN: '<a:Warnflash:1561005772597493930>',
  ARROW: '<a:1427603143377551381:1561657371288150086>',
  LOADING: '<a:Loading:1561005733577752586>',
};

const GAME_STATUS_CHANNEL_ID = '1565009038733877369'; // ห้องสถานะของเกม (แยกจากบูสต์)
const CONFIRM_WAIT_MS = 5 * 60_000; // เวลารอลูกค้ากดยืนยันบัญชี Roblox
const TICKET_DELETE_AFTER_MS = 2 * 60_000; // ปิดงานแล้วลบห้อง ticket หลังเวลานี้
const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Roblox public API ----------
async function lookupRobloxUser(username) {
  const res = await fetch('https://users.roblox.com/v1/usernames/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ usernames: [username], excludeBannedUsers: true }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const err = new Error(`Roblox API ตอบกลับ HTTP ${res.status}`);
    err.robloxApi = true;
    throw err;
  }
  const json = await res.json();
  const u = json && Array.isArray(json.data) ? json.data[0] : null;
  if (!u || !u.id) return null;
  return { id: String(u.id), name: String(u.name || username), displayName: String(u.displayName || u.name || username) };
}

async function fetchRobloxHeadshot(userId) {
  const url = `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${encodeURIComponent(userId)}&size=420x420&format=Png&isCircular=false`;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
      if (res.ok) {
        const json = await res.json();
        const d = json && Array.isArray(json.data) ? json.data[0] : null;
        if (d && d.state === 'Completed' && d.imageUrl) return d.imageUrl;
        if (d && d.state === 'Blocked') return null;
      }
    } catch {
      /* ลองใหม่ */
    }
    await sleep(700);
  }
  return null;
}

/**
 * @param ctx ของที่ยืมมาจาก customerShop.js (กระเป๋าเครดิต, แอดมิน, อีโมจิ ฯลฯ)
 * @returns { commandsData, postShop }
 */
function setupRobuxShop(ctx) {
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
  const bannerUrl = cleanUrl(process.env.ROBUX_SHOP_BANNER_URL);
  const thumbUrl = ctx.shopThumbUrl || null;
  const footerIconUrl = ctx.shopFooterIconUrl || null;
  const rainbowBarUrl = ctx.rainbowBarUrl || null;
  const categoryId = (process.env.ROBUX_TICKET_CATEGORY_ID || '').trim() || slipCategoryId;
  const statusChannelId = (process.env.ROBUX_STATUS_CHANNEL_ID || '').trim() || GAME_STATUS_CHANNEL_ID;
  const ordersFile = path.resolve(
    (process.env.ROBUX_ORDERS_FILE || '').trim() || path.join(path.dirname(walletFile), 'robux_orders.json'),
  );

  const packByRobux = (n) => ROBUX_PACKS.find((p) => String(p.robux) === String(n)) || null;
  const fmtRobux = (n) => `${Number(n).toLocaleString('en-US')} Robux`;
  const mono = (v) => `\`${String(v ?? '-').replace(/`/g, "'")}\``;
  const footer = () => ({ text: SHOP_FOOTER, ...(footerIconUrl ? { iconURL: footerIconUrl } : {}) });

  // ---------- ที่เก็บออเดอร์ที่ค้าง ----------
  let orders = {};
  try {
    orders = JSON.parse(fs.readFileSync(ordersFile, 'utf8')) || {};
    if (typeof orders !== 'object' || Array.isArray(orders)) throw new Error('รูปแบบไฟล์ไม่ถูกต้อง');
  } catch (e) {
    orders = {};
    if (e && e.code !== 'ENOENT') {
      console.error(`[robux-shop] 🚨 อ่านไฟล์ออเดอร์ไม่ได้ (${e.message}) — เก็บไฟล์เดิมไว้เป็น .corrupt`);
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
      console.error('[robux-shop] บันทึกไฟล์ออเดอร์ไม่ได้:', err && err.message);
    }
  }
  const busy = new Set(); // กันกดปุ่มซ้ำ/พร้อมกัน
  const pendingConfirm = new Map(); // token -> { userId, pack, rb, avatar, exp }

  // ---------- หน้าร้าน ----------
  const PANEL_TEXT = [
    `# ${E.GAME} เติมโรบัค ${E.GAME} `,
    '',
    '# !  ข้อควรตรวจสอบก่อนสั่งซื้อ ! ',
    '﹒',
    '-# • กรุณาตรวจสอบ ชื่อในเกม (Username) ให้ถูกต้องทุกตัวอักษร (ไม่ใช่ Display Name) รวมถึงเช็ก ลิมิตการรับ Robux ให้พร้อมก่อนกดสั่งซื้อ',
    '﹒',
    '-# • หากทางร้านดำเนินการส่งสำเร็จแล้ว ขอสงวนสิทธิ์ไม่คืนเงินและไม่สามารถดึง Robux คืนได้ทุกกรณี',
    '﹒',
    '-# • กรณีพบปัญหาหรือยอดไม่เข้า สามารถทักแจ้งแอดมินพร้อมแนบหลักฐานการสั่งซื้อ/สลิปโอนเงินได้ทันที',
    '',
    `# ${E.WARN}  กรณีลิมิตการรับ ROBUX เต็ม (ขอสงวนสิทธิ์ไม่คืนเงิน)`,
    '',
    `${E.ARROW}  หากทางร้านทำรายการส่งออกไปแล้ว แต่ระบบแจ้งว่าลิมิตการรับของไอดีลูกค้าเต็ม สามารถเลือกแก้ไขได้ 2 วิธีดังนี้:`,
    '',
    '**1. **เปลี่ยนไอดีรับแทน: แจ้ง Username ไอดีสำรองที่ยังไม่ติดลิมิตเพื่อให้ทางร้านส่งเข้าไอดีนั้นแทน',
    '**2.**ฝากยอดไว้กับร้าน: แจ้งแอดมินเพื่อฝากยอด **Robux** คงเหลือไว้ในระบบร้านก่อน และทักมารับอีกครั้งเมื่อลิมิตรีเซ็ตแล้ว',
    ' **(กรุณาแจ้งรับภายในระยะเวลาที่ร้านกำหนด)**',
  ].join('\n');

  function buildPanelPayload() {
    const embed = new EmbedBuilder().setColor(0x5865f2).setDescription(PANEL_TEXT).setFooter(footer());
    if (bannerUrl) embed.setImage(bannerUrl);
    if (thumbUrl) embed.setThumbnail(thumbUrl);

    const select = new StringSelectMenuBuilder()
      .setCustomId('rb:pack')
      .setPlaceholder('💎 เลือกแพ็กโรบัค')
      .addOptions(
        ROBUX_PACKS.map((p) =>
          new StringSelectMenuOptionBuilder()
            .setLabel(fmtRobux(p.robux))
            .setDescription(`ราคา ${fmtBaht(p.price)}`)
            .setValue(String(p.robux))
            .setEmoji(E.ROBUX),
        ),
      );
    const actions = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('rb:topup').setLabel('เติมเงินร้าน').setStyle(ButtonStyle.Success).setEmoji(E.MONEY),
      new ButtonBuilder().setCustomId('rb:balance').setLabel('เช็คยอดเงิน').setStyle(ButtonStyle.Primary).setEmoji('💰'),
      new ButtonBuilder().setCustomId('gs:games').setLabel('เปลี่ยนเกม').setStyle(ButtonStyle.Secondary).setEmoji('🎮'),
    );
    return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select), actions] };
  }
  async function postShop(channel) {
    return channel.send(buildPanelPayload());
  }

  // เรียกจาก gameShop.js เมื่อลูกค้าเลือกเกม Roblox จากการ์ดเลือกเกม
  async function openCard(interaction) {
    await interaction.reply({ ...buildPanelPayload(), ephemeral: true });
  }

  // ---------- หน้าสถานะ (ห้องสถานะ) ----------
  function buildStatusEmbed(o, state) {
    const colors = { processing: 0xfee75c, completed: 0x57f287, refunded: 0xed4245 };
    const stateText = {
      processing: `${E.LOADING} กำลังส่งโรบัค`,
      completed: '✅ ส่งโรบัคสำเร็จ',
      refunded: '❌ ไม่สำเร็จ (คืนเครดิตแล้ว)',
    }[state];
    const embed = new EmbedBuilder()
      .setColor(colors[state] || 0x5865f2)
      .setDescription(
        [
          `### ── ○ • ${mono('  STATUS ROBUX  ')}`,
          '',
          `• **ผู้ใช้ :** ${mono(o.discordName)}`,
          `• **แพ็กโรบัค :** ${E.ROBUX} ${mono(`${fmtRobux(o.robux)} | ${fmtBaht(o.price)}`)}`,
          `• **ไอดีโรบล็อก :** ${mono(o.roblox.name)}`,
          '',
          `• **สถานะ :** ${stateText}`,
        ].join('\n'),
      )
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
      console.error('[robux-shop] ส่งหน้าสถานะไม่ได้:', err && err.message);
    }
    return null;
  }
  async function updateStatus(o, state) {
    if (!o.statusChannelId || !o.statusMessageId) return;
    try {
      const ch = await client.channels.fetch(o.statusChannelId);
      const msg = await ch.messages.fetch(o.statusMessageId);
      await msg.edit({ content: '', embeds: [buildStatusEmbed(o, state)] });
    } catch (err) {
      console.error('[robux-shop] อัปเดตหน้าสถานะไม่ได้:', err && err.message);
    }
  }

  // ---------- ห้อง ticket ให้แอดมิน (ไม่ใส่ลูกค้า) ----------
  function ticketPayload(o) {
    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setDescription(
        [
          `# ${E.GAME} ออเดอร์เติมโรบัค`,
          `**ลูกค้า:** <@${o.userId}> (${o.discordName})`,
          `**Roblox Username:** ${mono(o.roblox.name)}  |  **Display Name:** ${o.roblox.displayName}`,
          `**Roblox ID:** ${mono(o.roblox.id)} — [เปิดโปรไฟล์](https://www.roblox.com/users/${o.roblox.id}/profile)`,
          `**แพ็ก:** ${E.ROBUX} **${fmtRobux(o.robux)}**`,
          `**ยอดที่หักเครดิตแล้ว:** ${fmtBaht(o.price)}`,
          `**รหัสออเดอร์:** ${mono(o.id)}`,
          '',
          `${E.LOADING} เติมโรบัคให้ลูกค้าตามข้อมูลด้านบน เสร็จแล้วกดปุ่ม **เติมเรียบร้อย**`,
          '-# ถ้าส่งไม่ได้ (ชื่อผิด/ลิมิตเต็ม ฯลฯ) กด "ยกเลิก + คืนเครดิต" — ห้องนี้ไม่มีลูกค้า ติดต่อลูกค้าผ่านแชทอื่น',
        ].join('\n'),
      )
      .setFooter(footer());
    if (o.avatar) embed.setThumbnail(o.avatar);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`rb:done:${o.id}`).setLabel('เติมเรียบร้อย').setStyle(ButtonStyle.Success).setEmoji('✅'),
      new ButtonBuilder().setCustomId(`rb:cancel:${o.id}`).setLabel('ยกเลิก + คืนเครดิต').setStyle(ButtonStyle.Danger).setEmoji('↩️'),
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
    const safeName = String(o.roblox.name).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) || o.id.slice(-6);
    const attempts = [
      { parent: categoryId, permissionOverwrites: [...baseOverwrites, ...adminOverwrites] },
      { parent: undefined, permissionOverwrites: [...baseOverwrites, ...adminOverwrites] },
    ];
    let channel = null;
    let lastErr = null;
    for (const at of attempts) {
      try {
        channel = await guild.channels.create({
          name: `robux-${safeName}`,
          type: ChannelType.GuildText,
          parent: at.parent,
          topic: `robux-order:${o.id}`,
          permissionOverwrites: at.permissionOverwrites,
          reason: `ออเดอร์เติมโรบัค ${o.id}`,
        });
        break;
      } catch (err) {
        lastErr = err;
        console.error(`[robux-shop] สร้างห้องออเดอร์ไม่สำเร็จ (code ${err && err.code}): ${err && err.message}`);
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
      if (ch) await ch.delete('ปิดออเดอร์เติมโรบัค').catch((e) => console.error('[robux-shop] ลบห้องออเดอร์ไม่สำเร็จ:', e && e.message));
    }, ms);
    if (t.unref) t.unref();
  }

  // ---------- ซิงค์ชีตก่อนปิดห้อง (เชื่อมระบบของ index.js ผ่าน sheetBridge.js) ----------
  // ซิงค์เข้าชีตสำเร็จแล้วค่อยลบห้อง / ไม่สำเร็จ = ห้องโรงก้างไว้ ไม่ลบอัตโนมัติ
  async function closeAfterSheetSync(o, state) {
    const res = await syncGameOrder({
      action: state === 'completed' ? 'upsert' : 'delete',
      orderId: o.id,
      productName: `เติมเกม Roblox - ${fmtRobux(o.robux)} Robux`,
      price: state === 'completed' ? o.price : '',
      uid: o.roblox && o.roblox.name,
    });
    if (res && res.ok) {
      scheduleDeleteChannel(o.channelId);
      return;
    }
    const why = (res && res.msg) || 'ไม่ทราบสาเหตุ';
    console.error(`[robux-shop] ซิงค์ชีตออเดอร์ ${o.id} ไม่สำเร็จ → ห้องเปิดค้างไว้:`, why);
    const ch = await client.channels.fetch(o.channelId).catch(() => null);
    if (ch && ch.isTextBased()) {
      await ch
        .send({
          content: `⚠️ **ยังไม่ปิดห้องนี้** — ซิงค์ชีตไม่สำเร็จ: ${why}\n-# ระบบจะไม่ลบห้องอัตโนมัติ ปิดห้องเองได้หลังซิงค์เข้าชีตเรียบร้อย`,
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
    }
    notifyAdmins(0xe67e22, '⚠️ ซิงค์ชีตออเดอร์เติมโรบัคไม่สำเร็จ (ห้อง ticket ยังเปิดอยู่)', [
      `**ลูกค้า:** <@${o.userId}>`,
      `**แพ็ก:** ${fmtRobux(o.robux)} (${fmtBaht(o.price)})`,
      `**สาเหตุ:** ${why}`,
      'แก้ `SHEET_WEBHOOK_URL` หรือตัวชีตแล้วสั่ง `/syncsheet` — หรือปิดห้องนั้นเองได้',
    ]).catch(() => {});
  }

  // ---------- สร้างออเดอร์หลังลูกค้ายืนยันบัญชี ----------
  async function createOrder({ userId, discordName, pack, rb, avatar }) {
    const o = {
      id: `rbx-${crypto.randomBytes(5).toString('hex')}`,
      userId,
      discordName,
      roblox: { id: rb.id, name: rb.name, displayName: rb.displayName },
      avatar: avatar || null,
      robux: pack.robux,
      price: pack.price,
      status: 'charging',
      channelId: null,
      statusChannelId: null,
      statusMessageId: null,
      createdAt: new Date().toISOString(),
    };
    orders[o.id] = o; // จดก่อนหักเงิน เผื่อบอทดับกลางทาง (ตอนเปิดใหม่จะตรวจกับสมุดเครดิต)
    saveOrders();

    let debit;
    try {
      debit = await withWalletLock(() => wallet.debitRef(userId, pack.price, o.id, { kind: 'robux', robux: pack.robux, roblox: rb.name }));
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

    // สร้างห้องให้แอดมิน — ถ้าสร้างไม่ได้ คืนเครดิตเต็มให้อัตโนมัติ
    try {
      const ch = await openOrderTicket(o);
      o.channelId = ch.id;
      saveOrders();
    } catch (err) {
      console.error('[robux-shop] สร้างห้องออเดอร์ไม่ได้ → คืนเครดิตอัตโนมัติ:', err && err.message);
      const rf = await withWalletLock(() => wallet.refundDebit(o.id, { reason: 'ticket_failed' })).catch(() => null);
      delete orders[o.id];
      saveOrders();
      notifyAdmins(0xed4245, '🚨 สร้างห้องออเดอร์เติมโรบัคไม่ได้ (คืนเครดิตลูกค้าอัตโนมัติแล้ว)', [
        `**ลูกค้า:** <@${userId}>`,
        `**แพ็ก:** ${fmtRobux(pack.robux)} (${fmtBaht(pack.price)})`,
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
        if (!ok) console.warn(`[robux-shop] ไม่พบรายการหักของ ${orderId} ตอนปิดงาน (อาจถูกปิด/คืนไปแล้ว)`);
        state = 'completed';
        embedLine = `# ✅ เติมโรบัคเรียบร้อย\nโดย <@${by}> — ห้องนี้จะปิดหลังระบบซิงค์ชีตเสร็จ`;
        customerMsg = {
          embeds: [
            new EmbedBuilder()
              .setColor(0x57f287)
              .setDescription(
                [`# ✅ เติมโรบัคเรียบร้อยแล้ว`, `**${fmtRobux(o.robux)}** เข้าไอดี ${mono(o.roblox.name)}`, '', 'ถ้ายอดไม่เข้า ทักแอดมินพร้อมรหัสออเดอร์ ' + mono(o.id)].join('\n'),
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
                  `# ↩️ ออเดอร์เติมโรบัคถูกยกเลิก`,
                  `แพ็ก **${fmtRobux(o.robux)}** (ไอดี ${mono(o.roblox.name)}) ส่งไม่สำเร็จ ระบบคืนเครดิต **${fmtBaht(o.price)}** ให้แล้ว${rf.balance != null ? ` (คงเหลือ **${fmtBaht(rf.balance)}**)` : ''}`,
                  '', 'สอบถามเพิ่มเติมทักแอดมินพร้อมรหัสออเดอร์ ' + mono(o.id),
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
      notifyAdmins(state === 'completed' ? 0x57f287 : 0xe67e22, state === 'completed' ? '✅ เติมโรบัคเรียบร้อย' : '↩️ ยกเลิกออเดอร์โรบัค + คืนเครดิต', [
        `**ลูกค้า:** <@${snapshot.userId}>`,
        `**ไอดีโรบล็อก:** ${mono(snapshot.roblox.name)}`,
        `**แพ็ก:** ${fmtRobux(snapshot.robux)} (${fmtBaht(snapshot.price)})`,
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
      if (typeof cid !== 'string' || !cid.startsWith('rb:')) return;

      // ปุ่มเติมเงิน / เช็คยอด — ใช้ระบบเดียวกับหน้าร้านบูสต์
      if (interaction.isButton() && cid === 'rb:topup') {
        await interaction.reply({ ...payMenu(), ephemeral: true });
        clearLater(interaction);
        return;
      }
      if (interaction.isButton() && cid === 'rb:balance') {
        const bal = await withWalletLock(() => wallet.balance(interaction.user.id));
        const embed = new EmbedBuilder()
          .setColor(0x57f287)
          .setDescription([`# ${E.MONEY}  เครดิตคงเหลือของคุณ`, `## ${fmtBaht(bal)}`].join('\n'));
        await interaction.reply({ embeds: [embed], ephemeral: true });
        clearLater(interaction);
        return;
      }

      // เลือกแพ็ก -> ฟอร์มกรอก Roblox Username
      if (interaction.isStringSelectMenu() && cid === 'rb:pack') {
        const pack = packByRobux(interaction.values[0]);
        if (!pack) return;
        const modal = new ModalBuilder()
          .setCustomId(`rb:namemodal:${pack.robux}`)
          .setTitle(`เติมโรบัค ${pack.robux} R`)
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('username')
                .setLabel('Roblox Username (ไม่ใช่ Display Name)')
                .setStyle(TextInputStyle.Short)
                .setPlaceholder('เช่น Builderman')
                .setRequired(true)
                .setMinLength(3)
                .setMaxLength(20),
            ),
          );
        await interaction.showModal(modal);
        // รีเซ็ตเมนูหน้าร้านให้กลับเป็นค่าเริ่มต้น (เบื้องหลัง ไม่กระทบ modal)
        interaction.message.edit(buildPanelPayload()).catch(() => {});
        return;
      }

      // กรอกชื่อแล้ว -> หาบัญชี + ส่งรูปให้ยืนยัน
      if (interaction.isModalSubmit() && cid.startsWith('rb:namemodal:')) {
        await interaction.deferReply({ ephemeral: true });
        const pack = packByRobux(cid.slice('rb:namemodal:'.length));
        if (!pack) {
          await interaction.editReply('⚠️ ไม่พบแพ็กนี้ ลองเลือกใหม่อีกครั้ง');
          return;
        }
        const username = interaction.fields.getTextInputValue('username').trim();
        if (!USERNAME_RE.test(username)) {
          await interaction.editReply('⚠️ Username ไม่ถูกต้อง (ต้องเป็นตัวอักษรอังกฤษ ตัวเลข หรือ _ ยาว 3-20 ตัว) กรุณากรอกชื่อในเกม ไม่ใช่ Display Name');
          return;
        }
        const bal = await withWalletLock(() => wallet.balance(interaction.user.id));
        if (bal < pack.price) {
          await interaction.editReply(
            `⛔ เครดิตไม่พอ แพ็ก **${fmtRobux(pack.robux)}** ราคา **${fmtBaht(pack.price)}** แต่คุณมี **${fmtBaht(bal)}** — กดปุ่ม "เติมเงิน" ที่หน้าร้านก่อนนะ`,
          );
          return;
        }
        let rb;
        try {
          rb = await lookupRobloxUser(username);
        } catch (err) {
          console.error('[robux-shop] ค้นหา Roblox ไม่ได้:', err && err.message);
          await interaction.editReply('⚠️ เชื่อมต่อ Roblox ไม่ได้ชั่วคราว ลองใหม่อีกครั้งในอีกสักครู่ (ยังไม่มีการหักเครดิต)');
          return;
        }
        if (!rb) {
          await interaction.editReply(`⚠️ ไม่พบบัญชี Roblox ชื่อ **${username}** — ตรวจตัวสะกดให้ตรงกับ Username (ไม่ใช่ Display Name) แล้วลองใหม่`);
          return;
        }
        const avatar = await fetchRobloxHeadshot(rb.id);
        const token = crypto.randomBytes(6).toString('hex');
        pendingConfirm.set(token, { userId: interaction.user.id, pack, rb, avatar, exp: Date.now() + CONFIRM_WAIT_MS });
        const t = setTimeout(() => pendingConfirm.delete(token), CONFIRM_WAIT_MS + 1000);
        if (t.unref) t.unref();

        const embed = new EmbedBuilder()
          .setColor(0x5865f2)
          .setDescription(
            [
              `# ${E.GAME} ใช่บัญชีนี้ไหม?`,
              'ตรวจสอบรูปโปรไฟล์และชื่อด้านล่างให้ถูกต้องก่อนกดยืนยัน',
              '',
              `**Username:** ${mono(rb.name)}`,
              `**Display Name:** ${rb.displayName}`,
              `**แพ็ก:** ${E.ROBUX} **${fmtRobux(pack.robux)}** — ${fmtBaht(pack.price)}`,
              `**เครดิตคงเหลือหลังสั่ง:** ${fmtBaht(bal - pack.price)}`,
              avatar ? '' : '\n⚠️ โหลดรูปโปรไฟล์ไม่ได้ ตรวจจากชื่อ/ลิงก์โปรไฟล์ด้านล่างแทน',
              '-# กดยืนยันแล้วระบบจะหักเครดิตทันที',
            ].join('\n'),
          )
          .setFooter(footer());
        if (avatar) embed.setImage(avatar);
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`rb:yes:${token}`).setLabel('ใช่ ยืนยันสั่งซื้อ').setStyle(ButtonStyle.Success).setEmoji('✅'),
          new ButtonBuilder().setCustomId(`rb:no:${token}`).setLabel('ไม่ใช่').setStyle(ButtonStyle.Danger).setEmoji('✖️'),
          new ButtonBuilder().setLabel('ดูโปรไฟล์').setStyle(ButtonStyle.Link).setURL(`https://www.roblox.com/users/${rb.id}/profile`),
        );
        await interaction.editReply({ content: '', embeds: [embed], components: [row] });
        return;
      }

      // ลูกค้ากด "ไม่ใช่"
      if (interaction.isButton() && cid.startsWith('rb:no:')) {
        const token = cid.slice('rb:no:'.length);
        const p = pendingConfirm.get(token);
        if (p && p.userId !== interaction.user.id) return void (await interaction.deferUpdate());
        pendingConfirm.delete(token);
        await interaction.update({ content: 'ยกเลิกแล้ว (ยังไม่มีการหักเครดิต) — เลือกแพ็กใหม่แล้วกรอก Username ให้ถูกต้องได้เลย', embeds: [], components: [] });
        clearLater(interaction);
        return;
      }

      // ลูกค้ากด "ใช่ ยืนยัน" -> หักเครดิต + สร้างห้องให้แอดมิน
      if (interaction.isButton() && cid.startsWith('rb:yes:')) {
        const token = cid.slice('rb:yes:'.length);
        const p = pendingConfirm.get(token);
        if (!p || p.userId !== interaction.user.id || p.exp < Date.now()) {
          await interaction.update({ content: '⌛ หมดเวลายืนยัน (หรือกดไปแล้ว) กรุณาเลือกแพ็กใหม่อีกครั้ง', embeds: [], components: [] });
          clearLater(interaction);
          return;
        }
        pendingConfirm.delete(token); // ใช้ได้ครั้งเดียว กันกดซ้ำ
        await interaction.update({
          content: '',
          embeds: [new EmbedBuilder().setColor(0xfee75c).setDescription(`# ${E.LOADING} กำลังสร้างออเดอร์...`)],
          components: [],
        });
        let res;
        try {
          res = await createOrder({ userId: interaction.user.id, discordName: interaction.user.username, pack: p.pack, rb: p.rb, avatar: p.avatar });
        } catch (err) {
          console.error('[robux-shop] สร้างออเดอร์พลาด:', err);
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
              `# ${E.LOADING} รับออเดอร์แล้ว กำลังส่งโรบัค`,
              res.statusUrl ? `ดูหน้าสถานะได้ที่ ${res.statusUrl}` : '',
              '',
              `**แพ็ก:** ${E.ROBUX} ${fmtRobux(res.order.robux)} → ${mono(res.order.roblox.name)}`,
              `**ยอดที่หัก:** ${fmtBaht(res.order.price)}`,
              `**เครดิตคงเหลือ:** ${fmtBaht(res.balance)}`,
              '*โปรดรอแอดมินดำเนินการ อย่ากดสั่งซ้ำ*',
            ]
              .filter((x) => x !== '')
              .join('\n'),
          );
        await interaction.editReply({ content: '', embeds: [ack], components: [] }).catch(() => {});
        return;
      }

      // แอดมินกดปุ่มในห้อง ticket
      if (interaction.isButton() && (cid.startsWith('rb:done:') || cid.startsWith('rb:cancel:'))) {
        const action = cid.startsWith('rb:done:') ? 'done' : 'cancel';
        await finishOrder(interaction, cid.slice(cid.indexOf(':', 3) + 1), action);
        return;
      }
    } catch (err) {
      console.error('[robux-shop] interaction error:', err);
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
          // บอทดับตอนกำลังหักเครดิต: ถ้าสมุดเครดิตมีรายการหัก = หักแล้ว ทำต่อ / ไม่มี = ไม่เคยหัก ทิ้ง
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
        if (ch) continue; // ห้องยังอยู่ ปุ่มใช้ต่อได้เลย
        // ห้องหาย/ยังไม่เคยสร้าง -> สร้างใหม่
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
          notifyAdmins(0xe67e22, '♻️ กู้ออเดอร์โรบัคหลังบอทเริ่มใหม่ (สร้างห้องใหม่)', [
            `**ลูกค้า:** <@${o.userId}>`,
            `**แพ็ก:** ${fmtRobux(o.robux)}`,
            `**รหัสออเดอร์:** ${mono(o.id)}`,
          ]).catch(() => {});
        } catch (err) {
          console.error(`[robux-shop] กู้ออเดอร์ ${o.id} สร้างห้องไม่ได้ → คืนเครดิต:`, err && err.message);
          const rf = await withWalletLock(() => wallet.refundDebit(o.id, { reason: 'recover_ticket_failed' })).catch(() => null);
          delete orders[o.id];
          saveOrders();
          await updateStatus(o, 'refunded');
          if (rf && rf.refunded) {
            await dm(o.userId, { content: `ℹ️ ออเดอร์เติมโรบัคของคุณสะดุดหลังระบบรีสตาร์ท ระบบคืนเครดิต **${fmtBaht(rf.amount)}** ให้แล้ว (คงเหลือ **${fmtBaht(rf.balance)}**) สั่งใหม่ได้เลย` });
          }
        }
      } catch (err) {
        console.error(`[robux-shop] กู้ออเดอร์ ${o && o.id} ไม่สำเร็จ:`, err && err.message);
      }
    }
    // ล้างห้องออเดอร์ที่ปิดงานไปแล้วแต่ยังไม่ถูกลบ (เช่น บอทดับก่อนครบเวลาลบ)
    try {
      const category = await client.channels.fetch(categoryId).catch(() => null);
      if (!category || !category.guild) return;
      const all = await category.guild.channels.fetch();
      const live = new Set(Object.values(orders).map((x) => x.channelId).filter(Boolean));
      for (const c of all.values()) {
        if (c && String(c.topic || '').startsWith('robux-order:') && !live.has(c.id)) {
          await c.delete('ล้างห้องออเดอร์โรบัคที่ปิดแล้ว').catch(() => {});
        }
      }
    } catch (err) {
      console.error('[robux-shop] ล้างห้องออเดอร์ค้างไม่สำเร็จ:', err && err.message);
    }
  }
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    recoverOnStartup().catch((e) => console.error('[robux-shop] กู้ออเดอร์ค้างพลาด:', e));
  };
  if (typeof client.isReady === 'function' && client.isReady()) start();
  else {
    client.once('ready', start);
    client.once('clientReady', start);
  }

  console.log(`[robux-shop] พร้อมใช้งาน (${ROBUX_PACKS.length} แพ็ก, ไฟล์ออเดอร์: ${ordersFile})`);
  return { commandsData, postShop, openCard };
}

module.exports = { setupRobuxShop, ROBUX_PACKS };
