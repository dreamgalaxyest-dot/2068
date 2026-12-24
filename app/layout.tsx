import type { Metadata, Viewport } from "next";
import { Chakra_Petch, Inter } from "next/font/google";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SpaceBackdrop } from "@/components/space-backdrop";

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
    default: "DreamGalaxyEST — Enter the Cosmic Arena",
    template: "%s · DreamGalaxyEST",
  },
  description:
    "DreamGalaxyEST is a competitive gaming arena: backed match purses, a seven-tier rank ladder, ranked matchmaking queues, and live tournament brackets.",
  applicationName: "DreamGalaxyEST",
  keywords: [
    "DreamGalaxyEST",
    "Cosmic Arena",
    "CloutBook",
    "competitive gaming",
    "tournaments",
    "matchmaking",
  ],
};

export const viewport: Viewport = {
  themeColor: "#05060d",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${chakraPetch.variable}`}>
      <body className="relative font-sans antialiased">
        <SpaceBackdrop />
        <div className="relative flex min-h-dvh flex-col">
          <SiteHeader />
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-6 md:py-8">{children}</main>
          <SiteFooter />
        </div>
      </body>
    </html>
  );
}
