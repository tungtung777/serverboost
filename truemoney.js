'use strict';
/**
 * truemoney.js — รับซองของขวัญ (อังเปา) TrueMoney Wallet
 * ใช้ API https://gift.truemoney.com/campaign/vouchers/{code}/redeem
 * ส่ง JSON body: { mobile: "0xxxxxxxxx", voucher_hash: "{code}" }
 */

const GIFT_URL_RE = /gift\.truemoney\.com\/campaign\/?\?v=([A-Za-z0-9]+)/i;
const VOUCHER_CODE_RE = /^[A-Za-z0-9]{10,60}$/;
const REDEEM_TIMEOUT_MS = 30_000;

/** ส่ง POST ผ่าน curl (สำรองเมื่อ fetch ของ Node โดน Cloudflare ตอบหน้า HTML 403) */
function curlPost(url, payload, headers) {
  const { execFile } = require('child_process');
  const args = ['-sS', '--max-time', '30', '-X', 'POST', url];
  for (const [k, v] of Object.entries(headers)) args.push('-H', `${k}: ${v}`);
  args.push('--data-binary', JSON.stringify(payload), '-w', '\n__HTTP_STATUS__%{http_code}');
  const opts = { timeout: 35_000, maxBuffer: 1024 * 1024, windowsHide: true, encoding: 'utf8' };
  const bins = process.platform === 'win32' ? ['curl', 'C:\\Windows\\System32\\curl.exe'] : ['curl'];
  const run = (i) => new Promise((resolve, reject) => {
    execFile(bins[i], args, opts, (err, stdout) => {
      if (err) {
        if ((err.code === 'ENOENT' || !stdout) && i + 1 < bins.length) return resolve(run(i + 1));
        return reject(err);
      }
      const out = String(stdout || '');
      const m = out.match(/\n__HTTP_STATUS__(\d{3})\s*$/);
      resolve({ status: m ? Number(m[1]) : 0, text: m ? out.slice(0, m.index) : out });
    });
  });
  return run(0);
}

/**
 * ดึงโค้ดซองจากลิงก์
 * @param {string} input — ลิงก์หรือโค้ดซอง
 * @returns {string|null}
 */
function extractVoucherCode(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();

  // ลองจับจาก URL
  const m = trimmed.match(GIFT_URL_RE);
  if (m) return m[1];

  // ลองใช้เป็นโค้ดตรง ๆ
  if (VOUCHER_CODE_RE.test(trimmed)) return trimmed;

  return null;
}

/**
 * รับซองของขวัญ TrueMoney
 * @param {object} opts
 * @param {string} opts.code — โค้ดซอง
 * @param {string} opts.phone — เบอร์โทรร้านที่จะรับเงิน
 * @returns {Promise<{ amount: number, ownerName: string }>}
 * @throws {Error} — .uncertain = true ถ้าไม่แน่ใจว่าเงินเข้าหรือยัง
 */
