import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth";
import { AppShell } from "@/components/nav";
import "./globals.css";

// Type is Inter for text and JetBrains Mono for figures and code. They are not downloaded (the build would call Google Fonts):
// a computer that has them uses them, any other uses its own system fonts (see globals.css).

export const metadata: Metadata = {
  title: "Procurement Intelligence",
  description: "Evidence-backed procurement planning from World Bank project history",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
