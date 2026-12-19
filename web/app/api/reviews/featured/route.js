import { json } from "@/lib/session";
import { getFeaturedReviews } from "@/lib/featured-reviews";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 3, 1), 9);
  const rows = await getFeaturedReviews(limit);
  return json({ rows });
}
