import type { Metadata, Viewport } from "next";
import "@fontsource/hind/latin-400.css";
import "@fontsource/hind/latin-500.css";
import "@fontsource/hind/latin-600.css";
import "@fontsource/hind/latin-ext-400.css";
import "@fontsource/hind/latin-ext-600.css";
import "@fontsource-variable/baloo-2";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "Chatpat: scan, order, eat",
  description: "Table ordering for restaurants. Guests scan, order and pay from their phone.",
};
export const viewport: Viewport = { themeColor: "#ffb200", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
