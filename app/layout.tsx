import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Aurelle Nail Lounge", template: "%s | Aurelle Nail Lounge" },
  description: "Modern nail care, restorative pedicures, and expressive nail art.",
  icons: {
    icon: "/aurelle-favicon.png",
    shortcut: "/aurelle-favicon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
