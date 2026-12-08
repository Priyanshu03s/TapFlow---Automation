import type { Metadata } from "next";
import { Instrument_Serif, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const instrument = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://tapflow.bio";

export const metadata: Metadata = {
  metadataBase: new URL(appBaseUrl),
  title: {
    default: "TapFlow — Creator Storefronts, Native AutoDM & 0% Fee Payments",
    template: "%s | TapFlow",
  },
  description:
    "Launch your @handle storefront, automate WhatsApp, Instagram & Telegram DMs, and settle payments straight to Direct UPI or your own gateway at 0% platform fee.",
  openGraph: {
    siteName: "TapFlow",
    type: "website",
    title: "TapFlow — Creator Storefronts, Native AutoDM & 0% Fee Payments",
    description:
      "Launch your @handle storefront, automate WhatsApp, Instagram & Telegram DMs, and settle payments straight to Direct UPI or your own gateway at 0% platform fee.",
  },
  twitter: {
    card: "summary_large_image",
    title: "TapFlow — Creator Storefronts, Native AutoDM & 0% Fee Payments",
    description:
      "Launch your @handle storefront, automate WhatsApp, Instagram & Telegram DMs, and settle payments straight to Direct UPI or your own gateway at 0% platform fee.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${instrument.variable} ${jetbrains.variable}`}
    >
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased selection:bg-primary/15 selection:text-foreground">
        {children}
      </body>
    </html>
  );
}
