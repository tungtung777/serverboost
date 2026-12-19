"use client";

import { sellPrices } from "@/lib/product-badges";

const KEY = "sb_cart";

export function readCart() {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function writeCart(items) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
    window.dispatchEvent(new Event("sb_cart_change"));
  } catch {}
}

export function addToCart(product, qty = 1) {
  const cart = readCart();
  const idx = cart.findIndex((x) => x.id === product.id);
  if (idx >= 0) {
    cart[idx].qty = (cart[idx].qty || 1) + qty;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      price: sellPrices(product).main || 0,
      imageUrl: product.imageUrl || product.videoUrl || "",
      qty: qty > 0 ? qty : 1,
    });
  }
  writeCart(cart);
  return cart;
}

export function removeFromCart(id) {
  const cart = readCart().filter((x) => x.id !== id);
  writeCart(cart);
  return cart;
}

export function setQty(id, qty) {
  const cart = readCart().map((x) => (x.id === id ? { ...x, qty: Math.max(1, Number(qty) || 1) } : x));
  writeCart(cart);
  return cart;
}

export function clearCart() {
  writeCart([]);
}

export function cartCount(items) {
  return (items || []).reduce((a, b) => a + (Number(b.qty) || 0), 0);
}

export function cartTotal(items) {
  return (items || []).reduce((a, b) => a + (Number(b.price) || 0) * (Number(b.qty) || 0), 0);
}