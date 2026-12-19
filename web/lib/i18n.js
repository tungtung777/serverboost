export const DICT = {
  th: {
    overview: "ภาพรวม",
    shop: "ร้านค้า",
    cart: "ตะกร้า",
    wishlist: "รายการโปรด",
    orders: "ออเดอร์",
    myOrders: "ออเดอร์ของฉัน",
    reviews: "รีวิวจาก Discord",
    account: "บัญชีของฉัน",
    support: "ซัพพอร์ต",
    searchPlaceholder: "ค้นหาชื่อสินค้า / คอลแลกชั่น / SKU (ไทย/English)",
  },
  en: {
    overview: "Overview",
    shop: "Shop",
    cart: "Cart",
    wishlist: "Wishlist",
    orders: "Orders",
    myOrders: "My Orders",
    reviews: "Discord Reviews",
    account: "My Account",
    support: "Support",
    searchPlaceholder: "Search product name / collection / SKU (Thai/English)",
  },
};

export function getLang() {
  if (typeof window === "undefined") return "th";
  return localStorage.getItem("sb_lang") || "th";
}

export function setLang(lang) {
  if (typeof window === "undefined") return;
  localStorage.setItem("sb_lang", lang);
  window.dispatchEvent(new Event("sb_lang_change"));
}