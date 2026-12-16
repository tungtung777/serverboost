'use strict';
/**
 * gameShop.js — หน้าร้านรวมทุกเกม (ROV / Free Fire / Roblox)
 *
 * หลักการ:
 *   - มีข้อความหน้าร้านเดียว มีเมนู "เลือกเกม" + ปุ่ม เติมเงินร้าน / เช็คยอดเงิน / แจ้งปัญหา
 *   - ลูกค้าเลือกเกม → บอทตอบ "การ์ดชั่วคราว" (ephemeral) แสดงเมนูแพ็กของเกมนั้น
 *     โดยเรียก openCard ของโมดูลเดิม (uidShop.js สำหรับ ROV/FF, robuxShop.js สำหรับ Roblox)
 *   - กระเป๋าเครดิต / ห้องทิกเก็ตแอดมิน / หน้าสถานะ ใช้ของเดิมทั้งหมด
 *
 * คำสั่ง: /gameshop (แอดมินเท่านั้น) ใช้โพสต์หน้าร้านในห้องนั้น
 * customId: gs:game (เลือกเกม) / gs:games (กลับไปเลือกเกม) / gs:topup / gs:balance
 *
 * ENV (ไม่บังคับ): GAME_SHOP_BANNER_URL — รูปแบนเนอร์หน้าร้านรวมทุกเกม
 */
const SUPPORT_CHANNEL_ID = '1554881839422906496'; // ห้องให้ลูกค้าติดต่อแอดมิน
const ADMIN_EMOJI_LOADING = '<a:Loading:1561005733577752586>';

const GAMES = [
  { key: 'rov', label: 'ROV', emoji: '<:rov_1:1581906550518186075>', hint: 'เติมปอง ROV', packs: 11 },
  { key: 'freefire', label: 'Free Fire', emoji: '<:emoji_149:1581906650359660574>', hint: 'เติมเพชร Free Fire', packs: 35 },
  { key: 'robux', label: 'Roblox', emoji: '<:rbx:1581916694522363986>', hint: 'เติม Robux', packs: 12 },
];

const PANEL_TEXT = [
  '# 🎮 เติมเกมราคาถูก',
  '',
  'เลือกเกมจากเมนูด้านล่าง แล้วเลือกแพ็กที่ต้องการ',
  'ก่อนหักเครดิต ระบบจะให้กรอกข้อมูลและกดยืนยันทุกครั้ง',
  '﹒',
  '-# • ตรวจสอบ UID / ชื่อในเกมให้ถูกต้อง ระบบส่งตามข้อมูลที่ลูกค้ากรอกเท่านั้น หากผิดร้านไม่สามารถยกเลิก คืนเงิน หรือย้ายของได้',
  '-# • เติมแล้วไม่รับเปลี่ยน/คืนเงิน เมื่อระบบดำเนินการสำเร็จแล้ว',
  '-# • ตรวจจำนวนและแพ็กเกจให้ตรงก่อนชำระเงิน',
].join('\n');

