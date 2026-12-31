"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useLanguage } from "@/context/LanguageContext";
import {
  DollarSign,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Zap,
  Clock,
  Server,
  ArrowRight,
  ArrowUpDown,
  Settings2,
  Info,
  Check,
  Copy,
  X,
  Scale,
  Box,
  Truck,
  Calculator,
  Calendar,
  Database,
  TrendingDown,
  TrendingUp,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

interface ProviderDiagnostic {
  name: string;
  url: string;
  status: "ONLINE" | "OFFLINE" | "ERROR";
  sellRate?: number;
  buyRate?: number;
  date?: string;
  latencyMs: number;
  error?: string;
}

export interface ShippingRatesConfig {
  ratePerLbUSD: number;
  ratePerCubicFootUSD: number;
  ratePerLbCRC: number;
  ratePerCubicFootCRC: number;
  updatedAt?: string | null;
}

interface HistoricalRatePoint {
  date: string;
  buyRate: number;
  sellRate: number;
}

interface ExchangeRateHistoryPayload {
  days: number;
  points: HistoricalRatePoint[];
  minSell: number;
  maxSell: number;
  avgSell: number;
  changeAmount: number;
  changePercent: number;
}

interface ExchangeRateData {
  rate: number;
  buyRate: number;
  currency: string;
  baseCurrency: string;
  source: string;
  date: string;
  override: boolean;
  cached?: boolean;
  isFallback?: boolean;
  updatedAt: string;
  notes?: string;
  lastSyncAt?: string;
  diagnostics?: ProviderDiagnostic[];
  shippingRates?: ShippingRatesConfig;
  history?: ExchangeRateHistoryPayload;
  retainedDaysCount?: number;
}

interface ExchangeRateTabProps {
  userRole?: "MASTER" | "STAFF";
}

// Smooth cubic ease-out animated number hook (750ms, respects prefers-reduced-motion)
function useAnimatedRate(target: number, durationMs = 750): number {
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    if (!Number.isFinite(target) || target <= 0) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      prevRef.current = target;
      setDisplay(target);
      return;
    }

    const startVal = prevRef.current || target;
    if (Math.abs(startVal - target) < 0.005) {
      setDisplay(target);
      prevRef.current = target;
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + (target - startVal) * eased;
      setDisplay(next);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = target;
        setDisplay(target);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

// Catmull-Rom -> Cubic Bezier SVG path builder
function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return "";
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  if (coords.length === 2) {
    return `M ${coords[0].x} ${coords[0].y} L ${coords[1].x} ${coords[1].y}`;
  }
  let d = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(
      2
    )}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function formatShortDateLabel(dateStr: string, isEs: boolean): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
  const monthsEs = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const monthsEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthLabel = isEs ? monthsEs[m - 1] : monthsEn[m - 1];
  return `${String(d).padStart(2, "0")} ${monthLabel} ${y}`;
}

