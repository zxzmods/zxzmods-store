"use client";

import React, { useState, useEffect, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { ArrowLeft, Globe } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { DevConsoleSkeleton } from "@/components/dev/DevConsoleSkeleton";
import { DevConsoleLogin } from "@/components/dev/DevConsoleLogin";
import { FinancialDashboardTab } from "@/components/dev/FinancialDashboardTab";

const ibmSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-zxz-sans",
  display: "swap",
});

const ibmMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-zxz-mono",
  display: "swap",
});

export default function AdminFinancialDashboardPage() {
  const { lang, setLang } = useLanguage();
  const [user, setUser] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [currency, setCurrency] = useState<"CRC" | "USD">("CRC");

  const checkSession = useCallback(async () => {
    try {
      const res = await fetch("/api/sys/auth/me");
      const data = await res.json();
      if (res.ok && data.authenticated && data.user) {
        setUser(data.user);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  if (loading) {
    return <DevConsoleSkeleton />;
  }

  if (!user) {
    return <DevConsoleLogin onSuccess={(authenticatedUser) => setUser(authenticatedUser)} />;
  }

  return (
    <div
      className={`${ibmSans.variable} ${ibmMono.variable} zxz-backdoor-root min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col`}
    >
      <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 lg:px-8 bg-white border-b border-[#E2E8F0] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/sys-control" className="zxz-btn-secondary !min-h-9 !px-3 !text-xs">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{lang === "es" ? "Backdoor" : "Backdoor"}</span>
          </Link>
          <Image
            src="/images/logo.png"
            alt="ZxZ Mods"
            width={92}
            height={26}
            className="h-6 w-auto object-contain"
            priority
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCurrency((c) => (c === "CRC" ? "USD" : "CRC"))}
            className="zxz-btn-secondary !min-h-9 !px-3 !text-xs font-mono"
          >
            {currency === "CRC" ? "₡ CRC" : "$ USD"}
          </button>
          <button
            type="button"
            onClick={() => setLang(lang === "es" ? "en" : "es")}
            className="zxz-btn-secondary !min-h-9 !px-3 !text-xs uppercase"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang}</span>
          </button>
        </div>
      </header>

      <main className="p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        <FinancialDashboardTab
          currency={currency}
          onToggleCurrency={() => setCurrency((c) => (c === "CRC" ? "USD" : "CRC"))}
          currentUser={user}
        />
      </main>
    </div>
  );
}
