'use strict';
/**
 * wallet.js — WalletStore: สมุดเครดิตลูกค้า (เก็บเป็นไฟล์ JSON)
 *
 * โครงสร้างไฟล์ (version 2):
 *   { version, wallets:{userId:ยอด}, txLog:[], usedRefs:{transRef:{...}},
 *     orders:{ref:{...}}, inflight:{id:{...}} }
 *
 * - เขียนไฟล์แบบ atomic (เขียน .tmp แล้ว rename) และเก็บ .bak ของรอบก่อนไว้
 * - ถ้าไฟล์เสีย จะลองกู้จาก .bak ก่อน ถ้ากู้ไม่ได้จะย้ายไฟล์เสียเป็น .corrupt-* แล้วโยน error
 *   (ไม่เขียนทับของเดิมเด็ดขาด)
 * - ทุกเมธอดถูกเรียกผ่าน withWalletLock ใน customerShop.js อยู่แล้ว จึงไม่ต้องล็อกซ้ำ
 *
 * เมธอดที่ customerShop.js ใช้:
 *   selfCheck, balance, credit, debitForOrder, patchOrder, settleOrder,
 *   beginInflight, patchInflight, endInflight, listInflight, listOrders
 *
 * เมธอดที่ robuxShop.js ใช้ (เก็บแยกใน debits ไม่ปนกับ orders ของระบบบูสต์ จึงไม่ถูกกู้/คืนเงินผิดตอนรีสตาร์ท):
 *   debitRef, getDebit, refundDebit, settleDebit
 */
const fs = require('fs');
const path = require('path');

const VERSION = 2;
const TXLOG_MAX = 5000;

const round2 = (n) => Math.round(Number(n) * 100) / 100;

function emptyState() {
  return { version: VERSION, wallets: {}, txLog: [], usedRefs: {}, orders: {}, inflight: {}, debits: {} };
}

function normalize(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('รูปแบบไฟล์ไม่ถูกต้อง');
  const s = emptyState();
  s.version = VERSION;
  for (const key of ['wallets', 'usedRefs', 'orders', 'inflight', 'debits']) {
    if (raw[key] !== undefined) {
      if (!raw[key] || typeof raw[key] !== 'object' || Array.isArray(raw[key])) throw new Error(`ฟิลด์ ${key} ไม่ถูกต้อง`);
      s[key] = raw[key];
    }
  }
  if (raw.txLog !== undefined) {
    if (!Array.isArray(raw.txLog)) throw new Error('ฟิลด์ txLog ไม่ถูกต้อง');
    s.txLog = raw.txLog;
  }
  for (const [uid, bal] of Object.entries(s.wallets)) {
    if (typeof bal !== 'number' || !Number.isFinite(bal)) throw new Error(`ยอดเครดิตของ ${uid} ไม่ถูกต้อง`);
  }
  return s;
}

class WalletStore {
  constructor(file) {
    this.file = path.resolve(file);
    this.state = null;
  }

  // ---------- ไฟล์ ----------
  _readFile(p) {
    return normalize(JSON.parse(fs.readFileSync(p, 'utf8')));
  }

