import type { Metadata, Viewport } from "next";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Aangan — Family Voice Bridge",
    template: "%s · Aangan",
  },
  description:
    "Hear your family in your own language and know when to call. Built across 11 Indian languages on Sarvam AI.",
  applicationName: "Aangan",
  keywords: [
    "family voice notes",
    "Indian languages",
    "Sarvam AI",
    "voice bridge",
    "elder care",
  ],
  openGraph: {
    title: "Aangan — Hear your family. Know when to call.",
    description:
      "Short voice notes across 11 Indian languages, spoken in each listener's own tongue—turning quiet updates into one clear call today.",
    type: "website",
    locale: "en_IN",
    siteName: "Aangan",
  },
  twitter: {
    card: "summary",
    title: "Aangan — Family Voice Bridge",
    description:
      "Short voice notes across 11 Indian languages, spoken in each listener's own tongue.",
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Aangan",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FAF9F6",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-[#FAF9F6] text-[#141413] font-sans flex flex-col selection:bg-[#C84B24]/15 selection:text-[#141413]">
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
