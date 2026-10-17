import type { Metadata } from "next";
import { Geist, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "vietnamese"], variable: "--font-inter" });
const geist = Geist({ subsets: ["latin", "vietnamese"], variable: "--font-geist" });

export const metadata: Metadata = {
  title: "Smart Checkout — Phân tích",
  description: "Phân tích dữ liệu quầy tự thanh toán RFID từ Neon PostgreSQL + TimescaleDB",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" data-theme="light" data-accent="green" className={`${inter.variable} ${geist.variable} h-full antialiased`}>
      <body className="min-h-full">
        <a className="skip-link" href="#main">
          Chuyển tới nội dung chính
        </a>
        {children}
      </body>
    </html>
  );
}
