"use client";

const KEY = "sb_wishlist";

export function readWishlist() {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}
export function writeWishlist(items) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
    window.dispatchEvent(new Event("sb_wishlist_change"));
  } catch {}
}
export function toggleWishlist(product) {
  const list = readWishlist();
  const idx = list.findIndex((x) => x.id === product.id);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else {
    list.push({ id: product.id, name: product.name, price: Number(product.price) || 0, imageUrl: product.imageUrl || product.videoUrl || "", collection: product.collection || "" });
  }
  writeWishlist(list);
  return list;
}
export function isWishlisted(id) {
  return readWishlist().some((x) => x.id === id);
}
export function removeFromWishlist(id) {
  const list = readWishlist().filter((x) => x.id !== id);
  writeWishlist(list);
  return list;
}
export function wishlistCount(items) {
  return (items || []).length;
}