async function redeemVoucher({ code, phone }) {
  if (!code) throw new Error('ไม่มีโค้ดซอง');
  if (!phone) throw new Error('ยังไม่ได้ตั้งค่าเบอร์ TrueMoney ร้าน (BOOST_TRUEMONEY_NUMBER)');

  const url = `https://gift.truemoney.com/campaign/vouchers/${encodeURIComponent(code)}/redeem`;

  const payload = { mobile: phone, voucher_hash: code };
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain, */*',
    // TrueMoney (Cloudflare) บล็อกคำขอที่ไม่มี header แบบเบราว์เซอร์ -> HTTP 403
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Origin: 'https://gift.truemoney.com',
    Referer: `https://gift.truemoney.com/campaign/?v=${encodeURIComponent(code)}`,
    'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8',
  };

  let status = 0;
  let raw = '';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REDEEM_TIMEOUT_MS),
    });
    status = res.status;
    raw = await res.text();
  } catch (err) {
    const uncertain = new Error(`เชื่อมต่อ TrueMoney ไม่สำเร็จ (${err.message})`);
    uncertain.uncertain = true;
    throw uncertain;
  }

  let body = null;
  try { body = JSON.parse(raw); } catch { body = null; }

  // Node fetch โดน Cloudflare ตอบหน้า HTML 403/429 → ลองส่งผ่าน curl (ได้ JSON ปกติ)
  if (!body && (status === 403 || status === 429)) {
    try {
      const c = await curlPost(url, payload, headers);
      if (c.status) { status = c.status; raw = c.text; }
      try { body = JSON.parse(raw); } catch { body = null; }
    } catch (err) {
      console.error('[truemoney] ส่งผ่าน curl ไม่สำเร็จ:', err.message);
    }
  }

  if (!body) {
    // 403/429 = โดน Cloudflare/ระบบกันบอทตัดก่อนถึงตัวซอง -> ไม่มีการรับซอง ไม่ถูกตัดเงินแน่นอน
    if (status === 403 || status === 429) {
      const blocked = new Error(`TrueMoney บล็อกคำขอจากเซิร์ฟเวอร์บอท (HTTP ${status}) ซองยังไม่ถูกรับ ลองใหม่อีกครั้งหรือติดต่อแอดมิน`);
      blocked.blocked = true;
      blocked.httpStatus = status;
      throw blocked;
    }
    const uncertain = new Error(`TrueMoney ตอบกลับไม่เป็น JSON (HTTP ${status})`);
    uncertain.uncertain = true;
    throw uncertain;
  }

  // สำเร็จ
  if (status >= 200 && status < 300 && body.status && body.status.code === 'SUCCESS') {
    const data = body.data || {};
    const voucher = data.my_ticket || data.voucher || data;
    const amount =
      typeof voucher.amount_baht === 'string'
        ? parseFloat(voucher.amount_baht)
        : typeof voucher.amount_baht === 'number'
          ? voucher.amount_baht
          : typeof voucher.redeemed_amount_baht === 'string'
            ? parseFloat(voucher.redeemed_amount_baht)
            : null;
    if (amount == null || !Number.isFinite(amount) || amount <= 0) {
      const uncertain = new Error('รับซองสำเร็จแต่ไม่ทราบจำนวนเงิน — ติดต่อแอดมิน');
      uncertain.uncertain = true;
      throw uncertain;
    }
    const ownerName = voucher.owner_name || voucher.full_name || 'ไม่ทราบ';
    return { amount, ownerName };
  }

  // ล้มเหลว — ดู status code จาก API
  const statusCode = body.status ? body.status.code : null;
  const statusMsg = body.status ? body.status.message : null;

  // กรณีที่แน่ใจว่าไม่ถูกตัดเงิน
  const knownFail = [
    'VOUCHER_OUT_OF_STOCK',
    'VOUCHER_EXPIRED',
    'VOUCHER_ALREADY_REDEEMED',
    'VOUCHER_NOT_FOUND',
    'INVALID_INPUT',
    'TARGET_USER_NOT_FOUND',
    'TARGET_USER_REDEEMED',
    'CANNOT_GET_OWN_VOUCHER',
  ];
  if (knownFail.includes(statusCode)) {
    const msgs = {
      VOUCHER_OUT_OF_STOCK: 'ซองนี้ถูกรับไปหมดแล้ว',
      VOUCHER_EXPIRED: 'ซองนี้หมดอายุแล้ว',
      VOUCHER_ALREADY_REDEEMED: 'ซองนี้ถูกรับไปแล้ว',
      VOUCHER_NOT_FOUND: 'ไม่พบซองนี้ — ตรวจสอบลิงก์อีกครั้ง',
      INVALID_INPUT: 'ข้อมูลไม่ถูกต้อง',
      TARGET_USER_NOT_FOUND: 'ไม่พบหมายเลข TrueMoney ของร้าน',
      TARGET_USER_REDEEMED: 'เบอร์ของร้านรับซองนี้ไม่ได้ หรือเคยรับซองนี้แล้ว',
      CANNOT_GET_OWN_VOUCHER: 'ไม่สามารถรับซองของตัวเองได้',
    };
    throw new Error(msgs[statusCode] || statusMsg || statusCode);
  }

  // กรณีอื่น — ไม่แน่ใจ
  const uncertain = new Error(statusMsg || `TrueMoney ตอบ HTTP ${status}: ${statusCode || 'unknown'}`);
  uncertain.uncertain = true;
  throw uncertain;
}

module.exports = { redeemVoucher, extractVoucherCode };
