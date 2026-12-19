import Link from "next/link";

export default function Footer() {
  const invite = process.env.NEXT_PUBLIC_DISCORD_INVITE || "";
  return (
    <footer className="site-footer">
      <div className="footer-grid">
        <div>
          <strong className="footer-brand">SERVERBOOST</strong>
          <p className="muted" style={{ margin: "6px 0 0", lineHeight: 1.7 }}>
            ร้านสินค้าดิจิทัลสำหรับ Discord — กรอบรูป เอฟเฟกต์โปรไฟล์ และบันเดิล
            <br />
            ชำระเงินได้บนเว็บ รับของผ่านบอท Discord
          </p>
        </div>
        <div>
          <div className="footer-title">ร้านค้า</div>
          <Link href="/shop">สินค้าทั้งหมด</Link>
          <Link href="/wishlist">รายการโปรด</Link>
          <Link href="/cart">ตะกร้าสินค้า</Link>
          <Link href="/coupons">คูปอง</Link>
        </div>
        <div>
          <div className="footer-title">บัญชี</div>
          <Link href="/">หน้าแรก</Link>
          <Link href="/orders">คำสั่งซื้อของฉัน</Link>
          <Link href="/reviews">รีวิวจากลูกค้า</Link>
          <Link href="/account">บัญชีของฉัน</Link>
        </div>
        <div>
          <div className="footer-title">ช่วยเหลือ</div>
          <Link href="/support">ซัพพอร์ต</Link>
          {invite ? (
            <a href={invite} target="_blank" rel="noopener noreferrer">
              Discord ของร้าน
            </a>
          ) : (
            <span className="muted">Discord ของร้าน (ติดต่อทีมงาน)</span>
          )}
          <Link href="/#faq">คำถามที่พบบ่อย</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} SERVERBOOST — สงวนลิขสิทธิ์</span>
        <span>ราคาเป็นบาทไทย · รับของผ่านบอท Discord</span>
      </div>
    </footer>
  );
}
