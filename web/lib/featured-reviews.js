import { sql } from "drizzle-orm";
import { getDb } from "@/db";

const TOKEN = () => (process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN || "").trim();
const CHANNEL = () => (process.env.DISCORD_REVIEW_CHANNEL_ID || "1554881839745994883").trim();

function fmtDate(v) {
  try {
    return new Date(v).toLocaleDateString("th-TH", { dateStyle: "medium" });
  } catch {
    return "";
  }
}

// ดึงรีวิวจากห้องรีวิว Discord (เหมือนหน้า /reviews) ถ้าดึงไม่ได้ให้ fallback เป็นรีวิวในฐานข้อมูล
export async function getFeaturedReviews(limit = 3) {
  const token = TOKEN();
  if (token) {
    try {
      const r = await fetch(`https://discord.com/api/v10/channels/${CHANNEL()}/messages?limit=50`, {
        headers: { Authorization: `Bot ${token}` },
        cache: "no-store",
      });
      if (r.ok) {
        const msgs = await r.json();
        const rows = (Array.isArray(msgs) ? msgs : [])
          .filter((m) => !m.author?.bot && String(m.content || "").trim())
          .slice(0, limit)
          .map((m) => ({
            id: m.id,
            author: m.author?.global_name || m.author?.username || "ลูกค้า",
            avatar: m.author?.avatar ? `https://cdn.discordapp.com/avatars/${m.author.id}/${m.author.avatar}.png?size=64` : null,
            content: String(m.content || "").trim(),
            date: fmtDate(m.timestamp),
            source: "discord",
          }));
        if (rows.length) return rows;
      }
    } catch {
      // ต่อไปดึงจากฐานข้อมูล
    }
  }

  try {
    const db = getDb();
    const res = await db.execute(sql`
      SELECT r.id, r.user_name, r.rating, r.comment, r.created_at, p.name AS product_name
      FROM reviews r
      LEFT JOIN products p ON p.id = r.product_id
      WHERE r.comment IS NOT NULL AND btrim(r.comment) <> ''
      ORDER BY r.created_at DESC
      LIMIT ${limit}
    `);
    const list = res?.rows || res || [];
    return list.map((x) => ({
      id: x.id,
      author: x.user_name || "ลูกค้า",
      avatar: null,
      content: String(x.comment || "").trim(),
      date: fmtDate(x.created_at),
      rating: Number(x.rating) || 0,
      productName: x.product_name || null,
      source: "web",
    }));
  } catch {
    return [];
  }
}
