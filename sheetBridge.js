'use strict';
/**
 * sheetBridge.js — สะพานเชื่อมร้านเกม (uidShop.js / robuxShop.js) กับระบบซิงค์ชีตของ index.js
 *
 * index.js เป็นตัวเริ่มระบบ therefore ตั้งตัวส่งข้อมูลเข้าชีตไว้ที่นี่ตอนบูต (setGameOrderSync)
 * ร้านเกมเรียก syncGameOrder() แล้วรอผลก่อนลบห้อง ticket — ถ้าซิงค์ไม่ผ่าน ห้องจะเปิดค้างไว้
 */
let handler = null;

/** index.js เรียกตอนบูต เพื่อฝากฟังก์ชันส่งออเดอร์เกมเข้าชีต */
function setGameOrderSync(fn) {
  handler = typeof fn === 'function' ? fn : null;
}

/** คืน { ok, msg } — ok=true แปลว่าส่งเข้าชีตสำเร็จแล้ว ปิดห้อง ticket ได้ */
async function syncGameOrder(info = {}) {
  if (!handler) return { ok: false, msg: 'ยังไม่ได้เชื่อมระบบซิงค์ชีต (index.js ยังไม่เริ่ม)' };
  try {
    const r = await handler(info);
    return r && typeof r === 'object' ? r : { ok: false, msg: 'ระบบซิงค์ชีตตอบกลับไม่ถูกต้อง' };
  } catch (err) {
    return { ok: false, msg: (err && err.message) || 'ซิงค์ชีตไม่สำเร็จ' };
  }
}

module.exports = { setGameOrderSync, syncGameOrder };
