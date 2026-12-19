import { json } from "@/lib/session";

export const dynamic = "force-dynamic";

const TOKEN = () => (process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN || "").trim();
const CHANNEL = () => (process.env.DISCORD_REVIEW_CHANNEL_ID || "1554881839745994883").trim();

export async function GET() {
  const token = TOKEN();
  const channelId = CHANNEL();
  if (!token) return json({ error: "ยังไม่ได้ตั้ง DISCORD_TOKEN" }, 500);
  try {
    const r = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages?limit=50`, {
      headers: { Authorization: `Bot ${token}` },
      cache: "no-store",
    });
    const data = await r.json();
    if (!r.ok) return json({ error: data?.message || "ดึงรีวิวไม่สำเร็จ" }, r.status);
    const msgs = Array.isArray(data) ? data : [];
    const rows = msgs
      .filter((m) => !m.author?.bot)
      .map((m) => ({
        id: m.id,
        author: m.author?.global_name || m.author?.username || "ผู้ใช้",
        authorId: m.author?.id,
        avatar: m.author?.avatar
          ? `https://cdn.discordapp.com/avatars/${m.author.id}/${m.author.avatar}.png?size=64`
          : null,
        content: m.content || "",
        attachments: (m.attachments || []).map((a) => ({ url: a.url, name: a.filename, type: a.content_type })),
        timestamp: m.timestamp,
        reactions: (m.reactions || []).map((rx) => ({ emoji: rx.emoji?.name, count: rx.count })),
      }));
    return json({ rows, channelId });
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
}