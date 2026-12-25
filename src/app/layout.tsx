import type { Metadata } from "next";
import Script from "next/script";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import { SessionSync } from "@/components/session-sync";
import "./globals.css";
import "./command-center.css";

export const metadata: Metadata = {
  title: "PapaFlow — Workflow automation for B2B teams",
  description:
    "PapaFlow is a visual workflow automation platform: build on a canvas or with AI, connect 8 native apps and HTTP, run durable workflows with human approvals, and inspect every step.",
};

const themeInit = `try{var t=localStorage.getItem('pf_theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <Script id="pf-theme-init" strategy="beforeInteractive">
          {themeInit}
        </Script>
        <SessionSync />
        {children}
      </body>
    </html>
  );
}
