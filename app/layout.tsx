import type { Metadata } from "next";
import { Chakra_Petch, Inter } from "next/font/google";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const chakraPetch = Chakra_Petch({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-chakra",
});

export const metadata: Metadata = {
  title: {
    default: "DreamGalaxyEST",
    template: "%s · DreamGalaxyEST",
  },
  description:
    "Competitive gaming, tournaments, and live entertainment on Dream Galaxy EST.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${chakraPetch.variable}`}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
