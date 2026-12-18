import "./globals.css";
import Shell from "./nav";

export const metadata = {
  title: "SERVERBOOST — Control Center",
  description: "ระบบจัดการร้าน SERVERBOOST สำหรับแอดมินและลูกค้า",
};

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
