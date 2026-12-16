// รัน: node build-frames.js [shop.json] → ได้ frames.json (ไฟล์เล็ก ให้บอทโหลดแทนไฟล์ร้านเต็ม ๆ)
const fs = require('fs');
const src = process.argv[2] || 'shop.json';
const shop = JSON.parse(fs.readFileSync(src, 'utf-8'));

// ชนิดสินค้า อ่านจาก summary ของสินค้า (ภาษาไทยตามที่ Discord ส่งมา)
const KIND_BY_SUMMARY = [
    [/สัญลักษณ์ประจำตัว/, 'ของตกแต่งสัญลักษณ์ประจำตัว', true],
    [/เอฟเฟกต์นี้เมื่อผู้อื่นดูโปรไฟล์/, 'เอฟเฟกต์โปรไฟล์', false],
    [/ชื่อของคุณโดดเด่น/, 'ป้ายชื่อ', false],
];

const THB = (prices) => prices?.country_prices?.prices?.find(p => p.currency === 'thb');
const out = [];
for (const col of shop.collections) {
    for (const p of col.products) {
        for (const s of p.skus) {
            const none = THB(s.prices?.['0']);
            if (!none) continue;                               // ไม่มีราคาบาท (เช่น Orbs) ข้าม
            const nitro = THB(s.prices?.['4']) || none;
            let kind = s.type === 4 ? 'บันเดิล' : 'สินค้า', canThumb = false;
            for (const [re, label, thumb] of KIND_BY_SUMMARY)
                if (re.test(p.summary || '')) { kind = label; canThumb = thumb; break; }
            const asset = s.tenant_metadata?.collectibles?.item?.asset;
            out.push({
                sku: s.id,
                name: p.name,
                collection: col.name,
                kind,
                price: Math.round(none.amount / 10 ** none.exponent),        // ราคา Discord ไม่มี Nitro (บาท)
                priceNitro: Math.round(nitro.amount / 10 ** nitro.exponent), // ราคา Discord มี Nitro (บาท)
                thumb: canThumb && asset
                    ? `https://cdn.discordapp.com/avatar-decoration-presets/${asset}.png?size=240&passthrough=false`
                    : null,
            });
        }
    }
}
fs.writeFileSync('frames.json', JSON.stringify(out));
console.log(`✅ ${out.length} รายการ จาก ${shop.collections.length} คอลเลกชัน → frames.json (${(fs.statSync('frames.json').size / 1024).toFixed(0)} KB)`);