  _load() {
    if (this.state) return this.state;
    const bak = `${this.file}.bak`;
    if (!fs.existsSync(this.file)) {
      if (fs.existsSync(bak)) {
        this.state = this._readFile(bak); // ไฟล์หลักหาย แต่มี backup
        console.error('[wallet] ไม่พบไฟล์หลัก กู้จาก .bak แล้ว');
      } else {
        this.state = emptyState();
        this._writeFile(this.state);
      }
      return this.state;
    }
    try {
      this.state = this._readFile(this.file);
    } catch (e) {
      // ไฟล์เสีย: เก็บไว้ตรวจ แล้วลองกู้จาก .bak
      const corrupt = `${this.file}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(this.file, corrupt);
      } catch {
        /* ignore */
      }
      if (fs.existsSync(bak)) {
        try {
          this.state = this._readFile(bak);
          this._writeFile(this.state);
          console.error(`[wallet] ไฟล์กระเป๋าเสีย (${e.message}) กู้จาก .bak แล้ว — ไฟล์เสียเก็บไว้ที่ ${corrupt}`);
          return this.state;
        } catch {
          /* ตกลงไป throw ด้านล่าง */
        }
      }
      throw new Error(`ไฟล์กระเป๋าเสียและกู้ไม่ได้ (${e.message}) — ไฟล์เดิมเก็บไว้ที่ ${corrupt}`);
    }
    return this.state;
  }

  _writeFile(state) {
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `.wallet-${process.pid}-${Date.now()}.tmp`);
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, JSON.stringify(state));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (fs.existsSync(this.file)) {
      try {
        fs.copyFileSync(this.file, `${this.file}.bak`);
      } catch {
        /* backup พลาดไม่ถึงกับต้องหยุด */
      }
    }
    fs.renameSync(tmp, this.file);
  }

  // แก้ไขบนสำเนา -> เขียนไฟล์ -> ค่อยสลับเข้าหน่วยความจำ (เขียนไม่สำเร็จ = ไม่เปลี่ยนอะไร)
  _mutate(fn) {
    const cur = this._load();
    const draft = structuredClone(cur);
    const result = fn(draft);
    if (draft.txLog.length > TXLOG_MAX) draft.txLog = draft.txLog.slice(-TXLOG_MAX);
    this._writeFile(draft);
    this.state = draft;
    return result;
  }

  _bal(state, uid) {
    return round2(state.wallets[String(uid)] || 0);
  }

  _log(state, entry) {
    state.txLog.push({ at: new Date().toISOString(), ...entry });
  }

  // ---------- ตรวจไฟล์ตอนเริ่มบอท ----------
  selfCheck() {
    this.state = null;
    this._load();
    return true;
  }

  // ---------- เครดิต ----------
  balance(uid) {
    return this._bal(this._load(), uid);
  }

  /**
   * เติมเครดิต คืนยอดคงเหลือใหม่
   * meta.transRef ซ้ำ -> โยน error code 'DUPLICATE_REF' (กันสลิป/ซองซ้ำ)
   */
  credit(uid, amount, meta = {}) {
    const amt = round2(amount);
    if (!Number.isFinite(amt) || amt <= 0) throw new Error('จำนวนเงินไม่ถูกต้อง');
    return this._mutate((s) => {
      const ref = meta.transRef ? String(meta.transRef) : null;
      if (ref && s.usedRefs[ref]) {
        const err = new Error(`รายการนี้ถูกใช้เติมเครดิตไปแล้ว (transRef: ${ref})`);
        err.code = 'DUPLICATE_REF';
        throw err;
      }
      const id = String(uid);
      const next = round2((s.wallets[id] || 0) + amt);
      s.wallets[id] = next;
      if (ref) s.usedRefs[ref] = { userId: id, amount: amt, at: new Date().toISOString() };
      this._log(s, { type: 'credit', userId: id, amount: amt, balance: next, ...meta });
      return next;
    });
  }

  // ---------- ออเดอร์ ----------
  /** หักเครดิตตอนสั่ง และจดออเดอร์ไว้ในสมุดทันที -> { ok, balance } */
  debitForOrder(uid, amount, ref, meta = {}) {
    const amt = round2(amount);
    if (!Number.isFinite(amt) || amt <= 0) throw new Error('ยอดที่หักไม่ถูกต้อง');
    return this._mutate((s) => {
      const id = String(uid);
      const bal = this._bal(s, id);
      if (bal < amt) return { ok: false, balance: bal };
      if (s.orders[ref]) throw new Error(`ออเดอร์ ${ref} มีอยู่แล้ว`);
      const next = round2(bal - amt);
      s.wallets[id] = next;
      s.orders[ref] = {
        ref,
        userId: id,
        charged: amt,
        qty: meta.qty,
        tier: meta.tier,
        server: meta.server,
        status: 'open',
        createdAt: new Date().toISOString(),
      };
      this._log(s, { type: 'debit', userId: id, amount: amt, balance: next, ref, ...meta });
      return { ok: true, balance: next };
    });
  }

  patchOrder(ref, patch) {
    return this._mutate((s) => {
      if (!s.orders[ref]) return false;
      s.orders[ref] = { ...s.orders[ref], ...patch, ref, userId: s.orders[ref].userId, charged: s.orders[ref].charged };
      return true;
    });
  }

  /**
   * ปิดออเดอร์ + คืนเครดิต (ถ้ามี) แบบ atomic
   * เรียกซ้ำปลอดภัย: ออเดอร์ที่ปิดไปแล้วจะได้ { settled:false } และไม่คืนซ้ำ
   */
  settleOrder(ref, refundAmount = 0, meta = {}) {
    return this._mutate((s) => {
      const order = s.orders[ref];
      if (!order) return { settled: false, refunded: 0, balance: null };
      const id = order.userId;
      let refund = round2(refundAmount || 0);
      if (!Number.isFinite(refund) || refund < 0) refund = 0;
      if (refund > order.charged) refund = order.charged; // ไม่คืนเกินที่หัก
      const next = round2((s.wallets[id] || 0) + refund);
      if (refund > 0) s.wallets[id] = next;
      delete s.orders[ref];
      this._log(s, {
        type: 'settle',
        userId: id,
        ref,
        charged: order.charged,
        refunded: refund,
        balance: next,
        reason: meta.reason,
      });
      return { settled: true, refunded: refund, balance: next };
    });
  }

  listOrders() {
    return Object.values(this._load().orders).map((o) => ({ ...o }));
  }

  // ---------- หักเครดิตแบบมีเลขอ้างอิง (ใช้กับออเดอร์ที่แอดมินทำมือ เช่น เติมโรบัค) ----------
  /**
   * หักเครดิต + จดรายการหักไว้ใน debits[ref] แบบ atomic -> { ok, balance, duplicate? }
   * ref เดิมที่เคยหักแล้วจะไม่หักซ้ำ (duplicate:true)
   */
  debitRef(uid, amount, ref, meta = {}) {
    const amt = round2(amount);
    if (!Number.isFinite(amt) || amt <= 0) throw new Error('ยอดที่หักไม่ถูกต้อง');
    if (!ref) throw new Error('ต้องมีเลขอ้างอิงการหัก');
    return this._mutate((s) => {
      const id = String(uid);
      if (s.debits[ref]) return { ok: true, duplicate: true, balance: this._bal(s, id) };
      const bal = this._bal(s, id);
      if (bal < amt) return { ok: false, balance: bal };
      const next = round2(bal - amt);
      s.wallets[id] = next;
      s.debits[ref] = { ref, userId: id, amount: amt, kind: meta.kind || null, at: new Date().toISOString() };
      this._log(s, { type: 'debit', userId: id, amount: amt, balance: next, ref, ...meta });
      return { ok: true, balance: next };
    });
  }

  getDebit(ref) {
    const d = this._load().debits[ref];
    return d ? { ...d } : null;
  }

  /** คืนเครดิตเต็มจำนวนที่หักไว้ตาม ref (เรียกซ้ำปลอดภัย: คืนได้ครั้งเดียว) */
  refundDebit(ref, meta = {}) {
    return this._mutate((s) => {
      const d = s.debits[ref];
      if (!d) return { refunded: false, amount: 0, userId: null, balance: null };
      const next = round2((s.wallets[d.userId] || 0) + d.amount);
      s.wallets[d.userId] = next;
      delete s.debits[ref];
      this._log(s, { type: 'refund', userId: d.userId, amount: d.amount, balance: next, ref, reason: meta.reason });
      return { refunded: true, amount: d.amount, userId: d.userId, balance: next };
    });
  }

  /** ปิดรายการหักว่าส่งมอบสำเร็จแล้ว (ไม่คืนเงิน) — เรียกซ้ำปลอดภัย */
  settleDebit(ref, meta = {}) {
    return this._mutate((s) => {
      const d = s.debits[ref];
      if (!d) return false;
      delete s.debits[ref];
      this._log(s, { type: 'debit_done', userId: d.userId, amount: d.amount, ref, ...meta });
      return true;
    });
  }

  // ---------- รายการเติมเครดิตที่ยังค้าง (รับซอง/ตรวจสลิป) ----------
  beginInflight(id, data = {}) {
    return this._mutate((s) => {
      s.inflight[id] = { ...data, id, status: data.status || 'started', startedAt: new Date().toISOString() };
      return true;
    });
  }

  patchInflight(id, patch) {
    return this._mutate((s) => {
      if (!s.inflight[id]) return false;
      s.inflight[id] = { ...s.inflight[id], ...patch, id };
      return true;
    });
  }

  endInflight(id) {
    return this._mutate((s) => {
      if (!s.inflight[id]) return false;
      delete s.inflight[id];
      return true;
    });
  }

  listInflight() {
    return Object.values(this._load().inflight).map((f) => ({ ...f }));
  }
}

module.exports = { WalletStore };
