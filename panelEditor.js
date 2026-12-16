// ════════════════════════════════════════════════════════════
//  panelEditor.js — พาเนล "เอมเบด + เมนูเลือกหัวข้อ" ที่แก้ไขจากในดิสได้
//
//  /panel name:<ชื่อ>   → เปิดหน้าแก้ไข (ถ้ายังไม่มีชื่อนี้ = สร้างใหม่)
//     ✏️ เนื้อหา        หัวข้อ / รายละเอียด / สี / รูปแบนเนอร์ / footer
//     📋 ตัวเลือกเมนู    1 บรรทัด = 1 ตัวเลือก  [อีโมจิ] ชื่อ | คำอธิบาย | ข้อความตอบกลับ
//     ⚙️ อื่นๆ          โลโก้มุมขวาบน / ข้อความบนเมนู (placeholder)
//     📤 ส่ง/อัปเดต      ส่งลงห้องที่เลือก — ถ้าเคยส่งแล้วจะ "แก้ข้อความเดิม" ให้
//  ข้อมูลเก็บใน panels.json (ย้ายเครื่อง/รีสตาร์ทไม่หาย ถ้าไฟล์ยังอยู่)
// ════════════════════════════════════════════════════════════
const fs = require('fs');
const {
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
    ChannelSelectMenuBuilder, ChannelType, ModalBuilder, TextInputBuilder, TextInputStyle,
    SlashCommandBuilder, PermissionFlagsBits, MessageFlags
} = require('discord.js');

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
        options: [{ emoji: '📌', label: 'ตัวเลือกที่ 1', desc: 'คำอธิบายสั้นๆ', reply: 'คุณเลือกตัวเลือกที่ 1' }],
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

    function parseOptions(text) {
        const options = [], errors = [];
        String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
            const line = raw.trim();
            if (!line) return;
            const parts = line.split('|');
            const { emoji, label } = splitLeadingEmoji(parts[0]);
            if (!label) { errors.push(`บรรทัด ${i + 1}: ไม่มีชื่อตัวเลือก`); return; }
            if (options.length >= 25) { errors.push(`ตัดตัวเลือกที่เกิน 25 อันออก`); return; }
            options.push({
                emoji, label: label.slice(0, 100),
                desc:  (parts[1] ?? '').trim().slice(0, 100),
                reply: parts.slice(2).join('|').trim().slice(0, 1800)
            });
        });
        return { options, errors: [...new Set(errors)] };
    }

    const optionsToText = (opts_) =>
        opts_.map(o => `${o.emoji ? o.emoji + ' ' : ''}${o.label} | ${o.desc || ''} | ${o.reply || ''}`).join('\n');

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
                `\n-# ลองกดเลือกในเมนูตัวอย่างข้างล่างเพื่อทดสอบข้อความตอบกลับได้เลย` +
                (notice ? `\n${notice}` : ''),
            embeds: [buildEmbed(p)],
            components: [
                ...(preview ? [preview] : []),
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
        .setCustomId(`pe_m_opts:${id}`).setTitle('📋 ตัวเลือกในเมนู').addComponents(
            field('lines', '1 บรรทัด = 1 ตัวเลือก (สูงสุด 25)', P, optionsToText(panels[id].options), 4000,
                  '🛒 ชื่อ | คำอธิบายใต้ชื่อ | ข้อความที่ตอบกลับตอนกดเลือก'));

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
            if (!handled) await i.reply({ content: (o.reply || `เลือก ${o.label}`).replace(/\\n/g, '\n'), flags: EPH, allowedMentions: { parse: [] } });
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
            await i.followUp({ content: `🧪 **ทดสอบ:** ${(o?.reply || `เลือก ${o?.label}`).replace(/\\n/g, '\n')}`, flags: EPH, allowedMentions: { parse: [] } });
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
        const [action, id] = i.customId.split(':');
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
            const { options, errors } = parseOptions(get('lines'));
            if (!options.length) notes.push('⚠️ ต้องมีอย่างน้อย 1 ตัวเลือก — ใช้ของเดิมไว้');
            else p.options = options;
            notes.push(...errors.map(e => `⚠️ ${e}`));
            if (options.length) notes.push(`📋 ตั้งตัวเลือกแล้ว ${options.length} อัน`);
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

module.exports = { setupPanelEditor };