function formatAxisDateLabel(dateStr: string, isEs: boolean): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
  const monthsEs = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const monthsEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${isEs ? monthsEs[m - 1] : monthsEn[m - 1]}`;
}

// Blueprint Layout-Matching Skeleton (lg:col-span-5 + lg:col-span-7, 1 col on mobile/tablet)
function ExchangeRateSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="zxz-skeleton h-3.5 w-32 rounded-md" />
          <div className="zxz-skeleton h-7 w-52 rounded-xl" />
          <div className="zxz-skeleton h-4 w-80 max-w-full rounded-md" />
        </div>
        <div className="zxz-skeleton h-10 w-full sm:w-36 rounded-xl" />
      </div>

      <div className="zxz-skeleton h-11 w-full max-w-md rounded-xl" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="zxz-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="zxz-skeleton h-4 w-36" />
              <div className="zxz-skeleton h-6 w-28 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="zxz-skeleton h-20 rounded-xl" />
              <div className="zxz-skeleton h-20 rounded-xl" />
            </div>
            <div className="zxz-skeleton h-10 rounded-xl" />
          </div>

          <div className="zxz-card p-5 space-y-4">
            <div className="zxz-skeleton h-4 w-44" />
            <div className="zxz-skeleton h-14 rounded-xl" />
            <div className="flex justify-center">
              <div className="zxz-skeleton w-11 h-11 rounded-full" />
            </div>
            <div className="zxz-skeleton h-28 rounded-2xl" />
          </div>
        </div>

        <div className="lg:col-span-7 zxz-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div className="zxz-skeleton h-5 w-48" />
            <div className="zxz-skeleton h-9 w-36 rounded-xl" />
          </div>
          <div className="zxz-skeleton h-64 w-full rounded-xl" />
          <div className="grid grid-cols-3 gap-3">
            <div className="zxz-skeleton h-16 rounded-xl" />
            <div className="zxz-skeleton h-16 rounded-xl" />
            <div className="zxz-skeleton h-16 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ExchangeRateTab({ userRole = "MASTER" }: ExchangeRateTabProps) {
  const { t, lang } = useLanguage();
  const isEs = lang === "es";

  const [data, setData] = useState<ExchangeRateData | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  // Sub-tab switcher: Blueprint USD Exchange Rate vs Freight Rates (lb & ft³)
  const [activeSubTab, setActiveSubTab] = useState<"EXCHANGE_USD" | "SHIPPING_RATES">("EXCHANGE_USD");

  // Blueprint Converter & Official Rate Card States
  const [calcRateMode, setCalcRateMode] = useState<"SELL" | "BUY" | "CUSTOM">("SELL");
  const [customCalcRate, setCustomCalcRate] = useState<string>("");
  const [direction, setDirection] = useState<"USD_TO_CRC" | "CRC_TO_USD">("USD_TO_CRC");
  const [amountText, setAmountText] = useState<string>("100");
  const [copiedMode, setCopiedMode] = useState<null | "FORMATTED" | "PLAIN">(null);
  const [popKey, setPopKey] = useState(0);
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const customRateInputRef = useRef<HTMLInputElement | null>(null);

  // Blueprint Chart States (7D | 14D | 30D)
  const [historyDays, setHistoryDays] = useState<7 | 14 | 30>(14);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const svgContainerRef = useRef<HTMLDivElement | null>(null);

  // Dollar Price Retention Verifier (lookup any payment/expense/income date)
  const [lookupDate, setLookupDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [lookupResult, setLookupResult] = useState<{
    date: string;
    buyRate: number;
    sellRate: number;
    source: string;
    retained: boolean;
    isFallback: boolean;
    loading: boolean;
  } | null>(null);

  // Existing Backdoor Controls: System Override (AUTO / MANUAL) + Diagnostics
  const [showSystemControls, setShowSystemControls] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [mode, setMode] = useState<"AUTO" | "MANUAL">("AUTO");
  const [formRate, setFormRate] = useState<string>("");
  const [formBuyRate, setFormBuyRate] = useState<string>("");
  const [formNotes, setFormNotes] = useState<string>("");

  // Shipping Rates Form states (preserved 100%)
  const [currencyLb, setCurrencyLb] = useState<"USD" | "CRC">("USD");
  const [currencyCuFt, setCurrencyCuFt] = useState<"USD" | "CRC">("USD");
  const [formLbRate, setFormLbRate] = useState<string>("4.50");
  const [formCuFtRate, setFormCuFtRate] = useState<string>("15.00");
  const [savingShipping, setSavingShipping] = useState<boolean>(false);
  const [simWeight, setSimWeight] = useState<string>("10");
  const [simVolume, setSimVolume] = useState<string>("2");

  const fetchData = useCallback(
    async (opts?: {
      withDiagnostics?: boolean;
      forceFresh?: boolean;
      days?: 7 | 14 | 30;
      silentHistory?: boolean;
    }) => {
      const withDiagnostics = opts?.withDiagnostics ?? false;
      const forceFresh = opts?.forceFresh ?? false;
      const days = opts?.days ?? historyDays;
      if (opts?.silentHistory) setHistoryLoading(true);
      try {
        const params = new URLSearchParams({
          includeHistory: "1",
          days: String(days),
        });
        if (forceFresh) params.set("refresh", "1");
        if (withDiagnostics) params.set("diagnostics", "true");

        const res = await fetch(`/api/exchange-rate?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          setData(json.data);
          setMode(json.data.override ? "MANUAL" : "AUTO");
          setFormRate(json.data.rate.toString());
          setFormBuyRate(json.data.buyRate.toString());
          setFormNotes(json.data.notes || "");
          setCustomCalcRate((prev) => (prev ? prev : json.data.rate.toFixed(2)));

          if (json.data.shippingRates) {
            setFormLbRate(
              currencyLb === "USD"
                ? json.data.shippingRates.ratePerLbUSD.toString()
                : (
                    json.data.shippingRates.ratePerLbCRC ||
                    Math.round(json.data.shippingRates.ratePerLbUSD * json.data.rate)
                  ).toString()
            );
            setFormCuFtRate(
              currencyCuFt === "USD"
                ? json.data.shippingRates.ratePerCubicFootUSD.toString()
                : (
                    json.data.shippingRates.ratePerCubicFootCRC ||
                    Math.round(json.data.shippingRates.ratePerCubicFootUSD * json.data.rate)
                  ).toString()
            );
          }
        }
      } catch (err) {
        console.error("Error fetching exchange rate data:", err);
        setFeedback({
          type: "error",
          message: isEs
            ? "No se pudo consultar el tipo de cambio en este momento."
            : "Failed to fetch exchange rate data.",
        });
      } finally {
        setLoading(false);
        setHistoryLoading(false);
      }
    },
    [historyDays, currencyLb, currencyCuFt, isEs]
  );

  useEffect(() => {
    fetchData({ withDiagnostics: false, forceFresh: false, days: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Historical date lookup for Dollar Price Retention preview
  useEffect(() => {
    if (!lookupDate || !/^\d{4}-\d{2}-\d{2}$/.test(lookupDate)) return;
    let cancelled = false;
    setLookupResult((prev) => ({
      date: lookupDate,
      buyRate: prev?.buyRate || data?.buyRate || 450,
      sellRate: prev?.sellRate || data?.rate || 455,
      source: prev?.source || "BCCR",
      retained: prev?.retained ?? false,
      isFallback: false,
      loading: true,
    }));
    fetch(`/api/exchange-rate?date=${encodeURIComponent(lookupDate)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.success && json?.sellRate) {
          setLookupResult({
            date: json.date || lookupDate,
            buyRate: Number(json.buyRate || json.sellRate - 4),
            sellRate: Number(json.sellRate),
            source: json.source || "BCCR",
            retained: Boolean(json.retained),
            isFallback: Boolean(json.isFallback),
            loading: false,
          });
        } else {
          setLookupResult(null);
        }
      })
      .catch(() => {
        if (!cancelled) setLookupResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [lookupDate, data?.rate, data?.buyRate]);

  const handleChangeHistoryDays = async (nextDays: 7 | 14 | 30) => {
    if (nextDays === historyDays) return;
    setHistoryDays(nextDays);
    setHoveredIdx(null);
    await fetchData({ days: nextDays, silentHistory: true });
  };

  const handleHeaderRefresh = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      await fetchData({
        withDiagnostics: showDiagnostics,
        forceFresh: true,
        days: historyDays,
      });
      setFeedback({
        type: "success",
        message: isEs
          ? "Tipo de cambio e histórico actualizados correctamente."
          : "Exchange rate and history refreshed successfully.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncLive = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/exchange-rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_live" }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        await fetchData({ withDiagnostics: showDiagnostics, days: historyDays });
        setFeedback({
          type: "success",
          message: isEs
            ? `Sincronización en vivo exitosa con el BCCR: ₡${json.data.rate}`
            : `Successfully synced live with BCCR: ₡${json.data.rate}`,
        });
      } else {
        setFeedback({
          type: "error",
          message:
            json.error ||
            (isEs ? "Error al sincronizar con el BCCR." : "Failed to sync with BCCR."),
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        message:
          err?.message ||
          (isEs ? "Error de red al sincronizar." : "Network error during sync."),
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveManual = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parsedRate = parseFloat(formRate);
    if (isNaN(parsedRate) || parsedRate < 300 || parsedRate > 1500) {
      setFeedback({
        type: "error",
        message: isEs
          ? "El valor de venta debe ser un número válido entre 300 y 1500 colones."
          : "Sell rate must be a valid number between 300 and 1500 colones.",
      });
      return;
    }

    const parsedBuy = formBuyRate ? parseFloat(formBuyRate) : undefined;
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/exchange-rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          override: true,
          rate: parsedRate,
          buyRate: parsedBuy,
          notes: formNotes.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setData((prev) => ({ ...(prev || {}), ...json.data }));
        setMode("MANUAL");
        setFeedback({
          type: "success",
          message: isEs
            ? `Valor manual del dólar guardado correctamente (₡${json.data.rate}).`
            : `Manual USD rate successfully saved (₡${json.data.rate}).`,
        });
      } else {
        setFeedback({
          type: "error",
          message: json.error || (isEs ? "Error al guardar el valor." : "Failed to save rate."),
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        message:
          err?.message ||
          (isEs ? "Error de red al guardar." : "Network error while saving."),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreAuto = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/exchange-rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_live" }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        await fetchData({ withDiagnostics: showDiagnostics, days: historyDays });
        setMode("AUTO");
        setFeedback({
          type: "success",
          message: isEs
            ? `Modo automático BCCR restablecido exitosamente (₡${json.data.rate}).`
            : `Automatic BCCR mode successfully restored (₡${json.data.rate}).`,
        });
      } else {
        setFeedback({
          type: "error",
          message:
            json.error ||
            (isEs ? "Error al restablecer modo automático." : "Failed to restore auto mode."),
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || (isEs ? "Error de conexión." : "Connection error."),
      });
    } finally {
      setSaving(false);
    }
  };

  // Freight Rates Helpers (100% preserved)
  const handleToggleCurrencyLb = (newCurrency: "USD" | "CRC") => {
    if (newCurrency === currencyLb) return;
    const activeRate = data?.rate || 515;
    const currentVal = parseFloat(formLbRate) || 0;
    if (newCurrency === "CRC") {
      setFormLbRate(Math.round(currentVal * activeRate).toString());
    } else {
      setFormLbRate(Number((currentVal / activeRate).toFixed(2)).toString());
    }
    setCurrencyLb(newCurrency);
  };

  const handleToggleCurrencyCuFt = (newCurrency: "USD" | "CRC") => {
    if (newCurrency === currencyCuFt) return;
    const activeRate = data?.rate || 515;
    const currentVal = parseFloat(formCuFtRate) || 0;
    if (newCurrency === "CRC") {
      setFormCuFtRate(Math.round(currentVal * activeRate).toString());
    } else {
      setFormCuFtRate(Number((currentVal / activeRate).toFixed(2)).toString());
    }
    setCurrencyCuFt(newCurrency);
  };

  const handleSaveShippingRates = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const valLb = parseFloat(formLbRate);
    const valCuFt = parseFloat(formCuFtRate);
    if (isNaN(valLb) || valLb <= 0 || isNaN(valCuFt) || valCuFt <= 0) {
      setFeedback({
        type: "error",
        message: isEs
          ? "Por favor ingresa valores válidos mayores a cero para libra y pie cúbico."
          : "Please enter valid values greater than zero for pound and cubic foot.",
      });
      return;
    }

    setSavingShipping(true);
    setFeedback(null);
    try {
      const payloadBody = {
        action: "update_shipping_rates",
        ...(currencyLb === "USD" ? { ratePerLbUSD: valLb } : { ratePerLbCRC: valLb }),
        ...(currencyCuFt === "USD"
          ? { ratePerCubicFootUSD: valCuFt }
          : { ratePerCubicFootCRC: valCuFt }),
      };

      const res = await fetch("/api/exchange-rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadBody),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setData((prev) => ({ ...(prev || {}), ...json.data }));
        setFeedback({
          type: "success",
          message: t.backdoorShippingRatesSaveSuccess,
        });
      } else {
        setFeedback({
          type: "error",
          message:
            json.error ||
            (isEs ? "Error al guardar tarifas de flete." : "Failed to save freight rates."),
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || (isEs ? "Error de conexión." : "Connection error."),
      });
    } finally {
      setSavingShipping(false);
    }
  };

  // Blueprint input sanitizer (comma -> dot, numeric + single dot)
  const handleAmountChange = (raw: string) => {
    let cleaned = raw.replace(/,/g, ".").replace(/[^0-9.]/g, "");
    const firstDot = cleaned.indexOf(".");
    if (firstDot !== -1) {
      cleaned =
        cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "");
    }
    setAmountText(cleaned);
  };

  const handleSelectCalcMode = (next: "SELL" | "BUY" | "CUSTOM") => {
    setCalcRateMode(next);
    setPopKey((k) => k + 1);
    if (next === "CUSTOM") {
      if (!customCalcRate && data?.rate) {
        setCustomCalcRate(data.rate.toFixed(2));
      }
      setTimeout(() => customRateInputRef.current?.focus(), 40);
    }
  };

  const handleSwapDirection = () => {
    setDirection((d) => (d === "USD_TO_CRC" ? "CRC_TO_USD" : "USD_TO_CRC"));
    setPopKey((k) => k + 1);
    setTimeout(() => amountInputRef.current?.focus(), 30);
  };

  // Copy helper with HTTP LAN fallback
  const copyToClipboard = async (text: string, modeType: "FORMATTED" | "PLAIN") => {
    let ok = false;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {}
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {}
    }
    if (ok) {
      setCopiedMode(modeType);
      setTimeout(() => setCopiedMode((prev) => (prev === modeType ? null : prev)), 2000);
    }
  };

  const officialSell = data?.rate ?? 455.21;
  const officialBuy = data?.buyRate ?? Number((officialSell - 4).toFixed(2));
  const animatedSell = useAnimatedRate(officialSell, 750);
  const animatedBuy = useAnimatedRate(officialBuy, 750);

  const activeCalcRate = useMemo(() => {
    if (calcRateMode === "BUY") return officialBuy;
    if (calcRateMode === "CUSTOM") {
      const parsed = parseFloat(customCalcRate);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return officialSell;
  }, [calcRateMode, officialSell, officialBuy, customCalcRate]);

  const numericAmount = parseFloat(amountText) || 0;
  const convertedValue = useMemo(() => {
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || activeCalcRate <= 0) return 0;
    return direction === "USD_TO_CRC"
      ? numericAmount * activeCalcRate
      : numericAmount / activeCalcRate;
  }, [numericAmount, activeCalcRate, direction]);

  const formattedResult = useMemo(() => {
    const targetCurrency = direction === "USD_TO_CRC" ? "CRC" : "USD";
    try {
      return new Intl.NumberFormat("es-CR", {
        style: "currency",
        currency: targetCurrency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(convertedValue);
    } catch {
      return `${targetCurrency === "CRC" ? "₡" : "$"}${convertedValue.toFixed(2)}`;
    }
  }, [convertedValue, direction]);

  const plainNumberResult = convertedValue.toFixed(2);

  // Blueprint SVG Chart Geometry (Catmull-Rom smooth curves + 18% dynamic Y padding)
  const history = data?.history;
  const chartModel = useMemo(() => {
    const points = history?.points || [];
    const W = 680;
    const H = 260;
    const padL = 58;
    const padR = 18;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    if (points.length === 0) {
      return {
        W,
        H,
        padL,
        padR,
        padT,
        padB,
        plotW,
        plotH,
        sellCoords: [],
        buyCoords: [],
        sellPath: "",
        buyPath: "",
        areaPath: "",
        yTicks: [] as Array<{ y: number; value: number }>,
        xTickIndices: [] as number[],
        points,
      };
    }

    const allVals = points.flatMap((p) => [p.sellRate, p.buyRate]);
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    const span = Math.max(1.2, rawMax - rawMin);
    const yMin = rawMin - span * 0.18;
    const yMax = rawMax + span * 0.18;
    const ySpan = Math.max(0.5, yMax - yMin);

    const xOf = (idx: number) =>
      points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW;
    const yOf = (val: number) => padT + (1 - (val - yMin) / ySpan) * plotH;

    const sellCoords = points.map((p, i) => ({ x: xOf(i), y: yOf(p.sellRate) }));
    const buyCoords = points.map((p, i) => ({ x: xOf(i), y: yOf(p.buyRate) }));
    const sellPath = buildSmoothPath(sellCoords);
    const buyPath = buildSmoothPath(buyCoords);
    const baseY = padT + plotH;
    const areaPath =
      sellCoords.length > 0
        ? `${sellPath} L ${sellCoords[sellCoords.length - 1].x.toFixed(2)} ${baseY} L ${sellCoords[0].x.toFixed(2)} ${baseY} Z`
        : "";

    const tickCount = 4;
    const yTicks = Array.from({ length: tickCount }, (_, i) => {
      const frac = i / (tickCount - 1);
      const val = yMax - frac * ySpan;
      return { y: padT + frac * plotH, value: val };
    });

    const xTickIndices: number[] = [];
    if (points.length <= 5) {
      for (let i = 0; i < points.length; i++) xTickIndices.push(i);
    } else {
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        xTickIndices.push(Math.round((s / steps) * (points.length - 1)));
      }
    }

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      sellCoords,
      buyCoords,
      sellPath,
      buyPath,
      areaPath,
      yTicks,
      xTickIndices: Array.from(new Set(xTickIndices)),
      points,
    };
  }, [history]);

  const handleChartPointer = (clientX: number) => {
    const el = svgContainerRef.current;
    if (!el || chartModel.points.length === 0) return;
    const rect = el.getBoundingClientRect();
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * chartModel.W;
    const frac = Math.min(
      1,
      Math.max(0, (relX - chartModel.padL) / Math.max(1, chartModel.plotW))
    );
    const idx = Math.round(frac * (chartModel.points.length - 1));
    setHoveredIdx(idx);
  };

  if (loading && !data) {
    return <ExchangeRateSkeleton />;
  }

  const isManual = data?.override === true;
  const activeRate = officialSell;
  const activeLbUSD = data?.shippingRates?.ratePerLbUSD ?? 4.5;
  const activeCuFtUSD = data?.shippingRates?.ratePerCubicFootUSD ?? 15.0;
  const simWeightNum = Math.max(0, parseFloat(simWeight) || 0);
  const simVolumeNum = Math.max(0, parseFloat(simVolume) || 0);
  const simWeightCostUSD = Number((simWeightNum * activeLbUSD).toFixed(2));
  const simWeightCostCRC = Math.round(simWeightCostUSD * activeRate);
  const simVolumeCostUSD = Number((simVolumeNum * activeCuFtUSD).toFixed(2));
  const simVolumeCostCRC = Math.round(simVolumeCostUSD * activeRate);

  const changeAmt = history?.changeAmount ?? 0;
  const changePct = history?.changePercent ?? 0;
  const isRateDown = changeAmt <= 0;

  return (
    <div className="space-y-5 zxz-stage-enter">
      {/* =====================================================================
          HEADER (Blueprint 3.1 + ZxZ Backdoor Design System)
         ===================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B]">
            <DollarSign className="w-3 h-3 text-[#C02030]" />
            <span>
              {activeSubTab === "EXCHANGE_USD"
                ? isEs
                  ? "Administración • Finanzas BCCR"
                  : "Administration • BCCR FX"
                : isEs
                ? "Administración • Logística USA–CR"
                : "Administration • USA–CR Freight"}
            </span>
          </span>
          <h1 className="text-[20px] sm:text-[24px] font-bold tracking-[-0.02em] text-[#0F172A] mt-0.5">
            {activeSubTab === "EXCHANGE_USD"
              ? isEs
                ? "Tipo de Cambio"
                : "Exchange Rate"
              : t.backdoorShippingRatesTitle}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5 max-w-2xl">
            {activeSubTab === "EXCHANGE_USD"
              ? isEs
                ? "Conversor rápido de Dólares (USD) y Colones (CRC), evolución oficial BCCR y retención diaria para gastos e ingresos."
                : "Fast USD ↔ CRC converter, official BCCR daily evolution, and automatic daily dollar retention for expenses & income."
              : t.backdoorShippingRatesSubtitle}
          </p>
        </div>

        {activeSubTab === "EXCHANGE_USD" && (
          <button
            type="button"
            onClick={handleHeaderRefresh}
            disabled={syncing || saving}
            className="zxz-btn-secondary w-full sm:w-auto !h-10 !px-4 !text-xs shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            <span>
              {syncing
                ? isEs
                  ? "Actualizando..."
                  : "Refreshing..."
                : isEs
                ? "Actualizar"
                : "Refresh"}
            </span>
          </button>
        )}
      </div>

      {/* Sub-Tab Switcher: USD Exchange Rate vs Freight Rates (lb & ft³) */}
      <div className="inline-flex items-center p-1 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] w-full sm:w-auto">
        <button
          type="button"
          onClick={() => setActiveSubTab("EXCHANGE_USD")}
          className={`flex-1 sm:flex-none px-4 h-9 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
            activeSubTab === "EXCHANGE_USD"
              ? "bg-[#0F172A] text-white shadow-2xs"
              : "text-[#475569] hover:text-[#0F172A]"
          }`}
        >
          <DollarSign className="w-3.5 h-3.5" />
          <span>{t.backdoorExchangeRateSubTabUSD}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab("SHIPPING_RATES")}
          className={`flex-1 sm:flex-none px-4 h-9 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
            activeSubTab === "SHIPPING_RATES"
              ? "bg-[#0F172A] text-white shadow-2xs"
              : "text-[#475569] hover:text-[#0F172A]"
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>{t.backdoorExchangeRateSubTabShipping}</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === "success"
              ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
              : "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* =====================================================================
          TAB 1: TIPO DE CAMBIO (BLUEPRINT 12-COLUMN EXECUTIVE SPLIT)
         ===================================================================== */}
      {activeSubTab === "EXCHANGE_USD" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
            {/* LEFT COLUMN (5 cols): Official Rate Card + Bidirectional Converter Card */}
            <div className="lg:col-span-5 flex flex-col gap-4 sm:gap-5">
              {/* CARD 1: TASA OFICIAL DEL DÍA */}
              <div className="zxz-card p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A]">
                    {isEs ? "Tasa Oficial del Día" : "Official Daily Rate"}
                  </span>

                  {isManual ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C02030]" />
                      {isEs ? "Manual fijo" : "Manual override"}
                    </span>
                  ) : data?.isFallback ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
                      {isEs ? "Respaldo local" : "Local fallback"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
                      {isEs ? "Actualizado hoy" : "Updated today"}
                    </span>
                  )}
                </div>

                {/* Strict Order: VENTA left (default), COMPRA right — both clickable */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleSelectCalcMode("SELL")}
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                      calcRateMode === "SELL"
                        ? "bg-white border-[#C02030] border-l-[3px] ring-2 ring-[#C02030]/12 shadow-2xs"
                        : "bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#CBD5E1]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          calcRateMode === "SELL" ? "text-[#C02030]" : "text-[#64748B]"
                        }`}
                      >
                        {isEs ? "VENTA *" : "SELL *"}
                      </span>
                      {calcRateMode === "SELL" && (
                        <span className="w-2 h-2 rounded-full bg-[#C02030]" />
                      )}
                    </div>
                    <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#0F172A] mt-1">
                      ₡{animatedSell.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectCalcMode("BUY")}
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                      calcRateMode === "BUY"
                        ? "bg-white border-[#0284C7] border-l-[3px] ring-2 ring-[#0284C7]/12 shadow-2xs"
                        : "bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#CBD5E1]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          calcRateMode === "BUY" ? "text-[#0284C7]" : "text-[#64748B]"
                        }`}
                      >
                        {isEs ? "COMPRA" : "BUY"}
                      </span>
                      {calcRateMode === "BUY" && (
                        <span className="w-2 h-2 rounded-full bg-[#0284C7]" />
                      )}
                    </div>
                    <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#0F172A] mt-1">
                      ₡{animatedBuy.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </button>
                </div>

                {/* Applied Date + 3-Way Segmented Mode Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                    <span className="font-medium">
                      {isEs ? "Tasa aplicada en conversor" : "Applied converter rate"}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#334155]">
                      {data?.date ? formatShortDateLabel(data.date, isEs) : "—"}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0]">
                    {(
                      [
                        { id: "SELL", es: "Venta", en: "Sell" },
                        { id: "BUY", es: "Compra", en: "Buy" },
                        { id: "CUSTOM", es: "Personalizado", en: "Custom" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectCalcMode(opt.id)}
                        className={`h-8 rounded-lg text-xs font-bold transition cursor-pointer ${
                          calcRateMode === opt.id
                            ? "bg-[#0F172A] text-white shadow-2xs"
                            : "text-[#475569] hover:text-[#0F172A]"
                        }`}
                      >
                        {isEs ? opt.es : opt.en}
                      </button>
                    ))}
                  </div>

                  {calcRateMode === "CUSTOM" && (
                    <div className="pt-1">
                      <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                        {isEs
                          ? "Tasa personalizada para cálculo rápido (₡):"
                          : "Custom quick-calculation rate (₡):"}
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-base text-[#64748B]">
                          ₡
                        </span>
                        <input
                          ref={customRateInputRef}
                          type="text"
                          inputMode="decimal"
                          value={customCalcRate}
                          onChange={(e) => {
                            const cleaned = e.target.value
                              .replace(/,/g, ".")
                              .replace(/[^0-9.]/g, "");
                            setCustomCalcRate(cleaned);
                          }}
                          placeholder={officialSell.toFixed(2)}
                          className="w-full h-11 pl-8 pr-4 rounded-xl bg-white border border-[#CBD5E1] font-mono tabular-nums text-[16px] font-bold text-[#0F172A] focus:outline-none focus:border-[#C02030] focus:ring-2 focus:ring-[#C02030]/15 transition"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* CARD 2: CONVERSOR BIDIRECCIONAL RÁPIDO (USD ↔ CRC) */}
              <div className="zxz-card p-4 sm:p-5 space-y-4 flex-1 flex flex-col justify-between">
                {/* Origin Input Block */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#0F172A] text-white">
                        {direction === "USD_TO_CRC" ? "USD" : "CRC"}
                      </span>
                      <span className="text-xs font-bold text-[#0F172A]">
                        {direction === "USD_TO_CRC"
                          ? isEs
                            ? "Dólares (USD)"
                            : "US Dollars (USD)"
                          : isEs
                          ? "Colones (CRC)"
                          : "Colones (CRC)"}
                      </span>
                    </div>

                    {amountText.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAmountText("");
                          amountInputRef.current?.focus();
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] transition cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{isEs ? "Limpiar" : "Clear"}</span>
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-mono font-bold text-xl text-[#64748B] select-none">
                      {direction === "USD_TO_CRC" ? "$" : "₡"}
                    </span>
                    <input
                      ref={amountInputRef}
                      type="text"
                      inputMode="decimal"
                      value={amountText}
                      onChange={(e) => handleAmountChange(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-14 pl-10 pr-4 rounded-xl bg-white border border-[#CBD5E1] font-mono tabular-nums text-[22px] sm:text-[26px] font-bold text-[#0F172A] placeholder:text-[#CBD5E1] focus:outline-none focus:border-[#C02030] focus:ring-2 focus:ring-[#C02030]/15 transition"
                    />
                  </div>
                </div>

                {/* Central Swap Divider (w-11 h-11 circular obsidian button) */}
                <div className="relative flex items-center justify-center py-0.5">
                  <div className="w-full border-t border-[#E2E8F0]" />
                  <button
                    type="button"
                    onClick={handleSwapDirection}
                    aria-label={isEs ? "Invertir monedas" : "Swap currencies"}
                    title={isEs ? "Invertir USD ↔ CRC" : "Swap USD ↔ CRC"}
                    className="absolute w-11 h-11 rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-white flex items-center justify-center shadow-sm active:scale-95 transition cursor-pointer"
                  >
                    <ArrowUpDown className="w-4 h-4" />
                  </button>
                </div>

                {/* Result Block */}
                <div
                  key={popKey}
                  className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#C02030] text-white">
                        {direction === "USD_TO_CRC" ? "CRC" : "USD"}
                      </span>
                      <span className="text-xs font-bold text-[#0F172A]">
                        {direction === "USD_TO_CRC"
                          ? isEs
                            ? "Colones (CRC)"
                            : "Colones (CRC)"
                          : isEs
                          ? "Dólares (USD)"
                          : "US Dollars (USD)"}
                      </span>
                    </div>

                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-semibold bg-white border border-[#E2E8F0] text-[#334155]">
                      1 USD = ₡{activeCalcRate.toFixed(2)}
                    </span>
                  </div>

                  <div className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-[#0F172A] break-all tracking-tight">
                    {formattedResult}
                  </div>

                  {/* Two Copy Buttons: Stacked full-width on mobile, inline on desktop */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(formattedResult, "FORMATTED")}
                      className={`h-11 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer flex-1 ${
                        copiedMode === "FORMATTED"
                          ? "bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]"
                          : "zxz-btn-primary"
                      }`}
                    >
                      {copiedMode === "FORMATTED" ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>{isEs ? "¡Copiado!" : "Copied!"}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>{isEs ? "Copiar resultado" : "Copy result"}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => copyToClipboard(plainNumberResult, "PLAIN")}
                      className={`h-11 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer sm:w-auto ${
                        copiedMode === "PLAIN"
                          ? "bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]"
                          : "zxz-btn-secondary"
                      }`}
                    >
                      {copiedMode === "PLAIN" ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>{isEs ? "¡Copiado!" : "Copied!"}</span>
                        </>
                      ) : (
                        <span>{isEs ? "Solo número" : "Number only"}</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN (7 cols): GRÁFICA DE EVOLUCIÓN DIARIA DEL DÓLAR */}
            <div className="lg:col-span-7">
              <div className="zxz-card p-4 sm:p-5 h-full flex flex-col justify-between gap-4">
                {/* Chart Top Row: Title + Range Selector (7D | 14D | 30D) */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
                        {isEs ? "Evolución Diaria del Dólar" : "Daily USD Evolution"}
                      </h2>
                      <p className="text-[11px] text-[#64748B]">
                        {isEs
                          ? "Histórico oficial retenido diariamente en base de datos (BCCR)"
                          : "Official BCCR history retained daily in database"}
                      </p>
                    </div>

                    <div className="inline-flex items-center p-1 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] self-start sm:self-auto">
                      {([7, 14, 30] as const).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => handleChangeHistoryDays(d)}
                          className={`px-3 h-7 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                            historyDays === d
                              ? "bg-[#0F172A] text-white shadow-2xs"
                              : "text-[#475569] hover:text-[#0F172A]"
                          }`}
                        >
                          {d}D
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Legend + Period Variation Badge */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-4">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#334155]">
                        <span className="w-4 h-0.5 bg-[#C02030] rounded-full inline-block" />
                        <span>{isEs ? "Venta" : "Sell"}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#334155]">
                        <span className="w-4 border-t-2 border-dashed border-[#0284C7] inline-block" />
                        <span>{isEs ? "Compra" : "Buy"}</span>
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-bold border ${
                        isRateDown
                          ? "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]"
                          : "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
                      }`}
                    >
                      {isRateDown ? (
                        <TrendingDown className="w-3 h-3" />
                      ) : (
                        <TrendingUp className="w-3 h-3" />
                      )}
                      <span>
                        {changeAmt >= 0 ? "+" : ""}
                        {changeAmt.toFixed(2)} ({changePct >= 0 ? "+" : ""}
                        {changePct.toFixed(2)}%)
                      </span>
                    </span>
                  </div>
                </div>

                {/* Native Interactive SVG Chart */}
                <div
                  ref={svgContainerRef}
                  onMouseMove={(e) => handleChartPointer(e.clientX)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onTouchStart={(e) => {
                    if (e.touches[0]) handleChartPointer(e.touches[0].clientX);
                  }}
                  onTouchMove={(e) => {
                    if (e.touches[0]) handleChartPointer(e.touches[0].clientX);
                  }}
                  className="relative w-full min-h-[260px] flex-1 flex items-center select-none touch-pan-y"
                >
                  {historyLoading ? (
                    <div className="zxz-skeleton w-full h-[260px] rounded-xl" />
                  ) : chartModel.points.length === 0 ? (
                    <div className="w-full h-[260px] rounded-xl border border-dashed border-[#CBD5E1] flex items-center justify-center text-xs text-[#64748B]">
                      {isEs ? "Sin datos históricos disponibles" : "No historical data available"}
                    </div>
                  ) : (
                    <>
                      <svg
                        key={`bccr-svg-${historyDays}-${chartModel.points.length}`}
                        viewBox={`0 0 ${chartModel.W} ${chartModel.H}`}
                        className="w-full h-[260px] sm:h-[300px] overflow-visible"
                      >
                        <defs>
                          <linearGradient id="zxzSellAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#C02030" stopOpacity="0.18" />
                            <stop offset="100%" stopColor="#C02030" stopOpacity="0.01" />
                          </linearGradient>
                        </defs>

                        {/* Horizontal Gridlines + Y-axis labels */}
                        {chartModel.yTicks.map((tick, idx) => (
                          <g key={idx}>
                            <line
                              x1={chartModel.padL}
                              x2={chartModel.W - chartModel.padR}
                              y1={tick.y}
                              y2={tick.y}
                              stroke="#E2E8F0"
                              strokeDasharray="3 3"
                              strokeWidth="1"
                            />
                            <text
                              x={chartModel.padL - 8}
                              y={tick.y + 4}
                              textAnchor="end"
                              fill="#64748B"
                              fontSize="11"
                              className="font-mono"
                            >
                              ₡{tick.value.toFixed(1)}
                            </text>
                          </g>
                        ))}

                        {/* X-axis Date Labels */}
                        {chartModel.xTickIndices.map((ptIdx) => {
                          const coord = chartModel.sellCoords[ptIdx];
                          const pt = chartModel.points[ptIdx];
                          if (!coord || !pt) return null;
                          return (
                            <text
                              key={ptIdx}
                              x={coord.x}
                              y={chartModel.H - 8}
                              textAnchor="middle"
                              fill="#64748B"
                              fontSize="10.5"
                              className="font-mono"
                            >
                              {formatAxisDateLabel(pt.date, isEs)}
                            </text>
                          );
                        })}

                        {/* Area Fill Under Sell Curve */}
                        {chartModel.areaPath && (
                          <path
                            d={chartModel.areaPath}
                            fill="url(#zxzSellAreaGrad)"
                            className="transition-opacity duration-500"
                          />
                        )}

                        {/* Buy Line (Dashed Cobalt) */}
                        {chartModel.buyPath && (
                          <path
                            d={chartModel.buyPath}
                            fill="none"
                            stroke="#0284C7"
                            strokeWidth="2"
                            strokeDasharray="5 4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}

                        {/* Sell Line (Solid Crimson) */}
                        {chartModel.sellPath && (
                          <path
                            d={chartModel.sellPath}
                            fill="none"
                            stroke="#C02030"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}

                        {/* Data Vertex Dots */}
                        {chartModel.sellCoords.map((c, idx) => {
                          const isHot = hoveredIdx === idx;
                          return (
                            <circle
                              key={idx}
                              cx={c.x}
                              cy={c.y}
                              r={isHot ? 5 : chartModel.points.length <= 14 ? 3 : 2.2}
                              fill={isHot ? "#C02030" : "#FFFFFF"}
                              stroke="#C02030"
                              strokeWidth={isHot ? 2.5 : 2}
                            />
                          );
                        })}

                        {/* Crosshair + Active Buy Vertex */}
                        {hoveredIdx !== null && chartModel.sellCoords[hoveredIdx] && (
                          <g>
                            <line
                              x1={chartModel.sellCoords[hoveredIdx].x}
                              x2={chartModel.sellCoords[hoveredIdx].x}
                              y1={chartModel.padT}
                              y2={chartModel.padT + chartModel.plotH}
                              stroke="#0F172A"
                              strokeOpacity="0.25"
                              strokeDasharray="3 3"
                              strokeWidth="1.2"
                            />
                            {chartModel.buyCoords[hoveredIdx] && (
                              <circle
                                cx={chartModel.buyCoords[hoveredIdx].x}
                                cy={chartModel.buyCoords[hoveredIdx].y}
                                r={4.5}
                                fill="#0284C7"
                                stroke="#FFFFFF"
                                strokeWidth="2"
                              />
                            )}
                          </g>
                        )}
                      </svg>

                      {/* Floating Clamped Tooltip (16%..84% horizontal clamp so it never clips on mobile) */}
                      {hoveredIdx !== null &&
                        chartModel.points[hoveredIdx] &&
                        chartModel.sellCoords[hoveredIdx] && (() => {
                          const pt = chartModel.points[hoveredIdx];
                          const rawPct =
                            (chartModel.sellCoords[hoveredIdx].x / chartModel.W) * 100;
                          const clampedPct = Math.min(84, Math.max(16, rawPct));
                          return (
                            <div
                              style={{ left: `${clampedPct}%` }}
                              className="pointer-events-none absolute top-2 -translate-x-1/2 bg-[#0F172A] text-white rounded-xl px-3 py-2 shadow-lg text-[11px] font-mono tabular-nums z-10 whitespace-nowrap"
                            >
                              <div className="font-sans font-bold text-white/80 text-[10px] mb-1">
                                {formatShortDateLabel(pt.date, isEs)}
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[#FCA5A5] font-sans">
                                  {isEs ? "Venta:" : "Sell:"}
                                </span>
                                <span className="font-bold">₡{pt.sellRate.toFixed(2)}</span>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[#7DD3FC] font-sans">
                                  {isEs ? "Compra:" : "Buy:"}
                                </span>
                                <span className="font-bold">₡{pt.buyRate.toFixed(2)}</span>
                              </div>
                            </div>
                          );
                        })()}
                    </>
                  )}
                </div>

                {/* Bottom 3 Summary Tiles: Mín. Venta | Máx. Venta | Promedio */}
                <div className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-1">
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] block">
                      {isEs ? "Mín. Venta" : "Min Sell"}
                    </span>
                    <span className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#0F172A] block mt-0.5">
                      ₡{(history?.minSell ?? officialSell).toFixed(2)}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] block">
                      {isEs ? "Máx. Venta" : "Max Sell"}
                    </span>
                    <span className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#0F172A] block mt-0.5">
                      ₡{(history?.maxSell ?? officialSell).toFixed(2)}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] block">
                      {isEs ? "Promedio" : "Average"}
                    </span>
                    <span className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#0F172A] block mt-0.5">
                      ₡{(history?.avgSell ?? officialSell).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* =================================================================
              DOLLAR PRICE RETENTION VERIFIER (Historical Date Lookup)
             ================================================================= */}
          <div className="zxz-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#C02030]" />
                  <span>
                    {isEs
                      ? "Retención Diaria del Precio del Dólar (Para Gastos e Ingresos)"
                      : "Daily Dollar Price Retention (For Expenses & Income)"}
                  </span>
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  {isEs
                    ? "Al registrar un costo real, gasto, retiro de ganancia o ingreso con una fecha de pago, el sistema aplica automáticamente el tipo de cambio retenido de ese día exacto."
                    : "When registering a real cost, expense, profit payout, or income on any payment date, the system automatically applies the retained USD rate for that exact day."}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0] self-start sm:self-auto shrink-0">
                {data?.retainedDaysCount ?? history?.points.length ?? 0}{" "}
                {isEs ? "días retenidos" : "days retained"}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label className="zxz-label flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>
                    {isEs
                      ? "Consultar tipo de cambio de cualquier fecha:"
                      : "Check retained dollar rate for any date:"}
                  </span>
                </label>
                <input
                  type="date"
                  value={lookupDate}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setLookupDate(e.target.value)}
                  className="zxz-input font-mono"
                />
              </div>

              <div className="md:col-span-8">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 min-h-[44px]">
                  {lookupResult?.loading ? (
                    <span className="text-xs text-[#64748B] font-medium">
                      {isEs
                        ? "Consultando registro histórico BCCR..."
                        : "Looking up historical BCCR record..."}
                    </span>
                  ) : lookupResult ? (
                    <>
                      <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-xs">
                        <span className="font-sans font-bold text-[#0F172A]">
                          {formatShortDateLabel(lookupResult.date, isEs)}:
                        </span>
                        <span>
                          <span className="font-sans text-[#64748B]">
                            {isEs ? "Venta " : "Sell "}
                          </span>
                          <strong className="text-[#C02030]">
                            ₡{lookupResult.sellRate.toFixed(2)}
                          </strong>
                        </span>
                        <span>
                          <span className="font-sans text-[#64748B]">
                            {isEs ? "Compra " : "Buy "}
                          </span>
                          <strong className="text-[#0284C7]">
                            ₡{lookupResult.buyRate.toFixed(2)}
                          </strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            lookupResult.isFallback
                              ? "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]"
                              : "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]"
                          }`}
                        >
                          {lookupResult.isFallback
                            ? isEs
                              ? "Fecha cercana"
                              : "Nearest prior"
                            : isEs
                            ? "Retenido en DB"
                            : "Retained in DB"}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCalcRateMode("CUSTOM");
                            setCustomCalcRate(lookupResult.sellRate.toFixed(2));
                          }}
                          className="text-[11px] font-bold text-[#0284C7] hover:underline cursor-pointer"
                        >
                          {isEs ? "Usar en conversor" : "Use in converter"}
                        </button>
                      </div>
                    </>
                  ) : (
                    <span className="text-xs text-[#64748B]">
                      {isEs ? "Selecciona una fecha válida." : "Select a valid date."}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* =================================================================
              EXISTING BACKDOOR CONTROLS (System Override AUTO/MANUAL + Diagnostics)
             ================================================================= */}
          <div className="zxz-card overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSystemControls((v) => !v)}
              className="w-full px-5 py-3.5 bg-[#F8FAFC] hover:bg-[#F1F5F9] flex items-center justify-between gap-3 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Zap className="w-4 h-4 text-[#C02030] shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-[#0F172A] block">
                    {isEs
                      ? "Control Global del Tipo de Cambio (Automático BCCR vs. Fijo Manual)"
                      : "Global Exchange Rate Control (Auto BCCR vs. Fixed Manual Override)"}
                  </span>
                  <span className="text-[11px] text-[#64748B] block truncate">
                    {isManual
                      ? isEs
                        ? `Modo manual activo: ₡${officialSell.toFixed(2)} — haz clic para modificar o restaurar BCCR`
                        : `Manual override active: ₡${officialSell.toFixed(2)} — click to edit or restore BCCR`
                      : isEs
                      ? `Sincronización automática BCCR activa (₡${officialSell.toFixed(2)})`
                      : `Automatic BCCR sync active (₡${officialSell.toFixed(2)})`}
                  </span>
                </div>
              </div>
              {showSystemControls ? (
                <ChevronUp className="w-4 h-4 text-[#64748B] shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
              )}
            </button>

            {showSystemControls && (
              <div className="p-5 border-t border-[#E2E8F0] space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div
                    onClick={() => setMode("AUTO")}
                    className={`p-4 rounded-xl border-2 transition cursor-pointer flex items-start gap-3 ${
                      mode === "AUTO"
                        ? "border-[#059669] bg-[#ECFDF5]/60"
                        : "border-[#E2E8F0] hover:border-[#CBD5E1] bg-[#F8FAFC]"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                        mode === "AUTO"
                          ? "border-[#059669] bg-[#059669] text-white"
                          : "border-[#CBD5E1]"
                      }`}
                    >
                      {mode === "AUTO" && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#0F172A] flex items-center gap-2">
                        <span>{t.backdoorExchangeRateAutoMode}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
                          {isEs ? "Recomendado" : "Recommended"}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed">
                        {t.backdoorExchangeRateAutoDesc}
                      </p>
                    </div>
                  </div>

                  <div
                    onClick={() => setMode("MANUAL")}
                    className={`p-4 rounded-xl border-2 transition cursor-pointer flex items-start gap-3 ${
                      mode === "MANUAL"
                        ? "border-[#C02030] bg-[#FEF2F2]/60"
                        : "border-[#E2E8F0] hover:border-[#CBD5E1] bg-[#F8FAFC]"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                        mode === "MANUAL"
                          ? "border-[#C02030] bg-[#C02030] text-white"
                          : "border-[#CBD5E1]"
                      }`}
                    >
                      {mode === "MANUAL" && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#0F172A]">
                        {t.backdoorExchangeRateManualMode}
                      </div>
                      <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed">
                        {t.backdoorExchangeRateManualDesc}
                      </p>
                    </div>
                  </div>
                </div>

                {mode === "MANUAL" && (
                  <form
                    onSubmit={handleSaveManual}
                    className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="zxz-label">
                          {t.backdoorExchangeRateInputLabel} *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="300"
                          max="1500"
                          value={formRate}
                          onChange={(e) => setFormRate(e.target.value)}
                          required
                          className="zxz-input font-mono font-bold"
                        />
                      </div>

                      <div>
                        <label className="zxz-label">
                          {t.backdoorExchangeRateBuyInputLabel}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="300"
                          max="1500"
                          value={formBuyRate}
                          onChange={(e) => setFormBuyRate(e.target.value)}
                          className="zxz-input font-mono font-bold"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="zxz-label">{t.backdoorExchangeRateNotesLabel}</label>
                      <input
                        type="text"
                        value={formNotes}
                        onChange={(e) => setFormNotes(e.target.value)}
                        placeholder={t.backdoorExchangeRateNotesPlaceholder}
                        className="zxz-input"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="submit"
                        disabled={saving}
                        className="zxz-btn-primary w-full sm:w-auto"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {saving
                            ? isEs
                              ? "Guardando..."
                              : "Saving..."
                            : t.backdoorExchangeRateSaveManualBtn}
                        </span>
                      </button>

                      {isManual && (
                        <button
                          type="button"
                          onClick={handleRestoreAuto}
                          disabled={saving}
                          className="zxz-btn-secondary w-full sm:w-auto"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{t.backdoorExchangeRateRestoreAutoBtn}</span>
                        </button>
                      )}
                    </div>
                  </form>
                )}

                {mode === "AUTO" && isManual && (
                  <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-[#92400E] font-semibold">
                      <Info className="w-4 h-4 shrink-0" />
                      <span>
                        {isEs
                          ? "El sistema está en modo manual. Haz clic para volver al modo automático BCCR."
                          : "Manual override is active. Click to restore automatic BCCR sync."}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRestoreAuto}
                      disabled={saving}
                      className="zxz-btn-primary !min-h-[36px] !px-3.5 !text-xs shrink-0"
                    >
                      {isEs ? "Restaurar BCCR Automático" : "Restore Auto BCCR"}
                    </button>
                  </div>
                )}

                {mode === "AUTO" && !isManual && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSyncLive}
                      disabled={syncing}
                      className="zxz-btn-secondary !text-xs"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                      <span>{t.backdoorExchangeRateSyncNowBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Collapsible BCCR API Diagnostics */}
          <div className="zxz-card overflow-hidden">
            <button
              type="button"
              onClick={() => {
                const next = !showDiagnostics;
                setShowDiagnostics(next);
                if (next && (!data?.diagnostics || data.diagnostics.length === 0)) {
                  fetchData({ withDiagnostics: true, forceFresh: false, days: historyDays });
                }
              }}
              className="w-full px-5 py-3.5 bg-[#F8FAFC] hover:bg-[#F1F5F9] flex items-center justify-between gap-3 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Server className="w-4 h-4 text-[#64748B] shrink-0" />
                <div>
                  <span className="text-xs font-bold text-[#0F172A] block">
                    {t.backdoorExchangeRateDiagnosticsTitle}
                  </span>
                  <span className="text-[11px] text-[#64748B] block">
                    {isEs
                      ? "Estado y latencia de los servidores oficiales del BCCR / Hacienda"
                      : "Health status and latency of official BCCR / Hacienda feeds"}
                  </span>
                </div>
              </div>
              {showDiagnostics ? (
                <ChevronUp className="w-4 h-4 text-[#64748B] shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
              )}
            </button>

            {showDiagnostics && (
              <div className="p-4 sm:p-5 border-t border-[#E2E8F0] space-y-3">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      fetchData({ withDiagnostics: true, forceFresh: true, days: historyDays })
                    }
                    className="zxz-btn-secondary !min-h-[34px] !px-3 !text-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{isEs ? "Probar APIs" : "Test APIs"}</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[#64748B] font-semibold uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-3">{isEs ? "Proveedor / Feed" : "Provider"}</th>
                        <th className="py-2.5 px-3">{isEs ? "Estado" : "Status"}</th>
                        <th className="py-2.5 px-3">{isEs ? "Venta" : "Sell"}</th>
                        <th className="py-2.5 px-3">{isEs ? "Compra" : "Buy"}</th>
                        <th className="py-2.5 px-3">{isEs ? "Latencia" : "Latency"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data?.diagnostics && data.diagnostics.length > 0 ? (
                        data.diagnostics.map((diag, idx) => (
                          <tr key={idx} className="hover:bg-[#F8FAFC]">
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-[#0F172A] block">{diag.name}</span>
                              <span className="font-mono text-[10px] text-[#64748B] break-all">
                                {diag.url}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  diag.status === "ONLINE"
                                    ? "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]"
                                    : "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
                                }`}
                              >
                                {diag.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums font-bold text-[#0F172A]">
                              {diag.sellRate !== undefined ? `₡${diag.sellRate.toFixed(2)}` : "—"}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-[#475569]">
                              {diag.buyRate !== undefined ? `₡${diag.buyRate.toFixed(2)}` : "—"}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-[#64748B]">
                              {diag.latencyMs} ms
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-4 text-center text-[#64748B]">
                            {isEs
                              ? "Haz clic en 'Probar APIs' para consultar el diagnóstico en vivo."
                              : "Click 'Test APIs' to run live diagnostics."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: FREIGHT RATES (LB & CUBIC FEET — Restyled to ZxZ Design System)
         ===================================================================== */}
      {activeSubTab === "SHIPPING_RATES" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="zxz-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  {t.backdoorShippingRateLbLabel}
                </span>
                <Scale className="w-4 h-4 text-[#C02030]" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-bold text-[#0F172A]">
                  ${activeLbUSD.toFixed(2)}
                </span>
                <span className="text-xs font-semibold text-[#64748B]">USD / lb</span>
              </div>
              <div className="mt-1.5 text-[11px] font-mono text-[#64748B]">
                ≈ ₡{Math.round(activeLbUSD * activeRate).toLocaleString("es-CR")} / lb
              </div>
            </div>

            <div className="zxz-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  {t.backdoorShippingRateCuFtLabel}
                </span>
                <Box className="w-4 h-4 text-[#0284C7]" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-bold text-[#0F172A]">
                  ${activeCuFtUSD.toFixed(2)}
                </span>
                <span className="text-xs font-semibold text-[#64748B]">USD / ft³</span>
              </div>
              <div className="mt-1.5 text-[11px] font-mono text-[#64748B]">
                ≈ ₡{Math.round(activeCuFtUSD * activeRate).toLocaleString("es-CR")} / ft³
              </div>
            </div>

            <div className="zxz-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  {isEs ? "Tipo de Cambio Flete" : "Freight FX Rate"}
                </span>
                <DollarSign className="w-4 h-4 text-[#059669]" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-bold text-[#0F172A]">
                  ₡{activeRate.toFixed(2)}
                </span>
                <span className="text-xs font-semibold text-[#64748B]">CRC</span>
              </div>
              <div className="mt-1.5 text-[11px] text-[#64748B]">
                {isEs ? "Calculado en tiempo real" : "Real-time conversion"}
              </div>
            </div>

            <div className="zxz-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  {t.backdoorExchangeRateLastSync}
                </span>
                <Clock className="w-4 h-4 text-[#64748B]" />
              </div>
              <div className="mt-2.5 text-base font-bold text-[#0F172A] font-mono">
                {data?.shippingRates?.updatedAt
                  ? new Date(data.shippingRates.updatedAt).toLocaleDateString(
                      isEs ? "es-CR" : "en-US"
                    )
                  : isEs
                  ? "Tarifa Base"
                  : "Base Rate"}
              </div>
              <div className="mt-1.5 text-[11px] text-[#64748B]">
                {data?.shippingRates?.updatedAt
                  ? new Date(data.shippingRates.updatedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : isEs
                  ? "Inicializado"
                  : "Initialized"}
              </div>
            </div>
          </div>

          <div className="zxz-card p-5 space-y-5">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-[#C02030]" />
                <span>
                  {isEs
                    ? "Ajuste de Tarifas Base de Flete"
                    : "Base Freight Rates Configuration"}
                </span>
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                {isEs
                  ? "Configura la moneda de cada tarifa de forma independiente (USD o CRC)."
                  : "Configure the currency for each rate independently (USD or CRC)."}
              </p>
            </div>

            <form onSubmit={handleSaveShippingRates} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                      <Scale className="w-3.5 h-3.5 text-[#C02030]" />
                      <span>{t.backdoorShippingRateLbLabel}</span>
                    </label>
                    <div className="inline-flex p-0.5 rounded-lg bg-[#E2E8F0]">
                      {(["USD", "CRC"] as const).map((cur) => (
                        <button
                          key={cur}
                          type="button"
                          onClick={() => handleToggleCurrencyLb(cur)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                            currencyLb === cur
                              ? "bg-[#0F172A] text-white"
                              : "text-[#475569]"
                          }`}
                        >
                          {cur === "USD" ? "$ USD" : "₡ CRC"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    step={currencyLb === "USD" ? "0.01" : "1"}
                    min="0.01"
                    value={formLbRate}
                    onChange={(e) => setFormLbRate(e.target.value)}
                    required
                    disabled={savingShipping}
                    className="zxz-input font-mono font-bold"
                  />
                  <div className="text-[11px] font-mono text-[#64748B]">
                    {currencyLb === "USD"
                      ? `≈ ₡${Math.round((parseFloat(formLbRate) || 0) * activeRate).toLocaleString("es-CR")} / lb`
                      : `≈ $${((parseFloat(formLbRate) || 0) / activeRate).toFixed(2)} USD / lb`}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                      <Box className="w-3.5 h-3.5 text-[#0284C7]" />
                      <span>{t.backdoorShippingRateCuFtLabel}</span>
                    </label>
                    <div className="inline-flex p-0.5 rounded-lg bg-[#E2E8F0]">
                      {(["USD", "CRC"] as const).map((cur) => (
                        <button
                          key={cur}
                          type="button"
                          onClick={() => handleToggleCurrencyCuFt(cur)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                            currencyCuFt === cur
                              ? "bg-[#0F172A] text-white"
                              : "text-[#475569]"
                          }`}
                        >
                          {cur === "USD" ? "$ USD" : "₡ CRC"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    step={currencyCuFt === "USD" ? "0.01" : "1"}
                    min="0.01"
                    value={formCuFtRate}
                    onChange={(e) => setFormCuFtRate(e.target.value)}
                    required
                    disabled={savingShipping}
                    className="zxz-input font-mono font-bold"
                  />
                  <div className="text-[11px] font-mono text-[#64748B]">
                    {currencyCuFt === "USD"
                      ? `≈ ₡${Math.round((parseFloat(formCuFtRate) || 0) * activeRate).toLocaleString("es-CR")} / ft³`
                      : `≈ $${((parseFloat(formCuFtRate) || 0) / activeRate).toFixed(2)} USD / ft³`}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <span className="text-xs text-[#64748B]">
                  {isEs
                    ? "Las tarifas aplican de inmediato en catálogo y calculadora de envío."
                    : "Saved rates apply immediately across catalog and freight calculator."}
                </span>
                <button
                  type="submit"
                  disabled={savingShipping}
                  className="zxz-btn-primary w-full sm:w-auto"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {savingShipping
                      ? isEs
                        ? "Guardando..."
                        : "Saving..."
                      : t.backdoorShippingRatesSaveBtn}
                  </span>
                </button>
              </div>
            </form>
          </div>

          <div className="zxz-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#C02030]" />
              <h3 className="text-sm font-bold text-[#0F172A]">
                {isEs
                  ? "Simulador en Vivo de Costos de Flete (S_price)"
                  : "Live Freight Cost Simulator (S_price)"}
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                <span className="text-xs font-bold text-[#0F172A] block">
                  {isEs ? "Prueba por Peso (Libras)" : "Weight Test (Pounds)"}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={simWeight}
                    onChange={(e) => setSimWeight(e.target.value)}
                    className="zxz-input !w-28 font-mono font-bold"
                  />
                  <span className="text-xs font-bold text-[#64748B]">lb</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                  <div className="font-mono tabular-nums text-xs font-bold text-[#0F172A]">
                    ${simWeightCostUSD.toFixed(2)} USD
                    <span className="block text-[11px] text-[#64748B]">
                      ₡{simWeightCostCRC.toLocaleString("es-CR")} CRC
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                <span className="text-xs font-bold text-[#0F172A] block">
                  {isEs ? "Prueba por Volumen (Pies Cúbicos)" : "Volume Test (Cubic Feet)"}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={simVolume}
                    onChange={(e) => setSimVolume(e.target.value)}
                    className="zxz-input !w-28 font-mono font-bold"
                  />
                  <span className="text-xs font-bold text-[#64748B]">ft³</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                  <div className="font-mono tabular-nums text-xs font-bold text-[#0F172A]">
                    ${simVolumeCostUSD.toFixed(2)} USD
                    <span className="block text-[11px] text-[#64748B]">
                      ₡{simVolumeCostCRC.toLocaleString("es-CR")} CRC
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
