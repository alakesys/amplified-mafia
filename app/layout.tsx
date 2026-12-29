import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Header } from "@/components/Header";
import "./globals.css";

export const metadata: Metadata = { title: "Amplified Mafia", description: "Trust no one. Question everything." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#111318" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* set the theme before the first paint so light mode does not flash dark */}
        <script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem("am:theme")||"dark"}catch(e){}` }} />
      </head>
      <body>
        <Header />
        <main className="mx-auto max-w-3xl px-4 pb-16">{children}</main>
      </body>
    </html>
  );
}
