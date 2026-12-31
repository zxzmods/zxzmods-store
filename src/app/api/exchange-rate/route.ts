import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { requireStealthPermission } from "@/lib/stealthAuth";
import { recordAuditLog } from "@/lib/audit";
import {
  getExchangeRateForDate,
  getExchangeRateHistory,
  retainDailyExchangeRate,
  type ExchangeRateHistoryPayload,
} from "@/lib/exchangeRate";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export interface ProviderDiagnostic {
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

export interface ExchangeRateData {
  rate: number;
  buyRate: number;
  currency: string;
  baseCurrency: string;
  source: string;
  date: string;
  override: boolean;
  cached?: boolean;
  updatedAt: string;
  notes?: string;
  lastSyncAt?: string;
  diagnostics?: ProviderDiagnostic[];
  shippingRates?: ShippingRatesConfig;
  isFallback?: boolean;
  history?: ExchangeRateHistoryPayload;
  retainedDaysCount?: number;
}

interface MemoryCache {
  data: ExchangeRateData;
  fetchedAt: number;
}

// In-memory cache with 5-minute TTL to prevent rate-limiting while keeping live updates
let memoryCache: MemoryCache | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;

const PERSISTENT_CACHE_PATH = path.join(process.cwd(), ".cache", "live_exchange_rate.json");
const IS_SERVERLESS = process.env.VERCEL === "1" || process.env.NODE_ENV === "production";

// Helper to read persistent cache (Database primary, local disk fallback)
async function readPersistentCache(): Promise<ExchangeRateData | null> {
  try {
    const dbConfig = await prisma.logisticsRateConfig.findUnique({
      where: { id: "rates-config" },
    });
    if (dbConfig) {
      const activeRate =
        dbConfig.useManualExchangeRate && dbConfig.manualExchangeRateCRC
          ? dbConfig.manualExchangeRateCRC
          : dbConfig.cachedExchangeRateCRC;
      if (typeof activeRate === "number" && activeRate > 300 && activeRate < 1500) {
        const rawSource = dbConfig.exchangeRateSource || "";
        const [parsedSource, parsedBuyStr, parsedDate, parsedNotes] = rawSource.split("|");
        const parsedBuy = parsedBuyStr ? Number(parsedBuyStr) : NaN;
        const cleanSource =
          parsedSource && parsedSource !== "BCCR_AUTO" && parsedSource !== "HACIENDA_CR"
            ? parsedSource
            : dbConfig.useManualExchangeRate
            ? "Manual (Backdoor Admin)"
            : "Banco Central de Costa Rica (BCCR)";
        const effectiveBuyRate =
          !isNaN(parsedBuy) && parsedBuy > 300 && parsedBuy < 1500
            ? Number(parsedBuy.toFixed(2))
            : Number((activeRate - 3.75).toFixed(2));
        const effectiveLbUSD = typeof dbConfig.shippingRatePerLbUSD === "number" && dbConfig.shippingRatePerLbUSD > 0
          ? Number(dbConfig.shippingRatePerLbUSD.toFixed(2))
          : 4.50;
        const effectiveCuFtUSD = typeof dbConfig.shippingRatePerCubicFootUSD === "number" && dbConfig.shippingRatePerCubicFootUSD > 0
          ? Number(dbConfig.shippingRatePerCubicFootUSD.toFixed(2))
          : 15.00;

        return {
          rate: Number(activeRate.toFixed(2)),
          buyRate: effectiveBuyRate,
          currency: "USD",
          baseCurrency: "CRC",
          source: cleanSource,
          date:
            parsedDate && /^\d{4}-\d{2}-\d{2}$/.test(parsedDate)
              ? parsedDate
              : getCostaRicaDateString(),
          override: Boolean(dbConfig.useManualExchangeRate),
          updatedAt: (dbConfig.exchangeRateUpdatedAt || dbConfig.updatedAt).toISOString(),
          ...(parsedNotes ? { notes: parsedNotes } : {}),
          shippingRates: {
            ratePerLbUSD: effectiveLbUSD,
            ratePerCubicFootUSD: effectiveCuFtUSD,
            ratePerLbCRC: Math.round(effectiveLbUSD * activeRate),
            ratePerCubicFootCRC: Math.round(effectiveCuFtUSD * activeRate),
            updatedAt: dbConfig.shippingRatesUpdatedAt ? dbConfig.shippingRatesUpdatedAt.toISOString() : null,
          },
        };
      }
    }
  } catch (dbErr) {
    console.warn("Could not read exchange rate from database, trying disk fallback:", dbErr);
  }

  try {
    if (fs.existsSync(PERSISTENT_CACHE_PATH)) {
      const raw = fs.readFileSync(PERSISTENT_CACHE_PATH, "utf-8");
      const parsed = JSON.parse(raw);
      if (typeof parsed?.rate === "number" && parsed.rate > 300 && parsed.rate < 1500) {
        const rate = parsed.rate;
        return {
          ...parsed,
          override: Boolean(parsed.override),
          shippingRates: parsed.shippingRates || {
            ratePerLbUSD: 4.50,
            ratePerCubicFootUSD: 15.00,
            ratePerLbCRC: Math.round(4.50 * rate),
            ratePerCubicFootCRC: Math.round(15.00 * rate),
            updatedAt: null,
          },
        };
      }
    }
  } catch (err) {
    console.error("Error reading persistent exchange rate cache:", err);
  }
  return null;
}

// Helper to write persistent cache (Database primary, local disk in dev only)
async function writePersistentCache(data: ExchangeRateData) {
  try {
    const cleanSourceLabel =
      data.source ||
      (data.override ? "Manual (Backdoor Admin)" : "Banco Central de Costa Rica (BCCR)");
    const encodedSource = [
      cleanSourceLabel.split("|")[0],
      Number(data.buyRate || data.rate - 3.75).toFixed(2),
      data.date || getCostaRicaDateString(),
      data.notes ? String(data.notes).replace(/\|/g, "/") : "",
    ].join("|");

    await prisma.logisticsRateConfig.upsert({
      where: { id: "rates-config" },
      update: {
        cachedExchangeRateCRC: data.rate,
        ...(data.override ? { manualExchangeRateCRC: data.rate } : {}),
        useManualExchangeRate: Boolean(data.override),
        exchangeRateSource: encodedSource,
        exchangeRateUpdatedAt: new Date(),
      },
      create: {
        id: "rates-config",
        cachedExchangeRateCRC: data.rate,
        manualExchangeRateCRC: data.override ? data.rate : null,
        useManualExchangeRate: Boolean(data.override),
        exchangeRateSource: encodedSource,
        exchangeRateUpdatedAt: new Date(),
      },
    });
  } catch (dbErr) {
    console.warn("Could not write exchange rate to database:", dbErr);
  }

  if (!IS_SERVERLESS) {
    try {
      const dir = path.dirname(PERSISTENT_CACHE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      let existingJson: any = {};
      if (fs.existsSync(PERSISTENT_CACHE_PATH)) {
        try {
          existingJson = JSON.parse(fs.readFileSync(PERSISTENT_CACHE_PATH, "utf-8"));
        } catch {}
      }
      const toWrite = {
        ...existingJson,
        ...data,
        shippingRates: data.shippingRates || existingJson.shippingRates,
      };
      fs.writeFileSync(PERSISTENT_CACHE_PATH, JSON.stringify(toWrite, null, 2), "utf-8");
    } catch (err) {
      console.error("Error writing persistent exchange rate cache:", err);
    }
  }
}

// Get Costa Rica date string YYYY-MM-DD
function getCostaRicaDateString(): string {
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Costa_Rica",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(now);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

interface ProviderConfig {
  name: string;
  url: string;
  extract: (json: any) => { ventaVal: number; compraVal: number; dateVal: string } | null;
}

const PROVIDERS: ProviderConfig[] = [
  {
    name: "Ministerio de Hacienda / BCCR Dólar",
    url: "https://api.hacienda.go.cr/indicadores/tc/dolar",
    extract: (json) => {
      if (json?.venta?.valor !== undefined) {
        const v = Number(json.venta.valor);
        const c = Number(json?.compra?.valor ?? v - 4);
        const d = String(json.venta.fecha || json.compra.fecha || "").slice(0, 10);
        return { ventaVal: v, compraVal: c, dateVal: d };
      }
      return null;
    },
  },
  {
    name: "PaginasWeb CR (BCCR Feed Oficial)",
    url: "https://tipodecambio.paginasweb.cr/api",
    extract: (json) => {
      if (json?.venta !== undefined && typeof Number(json.venta) === "number") {
        const v = Number(json.venta);
        const c = Number(json.compra ?? v - 4);
        let d = getCostaRicaDateString();
        if (json.fecha && typeof json.fecha === "string") {
          // fecha may come as "14/10/2026"
          const parts = json.fecha.split("/");
          if (parts.length === 3) {
            d = `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
          } else {
            d = json.fecha.slice(0, 10);
          }
        }
        return { ventaVal: v, compraVal: c, dateVal: d };
      }
      return null;
    },
  },
  {
    name: "Ministerio de Hacienda General",
    url: "https://api.hacienda.go.cr/indicadores/tc",
    extract: (json) => {
      if (json?.dolar?.venta?.valor !== undefined) {
        const v = Number(json.dolar.venta.valor);
        const c = Number(json?.dolar?.compra?.valor ?? v - 3.75);
        const d = String(json?.dolar?.venta?.fecha || json?.dolar?.compra?.fecha || "").slice(0, 10);
        return { ventaVal: v, compraVal: c, dateVal: d };
      }
      return null;
    },
  },
  {
    name: "Open Exchange Rate API (Respaldo Global USD/CRC)",
    url: "https://open.er-api.com/v6/latest/USD",
    extract: (json) => {
      if (json?.rates?.CRC !== undefined) {
        const mid = Number(json.rates.CRC);
        if (!isNaN(mid) && mid > 300 && mid < 1500) {
          // Open ER API gives mid-market rate; BCCR Venta is typically ~1.85 CRC above mid and Compra ~1.90 CRC below mid
          const v = Number((mid + 1.85).toFixed(2));
          const c = Number((mid - 1.9).toFixed(2));
          return { ventaVal: v, compraVal: c, dateVal: getCostaRicaDateString() };
        }
      }
      return null;
    },
  },
  {
    name: "Currency API CDN (Respaldo Global USD/CRC)",
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
    extract: (json) => {
      if (json?.usd?.crc !== undefined) {
        const mid = Number(json.usd.crc);
        if (!isNaN(mid) && mid > 300 && mid < 1500) {
          const v = Number((mid + 1.85).toFixed(2));
          const c = Number((mid - 1.9).toFixed(2));
          const d = typeof json.date === "string" ? json.date.slice(0, 10) : getCostaRicaDateString();
          return { ventaVal: v, compraVal: c, dateVal: d };
        }
      }
      return null;
    },
  },
];

// Query all providers in parallel with latency tracking and priority selection
async function queryProvidersDiagnostics(): Promise<{
  diagnostics: ProviderDiagnostic[];
  bestResult: { rate: number; buyRate: number; date: string; source: string } | null;
}> {
  const results = await Promise.all(
    PROVIDERS.map(async (provider) => {
      const start = Date.now();
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4500);

        const res = await fetch(provider.url, {
          headers: {
            Accept: "application/json",
            "User-Agent": "Mozilla/5.0 (compatible; ZxZ-Mods/1.0; +https://zxzmods.com)",
          },
          signal: controller.signal,
          cache: "no-store",
        });
        clearTimeout(timeoutId);
        const latencyMs = Date.now() - start;

        if (res.ok) {
          const json = await res.json();
          const extracted = provider.extract(json);

          if (
            extracted &&
            !isNaN(extracted.ventaVal) &&
            extracted.ventaVal > 300 &&
            extracted.ventaVal < 1500
          ) {
            const sellRate = Number(extracted.ventaVal.toFixed(2));
            const buyRate = Number(extracted.compraVal.toFixed(2));
            const date = extracted.dateVal || getCostaRicaDateString();

            return {
              diagnostic: {
                name: provider.name,
                url: provider.url,
                status: "ONLINE" as const,
                sellRate,
                buyRate,
                date,
                latencyMs,
              },
              extractedResult: {
                rate: sellRate,
                buyRate,
                date,
                source: `Banco Central de Costa Rica (BCCR via ${provider.name})`,
              },
            };
          }
        }

        return {
          diagnostic: {
            name: provider.name,
            url: provider.url,
            status: "ERROR" as const,
            latencyMs,
            error: `HTTP ${res.status} o respuesta de formato no reconocido`,
          },
          extractedResult: null,
        };
      } catch (err: any) {
        return {
          diagnostic: {
            name: provider.name,
            url: provider.url,
            status: "OFFLINE" as const,
            latencyMs: Date.now() - start,
            error: err?.message || "Tiempo de espera agotado",
          },
          extractedResult: null,
        };
      }
    })
  );

  const diagnostics = results.map((r) => r.diagnostic);
  const firstOnline = results.find((r) => r.extractedResult !== null);

  return {
    diagnostics,
    bestResult: firstOnline ? firstOnline.extractedResult : null,
  };
}

// Fetch live from official BCCR feeds with multi-endpoint fallback
async function fetchLiveBccrRate(): Promise<{ rate: number; buyRate: number; date: string; source: string; diagnostics: ProviderDiagnostic[] } | null> {
  const { diagnostics, bestResult } = await queryProvidersDiagnostics();
  if (bestResult) {
    return {
      ...bestResult,
      diagnostics,
    };
  }
  return null;
}

export async function GET(request: Request) {
  const now = Date.now();
  const url = new URL(request.url);
  const requestedDate = url.searchParams.get("date");
  const forceFresh =
    url.searchParams.get("fresh") === "true" || url.searchParams.get("refresh") === "1";
  const forceLive = url.searchParams.get("forceLive") === "true";
  const includeDiagnostics = url.searchParams.get("diagnostics") === "true";
  const includeHistory =
    url.searchParams.get("includeHistory") === "1" ||
    url.searchParams.get("includeHistory") === "true";
  const daysParam = parseInt(url.searchParams.get("days") || "14", 10);

  // 0. Historical / Retained Dollar Price Lookup for a specific payment/expense/income date
  if (requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate.trim())) {
    const dateRate = await getExchangeRateForDate(requestedDate.trim());
    return NextResponse.json({
      success: true,
      date: dateRate.date,
      buyRate: dateRate.buyRate,
      sellRate: dateRate.sellRate,
      source: dateRate.source,
      retained: dateRate.retained,
      isFallback: dateRate.isFallback,
      dateRate,
      data: {
        rate: dateRate.sellRate,
        buyRate: dateRate.buyRate,
        currency: "USD",
        baseCurrency: "CRC",
        source: dateRate.source,
        date: dateRate.date,
        override: false,
        cached: dateRate.retained,
        isFallback: dateRate.isFallback,
        updatedAt: new Date().toISOString(),
      },
    });
  }

  const attachHistoryAndCount = async (payload: ExchangeRateData) => {
    const enriched: ExchangeRateData = { ...payload };
    if (includeHistory) {
      const [history, retainedDaysCount] = await Promise.all([
        getExchangeRateHistory(daysParam),
        prisma.bccrExchangeRate.count().catch(() => 0),
      ]);
      enriched.history = history;
      enriched.retainedDaysCount = retainedDaysCount;
    }
    return enriched;
  };

  // 1. Read persistent cache if present
  const persisted = await readPersistentCache();

  // If MANUAL OVERRIDE is explicitly enabled by the administrator, HONOR IT UNCONDITIONALLY
  // (Do NOT expire or discard manual overrides on date roll-over: it was set intentionally by Master)
  if (persisted && persisted.override === true && !forceLive) {
    const overrideData: ExchangeRateData = {
      ...persisted,
      cached: true,
      isFallback: false,
      source: persisted.source || "Manual (Backdoor Admin)",
    };

    if (includeDiagnostics) {
      const { diagnostics } = await queryProvidersDiagnostics();
      overrideData.diagnostics = diagnostics;
    }

    memoryCache = {
      data: overrideData,
      fetchedAt: now,
    };

    const enriched = await attachHistoryAndCount(overrideData);
    return NextResponse.json({
      success: true,
      date: enriched.date,
      buyRate: enriched.buyRate,
      sellRate: enriched.rate,
      source: enriched.source,
      updatedAt: enriched.updatedAt,
      isFallback: false,
      history: enriched.history,
      data: enriched,
    });
  }

  // 2. Return memory cache if still fresh within TTL, same day, and not forced
  if (
    !forceFresh &&
    !forceLive &&
    memoryCache &&
    now - memoryCache.fetchedAt < CACHE_TTL_MS &&
    memoryCache.data.date === getCostaRicaDateString()
  ) {
    const resultData: ExchangeRateData = { ...memoryCache.data, cached: true, isFallback: false };
    if (includeDiagnostics && !resultData.diagnostics) {
      const { diagnostics } = await queryProvidersDiagnostics();
      resultData.diagnostics = diagnostics;
    }
    const enriched = await attachHistoryAndCount(resultData);
    return NextResponse.json({
      success: true,
      date: enriched.date,
      buyRate: enriched.buyRate,
      sellRate: enriched.rate,
      source: enriched.source,
      updatedAt: enriched.updatedAt,
      isFallback: false,
      history: enriched.history,
      data: enriched,
    });
  }

  // 3. Query official live BCCR feed (redundant providers)
  const live = await fetchLiveBccrRate();

  if (live) {
    const crToday = getCostaRicaDateString();
    await retainDailyExchangeRate({
      date: crToday,
      buyRate: live.buyRate,
      sellRate: live.rate,
      source: live.source,
    });

    const exchangeData: ExchangeRateData = {
      rate: live.rate,
      buyRate: live.buyRate,
      currency: "USD",
      baseCurrency: "CRC",
      source: "Ministerio de Hacienda (BCCR)",
      date: crToday,
      override: false,
      cached: false,
      isFallback: false,
      updatedAt: new Date().toISOString(),
      lastSyncAt: new Date().toISOString(),
      diagnostics: live.diagnostics,
      shippingRates: persisted?.shippingRates || {
        ratePerLbUSD: 4.50,
        ratePerCubicFootUSD: 15.00,
        ratePerLbCRC: Math.round(4.50 * live.rate),
        ratePerCubicFootCRC: Math.round(15.00 * live.rate),
        updatedAt: null,
      },
    };

    memoryCache = {
      data: exchangeData,
      fetchedAt: now,
    };
    await writePersistentCache(exchangeData);

    const enriched = await attachHistoryAndCount(exchangeData);
    return NextResponse.json({
      success: true,
      date: enriched.date,
      buyRate: enriched.buyRate,
      sellRate: enriched.rate,
      source: enriched.source,
      updatedAt: enriched.updatedAt,
      isFallback: false,
      history: enriched.history,
      data: enriched,
    });
  }

  // 4. If live query failed across all providers, fall back to last known persistent cache
  if (persisted) {
    const fallbackData: ExchangeRateData = {
      ...persisted,
      cached: true,
      isFallback: true,
      source: persisted.source || "Banco Central de Costa Rica (BCCR)",
      shippingRates: persisted.shippingRates || {
        ratePerLbUSD: 4.50,
        ratePerCubicFootUSD: 15.00,
        ratePerLbCRC: Math.round(4.50 * persisted.rate),
        ratePerCubicFootCRC: Math.round(15.00 * persisted.rate),
        updatedAt: null,
      },
    };

    if (includeDiagnostics) {
      const { diagnostics } = await queryProvidersDiagnostics();
      fallbackData.diagnostics = diagnostics;
    }

    memoryCache = {
      data: fallbackData,
      fetchedAt: now,
    };

    const enriched = await attachHistoryAndCount(fallbackData);
    return NextResponse.json({
      success: true,
      date: enriched.date,
      buyRate: enriched.buyRate,
      sellRate: enriched.rate,
      source: enriched.source,
      updatedAt: enriched.updatedAt,
      isFallback: true,
      history: enriched.history,
      data: enriched,
    });
  }

  // 5. Safe baseline if disk was also unavailable
  const baselineRate = 455.21;
  const baselineData: ExchangeRateData = {
    rate: baselineRate,
    buyRate: 451.46,
    currency: "USD",
    baseCurrency: "CRC",
    source: "Banco Central de Costa Rica (BCCR)",
    date: getCostaRicaDateString(),
    override: false,
    cached: false,
    isFallback: true,
    updatedAt: new Date().toISOString(),
    lastSyncAt: new Date().toISOString(),
    shippingRates: {
      ratePerLbUSD: 4.50,
      ratePerCubicFootUSD: 15.00,
      ratePerLbCRC: Math.round(4.50 * baselineRate),
      ratePerCubicFootCRC: Math.round(15.00 * baselineRate),
      updatedAt: null,
    },
  };

  const enriched = await attachHistoryAndCount(baselineData);
  const response = NextResponse.json({
    success: true,
    date: enriched.date,
    buyRate: enriched.buyRate,
    sellRate: enriched.rate,
    source: enriched.source,
    updatedAt: enriched.updatedAt,
    isFallback: true,
    history: enriched.history,
    data: enriched,
  });
  response.headers.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
  return response;
}

export async function POST(request: Request) {
  const auth = await requireStealthPermission({ screen: "exchange_rate" });
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json();
    const { action, rate, buyRate, override, notes } = body || {};

    const current = await readPersistentCache();

    // Action 0: Master updates Freight & Import Rates (lb & cubic feet in USD or CRC independently)
    if (action === "update_shipping_rates") {
      const activeRate = current?.rate ?? 515;
      let newLbUSD: number | undefined = undefined;
      let newCuFtUSD: number | undefined = undefined;

      const parsedLbUSD = body.ratePerLbUSD !== undefined && body.ratePerLbUSD !== null && body.ratePerLbUSD !== "" ? parseFloat(String(body.ratePerLbUSD)) : NaN;
      const parsedLbCRC = body.ratePerLbCRC !== undefined && body.ratePerLbCRC !== null && body.ratePerLbCRC !== "" ? parseFloat(String(body.ratePerLbCRC)) : NaN;
      if (!isNaN(parsedLbUSD) && parsedLbUSD > 0) {
        newLbUSD = Number(parsedLbUSD.toFixed(2));
      } else if (!isNaN(parsedLbCRC) && parsedLbCRC > 0) {
        newLbUSD = Number((parsedLbCRC / activeRate).toFixed(2));
      }

      const parsedCuFtUSD = body.ratePerCubicFootUSD !== undefined && body.ratePerCubicFootUSD !== null && body.ratePerCubicFootUSD !== "" ? parseFloat(String(body.ratePerCubicFootUSD)) : NaN;
      const parsedCuFtCRC = body.ratePerCubicFootCRC !== undefined && body.ratePerCubicFootCRC !== null && body.ratePerCubicFootCRC !== "" ? parseFloat(String(body.ratePerCubicFootCRC)) : NaN;
      if (!isNaN(parsedCuFtUSD) && parsedCuFtUSD > 0) {
        newCuFtUSD = Number(parsedCuFtUSD.toFixed(2));
      } else if (!isNaN(parsedCuFtCRC) && parsedCuFtCRC > 0) {
        newCuFtUSD = Number((parsedCuFtCRC / activeRate).toFixed(2));
      }

      const finalLbUSD = newLbUSD ?? current?.shippingRates?.ratePerLbUSD ?? 4.50;
      const finalCuFtUSD = newCuFtUSD ?? current?.shippingRates?.ratePerCubicFootUSD ?? 15.00;

      await prisma.logisticsRateConfig.upsert({
        where: { id: "rates-config" },
        update: {
          shippingRatePerLbUSD: finalLbUSD,
          shippingRatePerCubicFootUSD: finalCuFtUSD,
          shippingRatesUpdatedAt: new Date(),
        },
        create: {
          id: "rates-config",
          cachedExchangeRateCRC: activeRate,
          shippingRatePerLbUSD: finalLbUSD,
          shippingRatePerCubicFootUSD: finalCuFtUSD,
          shippingRatesUpdatedAt: new Date(),
        },
      });

      memoryCache = null;
      const updated = await readPersistentCache();

      if (!IS_SERVERLESS && updated) {
        try {
          fs.writeFileSync(PERSISTENT_CACHE_PATH, JSON.stringify(updated, null, 2), "utf-8");
        } catch {}
      }

      await recordAuditLog({
        actorId: auth.session.userId,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "UPDATE_PRODUCT_PRICE" as any,
        entityType: "SYSTEM" as any,
        entityId: "shipping-rates-config",
        newData: { shippingRatePerLbUSD: finalLbUSD, shippingRatePerCubicFootUSD: finalCuFtUSD },
        details: `Actualización de tarifas de flete internacional por Master: $${finalLbUSD}/lb, $${finalCuFtUSD}/ft³`,
      });

      return NextResponse.json({
        success: true,
        message: "Tarifas de flete (libras y pies cúbicos) actualizadas exitosamente.",
        data: updated,
      });
    }

    // Action 1: Force live sync with BCCR and disable manual override
    if (action === "sync_live") {
      const live = await fetchLiveBccrRate();
      if (!live) {
        return NextResponse.json(
          {
            success: false,
            error: "No se pudo conectar con los servidores oficiales del BCCR ni proveedores de respaldo.",
          },
          { status: 502 }
        );
      }

      const syncedData: ExchangeRateData = {
        rate: live.rate,
        buyRate: live.buyRate,
        currency: "USD",
        baseCurrency: "CRC",
        source: "Banco Central de Costa Rica (BCCR)",
        date: live.date,
        override: false,
        cached: false,
        updatedAt: new Date().toISOString(),
        lastSyncAt: new Date().toISOString(),
        diagnostics: live.diagnostics,
      };

      await Promise.all([
        writePersistentCache(syncedData),
        retainDailyExchangeRate({
          date: getCostaRicaDateString(),
          buyRate: live.buyRate,
          sellRate: live.rate,
          source: live.source,
        }),
      ]);
      memoryCache = {
        data: syncedData,
        fetchedAt: Date.now(),
      };

      await recordAuditLog({
        actorId: auth.session.userId,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "UPDATE_PRODUCT_PRICE" as any,
        entityType: "SYSTEM" as any,
        entityId: "live-exchange-rate",
        oldData: current ? { rate: current.rate, override: current.override } : null,
        newData: { rate: live.rate, override: false, source: syncedData.source },
        details: `Sincronización manual en vivo con BCCR ejecutada por Master: ₡${live.rate}`,
      });

      return NextResponse.json({
        success: true,
        message: "Tipo de cambio sincronizado en vivo exitosamente con el BCCR.",
        data: syncedData,
      });
    }

    // Action 2: Manual override or mode toggle
    const isOverride = override !== undefined ? Boolean(override) : true;

    let newRate = current?.rate ?? 454.56;
    if (rate !== undefined) {
      const numRate = Number(rate);
      if (isNaN(numRate) || numRate < 300 || numRate > 1500) {
        return NextResponse.json(
          { success: false, error: "Tasa de cambio de venta inválida (debe ser un número entre 300 y 1500 CRC)." },
          { status: 400 }
        );
      }
      newRate = Number(numRate.toFixed(2));
    }

    let newBuyRate = current?.buyRate ?? Number((newRate - 5.21).toFixed(2));
    if (buyRate !== undefined) {
      const numBuy = Number(buyRate);
      if (!isNaN(numBuy) && numBuy > 300 && numBuy < 1500) {
        newBuyRate = Number(numBuy.toFixed(2));
      }
    }

    const updatedData: ExchangeRateData = {
      rate: newRate,
      buyRate: newBuyRate,
      currency: "USD",
      baseCurrency: "CRC",
      source: isOverride ? "Manual (Backdoor Admin)" : "Banco Central de Costa Rica (BCCR)",
      date: getCostaRicaDateString(),
      override: isOverride,
      cached: false,
      updatedAt: new Date().toISOString(),
      notes: notes !== undefined ? String(notes).trim() : current?.notes,
    };

    await writePersistentCache(updatedData);
    memoryCache = {
      data: updatedData,
      fetchedAt: Date.now(),
    };

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "UPDATE_PRODUCT_PRICE" as any,
      entityType: "SYSTEM" as any,
      entityId: "live-exchange-rate",
      oldData: current ? { rate: current.rate, buyRate: current.buyRate, override: current.override } : null,
      newData: { rate: newRate, buyRate: newBuyRate, override: isOverride, notes: updatedData.notes },
      details: isOverride
        ? `Ajuste manual del valor del dólar por Master: ₡${newRate} (Compra: ₡${newBuyRate})`
        : `Cambio a sincronización automática BCCR por Master (₡${newRate})`,
    });

    return NextResponse.json({
      success: true,
      message: isOverride
        ? "Valor manual del dólar guardado exitosamente."
        : "Modo automático con BCCR activado exitosamente.",
      data: updatedData,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Error al actualizar tipo de cambio" },
      { status: 500 }
    );
  }
}
