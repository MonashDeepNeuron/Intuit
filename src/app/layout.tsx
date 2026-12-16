import type { Metadata, Viewport } from "next";
import { hand, ui } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tutor canvas",
  description: "Learn anything by talking and writing on a shared page.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9eaee" },
    { media: "(prefers-color-scheme: dark)", color: "#25272c" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${ui.variable} ${hand.variable}`}>
      <body>{children}</body>
    </html>
  );
}
