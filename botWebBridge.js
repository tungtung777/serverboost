// บอท ↔ เว็บ (job queue)
// บอทคอยขอยกงานจากเว็บผ่าน HTTP (POST /api/bot/claim) แล้วสั่งงานในดิสคอร์ด
// แล้วแจ้งผลกลับ (POST /api/bot/complete) — ไม่ต้องใช้ไลบรารีเพิ่ม ใช้ fetch ของ Node เอง
const POLL_MS = 3000;

function setupWebBridge({ baseUrl, apiKey, handlers = {}, log = console.log } = {}) {
    const base = String(baseUrl || '').trim().replace(/\/+$/, '');
    const key = String(apiKey || '').trim();
    if (!base || !key) {
        console.log('[web-bridge] ปิดใช้งาน: ยังไม่ได้ตั้ง WEB_BASE_URL หรือ BOT_API_KEY ใน .env');
        return null;
    }

    let stopped = false;
    let busy = false;
    let lastWarnAt = 0;
    const headers = { 'content-type': 'application/json', 'x-bot-key': key };

    async function tick() {
        if (busy || stopped) return;
        busy = true;
        let job = null;
        try {
            const r = await fetch(`${base}/api/bot/claim`, {
                method: 'POST', headers, signal: AbortSignal.timeout(15000),
            });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            job = (await r.json()).job || null;
        } catch (e) {
            if (Date.now() - lastWarnAt > 60000) {
                lastWarnAt = Date.now();
                console.error('[web-bridge] ของานจากเว็บไม่สำเร็จ:', e.message);
            }
            busy = false;
            return;
        }
        if (!job) { busy = false; return; }

        const shortId = String(job.id).slice(0, 8);
        let status = 'done';
        let result = null;
        let error = null;
        try {
            const fn = handlers[job.type];
            if (!fn) throw new Error(`ไม่มีตัวจัดการงานประเภท ${job.type}`);
            result = await fn(job.payload || {});
            log(`[web-bridge] งาน ${job.type} (${shortId}) สำเร็จ`);
        } catch (e) {
            status = 'failed';
            error = e?.message || String(e);
            console.error(`[web-bridge] งาน ${job.type} (${shortId}) ล้มเหลว:`, error);
        }
        try {
            await fetch(`${base}/api/bot/complete`, {
                method: 'POST', headers,
                body: JSON.stringify({ id: job.id, status, result, error }),
                signal: AbortSignal.timeout(15000),
            });
        } catch (e) {
            console.error('[web-bridge] แจ้งผลงานกลับเว็บไม่สำเร็จ:', e.message);
        }
        busy = false;
    }

    const timer = setInterval(tick, POLL_MS);
    if (timer.unref) timer.unref();
    setTimeout(tick, 1500);
    console.log(`[web-bridge] เริ่มทำงาน → ${base} (ตรวจคิวทุก ${POLL_MS / 1000} วิ)`);
    return {
        stop() { stopped = true; clearInterval(timer); },
        tick,
    };
}

module.exports = { setupWebBridge };
