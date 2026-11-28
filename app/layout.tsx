import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Site Visit Copilot",
  description: "Capture and review a home energy survey.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
