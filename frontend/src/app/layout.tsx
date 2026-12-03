import React, { Suspense } from "react";
import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { PlatformProvider } from "@/services/platformStore";
import { AppShell } from "@/components/AppShell";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Call Force AI — Super-Admin Control Plane",
  description:
    "Staff operations, billing, AI voice agents, and outbound campaign management console for Call Force AI.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ToastProvider>
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-xs text-slate-500">
                  Loading Call Force AI Console...
                </div>
              }
            >
              <PlatformProvider>
                <AppShell>{children}</AppShell>
              </PlatformProvider>
            </Suspense>
        </ToastProvider>
      </body>
    </html>
  );
}
