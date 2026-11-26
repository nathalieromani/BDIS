import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BDIS",
  description: "Business decision intelligence for managers",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
