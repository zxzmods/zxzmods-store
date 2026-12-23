"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Lock, Eye, EyeOff, Globe, ShieldAlert, ArrowRight, KeyRound } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

interface DevConsoleLoginProps {
  onSuccess: (user: {
    id: string;
    email: string;
    role: "MASTER" | "STAFF";
    displayName: string | null;
    permissions: Record<string, boolean>;
  }) => void;
}

export function DevConsoleLogin({ onSuccess }: DevConsoleLoginProps) {
  const { t, lang, setLang } = useLanguage();
  const isEs = lang === "es";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockSeconds, setLockSeconds] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || loading) return;

    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/sys/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.retryAfterSeconds) {
          setLockSeconds(data.retryAfterSeconds);
        }
        setErrorMsg(data.message || t.devAuthTerminalLocked);
        setLoading(false);
        return;
      }

      onSuccess(data.user);
    } catch (err) {
      console.error("Login network error:", err);
      setErrorMsg(
        isEs
          ? "Error de conexión. No se pudo conectar con el sistema."
          : "Connection error. Could not connect to the system."
      );
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md zxz-card zxz-stage-enter overflow-hidden shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
        {/* Header */}
        <div className="px-6 pt-6 pb-5 border-b border-[#E2E8F0] flex items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center shrink-0 px-1.5">
              <Image
                src="/images/logo.png"
                alt="ZxZ Mods"
                width={72}
                height={24}
                className="h-5 w-auto object-contain"
                priority
              />
            </div>
            <div className="min-w-0">
              <span className="font-bold text-[#0F172A] text-base tracking-tight block truncate">
                ZxZ Control Hub
              </span>
              <span className="text-xs text-[#64748B] block truncate">
                {isEs ? "Acceso exclusivo personal autorizado" : "Authorized personnel access only"}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLang(isEs ? "en" : "es")}
            className="zxz-btn-secondary !min-h-[36px] !px-3 !py-1.5 shrink-0"
            aria-label={isEs ? "Switch to English" : "Cambiar a Español"}
          >
            <Globe className="w-3.5 h-3.5 text-[#64748B]" />
            <span className="uppercase font-bold text-[11px]">{lang}</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 bg-white">
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-[#0F172A]">
              {isEs ? "Bienvenido de nuevo" : "Welcome Back"}
            </h1>
            <p className="text-xs text-[#64748B]">
              {isEs
                ? "Ingresa tus credenciales corporativas para acceder al Backdoor."
                : "Sign in with your corporate credentials to access the Backdoor."}
            </p>
          </div>

          {/* Error Banner */}
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 text-[#991B1B] mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <span className="font-bold block">
                  {isEs ? "Error de autenticación" : "Authentication error"}
                </span>
                <p className="leading-relaxed break-words">{errorMsg}</p>
                {lockSeconds ? (
                  <p className="text-[#0F172A] font-mono tabular-nums font-semibold mt-1">
                    {isEs ? "Tiempo de espera:" : "Cooldown:"} {lockSeconds}s
                  </p>
                ) : null}
              </div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="zxz-label">{t.devAuthEmail}</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@zxzmods.com"
                required
                disabled={loading}
                autoComplete="email"
                className="zxz-input min-h-[44px]"
              />
            </div>

            <div>
              <label className="zxz-label flex items-center justify-between">
                <span>{t.devAuthPasskey}</span>
                <Lock className="w-3.5 h-3.5 text-[#64748B]" />
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  disabled={loading}
                  autoComplete="current-password"
                  className="zxz-input min-h-[44px] pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={
                    showPassword
                      ? isEs
                        ? "Ocultar contraseña"
                        : "Hide password"
                      : isEs
                      ? "Mostrar contraseña"
                      : "Show password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={loading}
                className="zxz-btn-primary w-full min-h-[44px] text-sm"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/25 border-t-white rounded-full animate-spin" />
                    <span>{t.devAuthAuthenticating}</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>{t.devAuthLoginBtn}</span>
                    <ArrowRight className="w-4 h-4 ml-0.5" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Footer Status */}
          <div className="pt-4 border-t border-[#E2E8F0] flex items-center justify-between text-[11px] text-[#64748B]">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#059669]" />
              {t.devAuthSecuredConnection}
            </span>
            <span className="font-semibold text-[#0F172A]">ZxZ Mods Backdoor</span>
          </div>
        </div>
      </div>
    </div>
  );
}