function setupGameShop(ctx, openers = {}) {
  const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    SlashCommandBuilder,
  } = require('discord.js');

  const { client, wallet, withWalletLock, isAdmin, fmtBaht, SHOP_FOOTER, shopFooterIconUrl, payMenu, clearLater } = ctx;

  const footer = () => ({ text: SHOP_FOOTER, ...(shopFooterIconUrl ? { iconURL: shopFooterIconUrl } : {}) });
  const log = (...a) => console.log('[game-shop]', ...a);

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
  const bannerUrl = cleanUrl(process.env.GAME_SHOP_BANNER_URL);

  function gameSelect() {
    return new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('gs:game')
        .setPlaceholder('🎮 เลือกเกมที่ต้องการเติม')
        .addOptions(
          GAMES.map((g) =>
            new StringSelectMenuOptionBuilder()
              .setLabel(g.label)
              .setDescription(`${g.hint} • ${g.packs} แพ็ก`)
              .setValue(g.key)
              .setEmoji(g.emoji),
          ),
        ),
    );
  }

  function actionRow(guildId) {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('gs:topup').setLabel('เติมเงินร้าน').setStyle(ButtonStyle.Success).setEmoji('💳'),
      new ButtonBuilder().setCustomId('gs:balance').setLabel('เช็คยอดเงิน').setStyle(ButtonStyle.Primary).setEmoji('💰'),
    );
    if (guildId) {
      row.addComponents(
        new ButtonBuilder()
          .setLabel('แจ้งปัญหา')
          .setStyle(ButtonStyle.Link)
          .setURL(`https://discord.com/channels/${guildId}/${SUPPORT_CHANNEL_ID}`),
      );
    }
    return row;
  }

  function panelPayload(guildId) {
    const embed = new EmbedBuilder().setColor(0x5865f2).setDescription(PANEL_TEXT).setFooter(footer());
    if (bannerUrl) embed.setImage(bannerUrl);
    if (ctx.shopThumbUrl) embed.setThumbnail(ctx.shopThumbUrl);
    return { embeds: [embed], components: [gameSelect(), actionRow(guildId)] };
  }

  // การ์ดเลือกเกม (ใช้ตอนกด "เปลี่ยนเกม" ในหน้าการ์ดแพ็ก)
  function gameCardPayload(guildId) {
    return panelPayload(guildId);
  }

  async function postShop(channel) {
    return channel.send(panelPayload(channel.guildId));
  }

  const commandsData = [
    new SlashCommandBuilder()
      .setName('gameshop')
      .setDescription('โพสต์หน้าร้านรวมทุกเกม (ROV / Free Fire / Roblox) ในห้องนี้ (แอดมิน)')
      .setDMPermission(false)
      .toJSON(),
  ];

  client.on('interactionCreate', async (interaction) => {
    try {
      if (interaction.isChatInputCommand() && interaction.commandName === 'gameshop') {
        if (!isAdmin(interaction.member, interaction.user.id)) {
          await interaction.reply({ content: '⛔ คำสั่งนี้ใช้ได้เฉพาะแอดมิน', ephemeral: true });
          return;
        }
        await interaction.deferReply({ ephemeral: true });
        await postShop(interaction.channel);
        await interaction.editReply('✅ โพสต์หน้าร้านรวมทุกเกมแล้ว');
        return;
      }

      const cid = interaction.customId;
      if (typeof cid !== 'string' || !cid.startsWith('gs:')) return;

      // เลือกเกม -> การ์ดชั่วคราวของเกมนั้น
      if (interaction.isStringSelectMenu() && cid === 'gs:game') {
        const key = interaction.values[0];
        const open = openers[key];
        if (typeof open !== 'function') {
          await interaction.reply({ content: '⚠️ เกมนี้ยังไม่เปิดให้บริการ', ephemeral: true });
          return;
        }
        await open(interaction);
        // รีเซ็ตตัวเลือกเกมบนหน้าร้านกลับเป็นค่าเริ่มต้น (ไม่ค้างเป็นชื่อเกมที่เพิ่งเลือก)
        try {
          await interaction.message.edit({ components: [gameSelect(), actionRow(interaction.guildId)] });
        } catch (_) { /* แก้ข้อความไม่ได้ก็ไม่เป็นไร */ }
        return;
      }

      // กลับไปหน้าการ์ดเลือกเกม
      if (interaction.isButton() && cid === 'gs:games') {
        await interaction.update(gameCardPayload(interaction.guildId));
        return;
      }

      if (interaction.isButton() && cid === 'gs:topup') {
        await interaction.reply({ ...payMenu(), ephemeral: true });
        clearLater(interaction);
        return;
      }

      if (interaction.isButton() && cid === 'gs:balance') {
        const bal = await withWalletLock(() => wallet.balance(interaction.user.id));
        const embed = new EmbedBuilder()
          .setColor(0x57f287)
          .setDescription([`# 💰  เครดิตคงเหลือของคุณ`, `## ${fmtBaht(bal)}`].join('\n'));
        await interaction.reply({ embeds: [embed], ephemeral: true });
        clearLater(interaction);
        return;
      }
    } catch (err) {
      console.error('[game-shop] interaction error:', err);
      try {
        const msg = { content: `${ADMIN_EMOJI_LOADING} ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง`, ephemeral: true };
        if (interaction.deferred || interaction.replied) await interaction.followUp(msg);
        else await interaction.reply(msg);
      } catch {
        /* ignore */
      }
    }
  });

  log(`พร้อมใช้งาน (${GAMES.length} เกม: ${GAMES.map((g) => g.label).join(', ')})`);
  return { commandsData, postShop };
}

module.exports = { setupGameShop, GAMES, SUPPORT_CHANNEL_ID };
