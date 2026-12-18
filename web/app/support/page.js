"use client";

export default function SupportPage() {
  const invite = process.env.NEXT_PUBLIC_DISCORD_INVITE || "";
  const guildId = process.env.NEXT_PUBLIC_DISCORD_GUILD_ID || "";

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ซัพพอร์ต / Discord</h1>
          <div className="sub">ติดต่อทีมงาน SERVERBOOST ผ่าน Discord</div>
        </div>
      </div>

      <div className="card">
        <div className="card-title"><strong>เข้าร่วม Discord</strong></div>
        <p className="muted" style={{ lineHeight: 1.7 }}>
          หากมีคำถามเกี่ยวกับสินค้า ออเดอร์ หรือต้องการความช่วยเหลือ ทีมงานพร้อมดูแลใน Discord
        </p>
        {invite ? (
          <a className="btn" href={invite} target="_blank" rel="noopener noreferrer" style={{ width: "auto", minWidth: 180 }}>
            เข้าร่วม Discord →
          </a>
        ) : (
          <p className="muted">ยังไม่ได้ตั้งค่าลิงก์ Discord (NEXT_PUBLIC_DISCORD_INVITE)</p>
        )}
      </div>

      {guildId && (
        <div className="card">
          <div className="card-title"><strong>Discord Widget</strong></div>
          <iframe
            src={`https://discord.com/widget?id=${guildId}&theme=light`}
            width="100%"
            height="400"
            allowTransparency="true"
            frameBorder="0"
            sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
            title="Discord Widget"
          />
        </div>
      )}
    </>
  );
}
