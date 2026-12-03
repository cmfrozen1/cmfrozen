import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Noto_Sans_Thai } from "next/font/google";
import "@fortawesome/fontawesome-free/css/all.min.css";
import "sweetalert2/dist/sweetalert2.min.css";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import { SimulationProvider } from "@/context/SimulationContext";
import AppShell from "@/components/AppShell";

const notoSansThai = Noto_Sans_Thai({
  variable: "--font-noto-thai",
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PhishGuard TH | ระบบทดสอบ Phishing Simulation และ Security Awareness",
  description:
    "แพลตฟอร์มจำลองอีเมลหลอกลวงเพื่อวัดระดับความตระหนักรู้และฝึกอบรมความปลอดภัยไซเบอร์สำหรับองค์กร รองรับมาตรฐาน ISO 27001 และ NIST CSF",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      className={`${notoSansThai.variable} ${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <AuthProvider>
          <SimulationProvider>
            <AppShell>{children}</AppShell>
          </SimulationProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
