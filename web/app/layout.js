import "./globals.css";
import Nav from "./nav";

export const metadata = {
  title: "SERVERBOOST Web",
  description: "ระบบจัดการร้าน SERVERBOOST (แยกจากบอท)",
};

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <body>
        <Nav />
        {children}
      </body>
    </html>
  );
}
