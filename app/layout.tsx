import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "10Reps | Team Workspace",
  description: "Your team, in sync. Tasks, deliverables, attendance, time off and daily reports.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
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
