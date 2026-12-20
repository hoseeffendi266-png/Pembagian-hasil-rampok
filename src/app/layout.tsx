import type { Metadata, Viewport } from "next";
import "@fontsource-variable/playfair-display";
import "@fontsource-variable/inter";
import "./globals.css";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: { default: "Bagi Rampokan", template: "%s · Bagi Rampokan" },
  description: "Manajemen heist FiveM: pembagian hasil, Treasury, inventory, dan saldo anggota.",
};

export const viewport: Viewport = {
  themeColor: "#0b0b0d",
  width: "device-width",
  initialScale: 1,
};

// Terapkan pilihan Reduce Motion sebelum halaman tampil agar tidak ada kedipan animasi
const LOGIN_THEME_INIT = `try{if(localStorage.getItem("rampokan:login-theme")==="dark")document.documentElement.dataset.loginTheme="dark"}catch(e){}`;
const MOTION_INIT = `try{if(localStorage.getItem("rampokan:motion")==="reduce")document.documentElement.dataset.motion="reduce"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_INIT + LOGIN_THEME_INIT }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
