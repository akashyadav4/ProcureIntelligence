import type { Metadata } from "next";
import { prismDescription } from "@/components/hero/prism-intro";
import "./globals.css";
import "./theme.css";
import "./landing.css";
import "@/components/landing/hero-picker.css";

export const metadata: Metadata = {
  title: "PRISM | Procurement planning",
  description: prismDescription,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
