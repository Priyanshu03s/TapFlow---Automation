import type { Metadata } from "next";
import Script from "next/script";
import {
  DM_Sans,
  Instrument_Serif,
  JetBrains_Mono,
  Kalam,
  Lora,
  Oswald,
  Patrick_Hand,
  Playfair_Display,
  Plus_Jakarta_Sans,
  Poppins,
  Roboto_Slab,
  Space_Grotesk,
} from "next/font/google";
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

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-dm-sans",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const oswald = Oswald({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-oswald",
  display: "swap",
});

const lora = Lora({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-lora",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-playfair",
  display: "swap",
});

const robotoSlab = Roboto_Slab({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-roboto-slab",
  display: "swap",
});

const kalam = Kalam({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-kalam",
  display: "swap",
});

const patrickHand = Patrick_Hand({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-patrick-hand",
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

const HYDRATION_EXT_GUARD_SCRIPT = `(function(){try{var c=function(){var e=document.querySelectorAll('[fdprocessedid]');for(var i=0;i<e.length;i++)e[i].removeAttribute('fdprocessedid');};c();var o=new MutationObserver(function(m){for(var i=0;i<m.length;i++){if(m[i].target&&m[i].target.removeAttribute)m[i].target.removeAttribute('fdprocessedid');}});o.observe(document.documentElement,{attributes:true,attributeFilter:['fdprocessedid'],subtree:true});setTimeout(function(){o.disconnect();},4000);}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const fontVars = [
    jakarta.variable,
    instrument.variable,
    jetbrains.variable,
    poppins.variable,
    dmSans.variable,
    spaceGrotesk.variable,
    oswald.variable,
    lora.variable,
    playfair.variable,
    robotoSlab.variable,
    kalam.variable,
    patrickHand.variable,
  ].join(" ");

  return (
    <html lang="en" className={fontVars} suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-dvh bg-background font-sans text-foreground antialiased selection:bg-primary/15 selection:text-foreground"
      >
        <Script id="tapflow-ext-hydration-guard" strategy="beforeInteractive">
          {HYDRATION_EXT_GUARD_SCRIPT}
        </Script>
        {children}
      </body>
    </html>
  );
}
