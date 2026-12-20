import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Figtree, IBM_Plex_Sans_Arabic } from "next/font/google";
import "@fortawesome/fontawesome-free/css/all.min.css";
import "@/styles/ds-tokens.css";
import "./globals.css";

// Fonts per 08-DESIGN rule 2: Figtree for Latin text, IBM Plex Sans Arabic (the prototype's Arabic font) for [lang="ar"].
const figtree = Figtree({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-figtree",
});
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-arabic",
});

export const metadata: Metadata = {
  title: "Mohla",
  description: "Post-signature contract intelligence",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${figtree.variable} ${plexArabic.variable}`}>
      <body>{children}</body>
    </html>
  );
}
