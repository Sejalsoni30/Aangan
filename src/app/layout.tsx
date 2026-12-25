import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aangan — Family Voice Bridge",
  description:
    "Record short voice notes in any Indian language and turn them into calls that bring families closer.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FAF6EE",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-[#FAF6EE] text-[#1C1917] font-sans flex flex-col">
        {children}
      </body>
    </html>
  );
}
