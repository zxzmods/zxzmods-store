import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";

const CACHE_MAX_AGE_MS = 4 * 60 * 60 * 1000; // 4 hours

export interface HistoricalRatePoint {
  date: string; // YYYY-MM-DD (America/Costa_Rica)
  buyRate: number;
  sellRate: number;
}

export interface ExchangeRateHistoryPayload {
  days: number;
  points: HistoricalRatePoint[];
  minSell: number;
  maxSell: number;
  avgSell: number;
  changeAmount: number;
  changePercent: number;
}

export interface RetainedDateRateResult {
  date: string; // Normalized YYYY-MM-DD
  buyRate: number;
  sellRate: number;
  source: string;
  retained: boolean; // True when exact date was stored/fetched from BccrExchangeRate
  isFallback: boolean; // True when fell back to nearest prior date or live rate
}

/**
 * Returns YYYY-MM-DD in America/Costa_Rica (UTC-6).
 * Accepts Date, YYYY-MM-DD string, ISO timestamp, or undefined (defaults to today CR).
 */
export function getCostaRicaDateString(input?: Date | string | null): string {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return formatDateInCR(parsed);
    }
  } else if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return formatDateInCR(input);
  }
  return formatDateInCR(new Date());
}

function formatDateInCR(d: Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Costa_Rica",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export async function retainDailyExchangeRate(params: {
  date: string;
  buyRate: number;
  sellRate: number;
  source?: string;
}): Promise<void> {
  const { date, buyRate, sellRate, source = "BCCR" } = params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  if (!Number.isFinite(sellRate) || sellRate <= 300 || sellRate >= 1500) return;
  const safeBuy =
    Number.isFinite(buyRate) && buyRate > 300 && buyRate < 1500
      ? Number(buyRate.toFixed(2))
      : Number((sellRate - 4).toFixed(2));
  const safeSell = Number(sellRate.toFixed(2));

  try {
    await prisma.bccrExchangeRate.upsert({
      where: { date },
      update: {
        buyRate: safeBuy,
        sellRate: safeSell,
        source,
      },
      create: {
        date,
        buyRate: safeBuy,
        sellRate: safeSell,
        source,
      },
    });
  } catch (err) {
    console.warn("[BCCR_RETAIN_ERROR]:", err);
  }
}

async function fetchLivePairFromProviders(): Promise<{
  sellRate: number;
  buyRate: number;
  date: string;
  source: string;
} | null> {
  const today = getCostaRicaDateString();
  const endpoints: Array<{
    url: string;
    source: string;
    extract: (json: any) => { sell: number; buy: number; date: string } | null;
  }> = [
    {
      url: "https://api.hacienda.go.cr/indicadores/tc/dolar",
      source: "Ministerio de Hacienda (BCCR)",
      extract: (json) => {
        if (json?.venta?.valor !== undefined) {
          const sell = Number(json.venta.valor);
          const buy = Number(json?.compra?.valor ?? sell - 4);
          const date = String(json.venta.fecha || "").slice(0, 10) || today;
          return { sell, buy, date };
        }
        return null;
      },
    },
    {
      url: "https://tipodecambio.paginasweb.cr/api",
      source: "PaginasWeb CR (BCCR)",
      extract: (json) => {
        if (json?.venta !== undefined) {
          const sell = Number(json.venta);
          const buy = Number(json?.compra ?? sell - 4);
          let date = today;
          if (typeof json.fecha === "string" && json.fecha.includes("/")) {
            const parts = json.fecha.split("/");
            if (parts.length === 3) {
              date = `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
            }
          }
          return { sell, buy, date };
        }
        return null;
      },
    },
    {
      url: "https://api.hacienda.go.cr/indicadores/tc",
      source: "Ministerio de Hacienda General",
      extract: (json) => {
        if (json?.dolar?.venta?.valor !== undefined) {
          const sell = Number(json.dolar.venta.valor);
          const buy = Number(json?.dolar?.compra?.valor ?? sell - 4);
          const date = String(json.dolar.venta.fecha || "").slice(0, 10) || today;
          return { sell, buy, date };
        }
        return null;
      },
    },
    {
      url: "https://open.er-api.com/v6/latest/USD",
      source: "Open Exchange Rate API",
      extract: (json) => {
        if (json?.rates?.CRC !== undefined) {
          const mid = Number(json.rates.CRC);
          return {
            sell: Number((mid + 1.85).toFixed(2)),
            buy: Number((mid - 1.9).toFixed(2)),
            date: today,
          };
        }
        return null;
      },
    },
  ];

  for (const ep of endpoints) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(ep.url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; ZxZ-Mods/1.0)",
        },
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const json = await res.json();
        const extracted = ep.extract(json);
        if (
          extracted &&
          Number.isFinite(extracted.sell) &&
          extracted.sell > 300 &&
          extracted.sell < 1500
        ) {
          const sellRate = Number(extracted.sell.toFixed(2));
          const buyRate =
            Number.isFinite(extracted.buy) && extracted.buy > 300 && extracted.buy < 1500
              ? Number(extracted.buy.toFixed(2))
              : Number((sellRate - 4).toFixed(2));
          return {
            sellRate,
            buyRate,
            date: /^\d{4}-\d{2}-\d{2}$/.test(extracted.date) ? extracted.date : today,
            source: ep.source,
          };
        }
      }
    } catch {}
  }
  return null;
}

/**
 * Fetches official historical BCCR buy/sell rate for a specific YYYY-MM-DD date
 * via https://tipodecambio.paginasweb.cr/api/DD/MM/YYYY and retains it in BccrExchangeRate.
 */
export async function fetchHistoricalBccrRate(
  dateStr: string
): Promise<{ date: string; buyRate: number; sellRate: number; source: string } | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [yyyy, mm, dd] = dateStr.split("-");
  const url = `https://tipodecambio.paginasweb.cr/api/${dd}/${mm}/${yyyy}`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; ZxZ-Mods/1.0)",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timeoutId);
    if (!res.ok) return null;

    const json = await res.json();
    const sell = Number(json?.venta);
    const buy = Number(json?.compra ?? sell - 4);
    if (Number.isFinite(sell) && sell > 300 && sell < 1500) {
      const sellRate = Number(sell.toFixed(2));
      const buyRate =
        Number.isFinite(buy) && buy > 300 && buy < 1500
          ? Number(buy.toFixed(2))
          : Number((sellRate - 4).toFixed(2));
      const source = "BCCR Histórico (PaginasWeb CR)";
      await retainDailyExchangeRate({ date: dateStr, buyRate, sellRate, source });
      return { date: dateStr, buyRate, sellRate, source };
    }
  } catch {}
  return null;
}

/**
 * Dollar Price Retention Lookup:
 * Returns the exact BCCR dollar rate for any selected payment/expense/income date.
 * 1) Checks BccrExchangeRate table for exact date (instant).
 * 2) If date === today, syncs live BCCR and persists in BccrExchangeRate.
 * 3) If date < today, fetches historical BCCR rate for that day and persists permanently.
 * 4) If offline/unavailable, falls back to nearest retained date <= target date, then live/cached rate.
 */
export async function getExchangeRateForDate(
  dateInput?: Date | string | null
): Promise<RetainedDateRateResult> {
  const todayStr = getCostaRicaDateString();
  const requestedStr = getCostaRicaDateString(dateInput);
  // Future dates clamp to today's rate
  const targetStr = requestedStr > todayStr ? todayStr : requestedStr;

  try {
    // 1. Check retained daily DB table for exact date
    const exact = await prisma.bccrExchangeRate.findUnique({
      where: { date: targetStr },
    });
    if (exact && exact.sellRate > 300 && exact.sellRate < 1500) {
      return {
        date: exact.date,
        buyRate: Number(exact.buyRate.toFixed(2)),
        sellRate: Number(exact.sellRate.toFixed(2)),
        source: exact.source || "BCCR (Retenido en DB)",
        retained: true,
        isFallback: false,
      };
    }

    // 2. If today, fetch live (or respect active manual override) and retain
    if (targetStr === todayStr) {
      const dbConfig = await prisma.logisticsRateConfig.findUnique({
        where: { id: "rates-config" },
      });
      if (
        dbConfig?.useManualExchangeRate &&
        typeof dbConfig.manualExchangeRateCRC === "number" &&
        dbConfig.manualExchangeRateCRC > 300
      ) {
        const sellRate = Number(dbConfig.manualExchangeRateCRC.toFixed(2));
        const buyRate = Number((sellRate - 4).toFixed(2));
        return {
          date: todayStr,
          buyRate,
          sellRate,
          source: "Manual (Backdoor Admin)",
          retained: false,
          isFallback: false,
        };
      }

      const live = await fetchLivePairFromProviders();
      if (live) {
        await retainDailyExchangeRate({
          date: todayStr,
          buyRate: live.buyRate,
          sellRate: live.sellRate,
          source: live.source,
        });
        return {
          date: todayStr,
          buyRate: live.buyRate,
          sellRate: live.sellRate,
          source: live.source,
          retained: true,
          isFallback: false,
        };
      }
    }

    // 3. Past date missing from DB -> fetch historical official BCCR rate & retain permanently
    if (targetStr < todayStr) {
      const hist = await fetchHistoricalBccrRate(targetStr);
      if (hist) {
        return {
          date: hist.date,
          buyRate: hist.buyRate,
          sellRate: hist.sellRate,
          source: hist.source,
          retained: true,
          isFallback: false,
        };
      }
    }

    // 4. Fallback: nearest retained date on or before targetStr
    const nearest = await prisma.bccrExchangeRate.findFirst({
      where: { date: { lte: targetStr } },
      orderBy: { date: "desc" },
    });
    if (nearest && nearest.sellRate > 300 && nearest.sellRate < 1500) {
      return {
        date: nearest.date,
        buyRate: Number(nearest.buyRate.toFixed(2)),
        sellRate: Number(nearest.sellRate.toFixed(2)),
        source: `${nearest.source || "BCCR"} (${nearest.date})`,
        retained: true,
        isFallback: true,
      };
    }
  } catch (err) {
    console.warn("[GET_EXCHANGE_RATE_FOR_DATE_ERROR]:", err);
  }

  // 5. Final fallback: active BCCR / cached rate
  const fallbackSell = await getBccrSellRate();
  return {
    date: targetStr,
    buyRate: Number((fallbackSell - 4).toFixed(2)),
    sellRate: fallbackSell,
    source: "Respaldo local",
    retained: false,
    isFallback: true,
  };
}

/**
 * Returns real historical BCCR rates for the last `days` (7 | 14 | 30) in Costa Rica time.
 * Queries BccrExchangeRate first and backfills ONLY missing dates in parallel batches of 8.
 */
export async function getExchangeRateHistory(
  daysRaw: number = 14
): Promise<ExchangeRateHistoryPayload> {
  const days = daysRaw === 7 ? 7 : daysRaw === 30 ? 30 : 14;
  const todayStr = getCostaRicaDateString();

  const windowDates: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    windowDates.push(shiftDateString(todayStr, -i));
  }
  const startStr = windowDates[0];

  const existingRows = await prisma.bccrExchangeRate.findMany({
    where: {
      date: {
        gte: startStr,
        lte: todayStr,
      },
    },
    orderBy: { date: "asc" },
  });

  const byDate = new Map<string, HistoricalRatePoint>();
  for (const row of existingRows) {
    byDate.set(row.date, {
      date: row.date,
      buyRate: Number(row.buyRate.toFixed(2)),
      sellRate: Number(row.sellRate.toFixed(2)),
    });
  }

  const missingDates = windowDates.filter((d) => !byDate.has(d));

  // Backfill missing dates in parallel batches of 8
  const BATCH_SIZE = 8;
  for (let i = 0; i < missingDates.length; i += BATCH_SIZE) {
    const batch = missingDates.slice(i, i + BATCH_SIZE);
    const fetched = await Promise.all(
      batch.map(async (d) => {
        if (d === todayStr) {
          const live = await fetchLivePairFromProviders();
          if (live) {
            await retainDailyExchangeRate({
              date: todayStr,
              buyRate: live.buyRate,
              sellRate: live.sellRate,
              source: live.source,
            });
            return { date: todayStr, buyRate: live.buyRate, sellRate: live.sellRate };
          }
          return null;
        }
        const hist = await fetchHistoricalBccrRate(d);
        return hist
          ? { date: hist.date, buyRate: hist.buyRate, sellRate: hist.sellRate }
          : null;
      })
    );
    for (const pt of fetched) {
      if (pt) byDate.set(pt.date, pt);
    }
  }

  const points: HistoricalRatePoint[] = windowDates
    .map((d) => byDate.get(d))
    .filter((pt): pt is HistoricalRatePoint => Boolean(pt));

  if (points.length === 0) {
    const fallbackSell = await getBccrSellRate();
    points.push({
      date: todayStr,
      buyRate: Number((fallbackSell - 4).toFixed(2)),
      sellRate: fallbackSell,
    });
  }

  const sells = points.map((p) => p.sellRate);
  const minSell = Number(Math.min(...sells).toFixed(2));
  const maxSell = Number(Math.max(...sells).toFixed(2));
  const avgSell = Number(
    (sells.reduce((sum, v) => sum + v, 0) / sells.length).toFixed(2)
  );
  const firstSell = points[0].sellRate;
  const lastSell = points[points.length - 1].sellRate;
  const changeAmount = Number((lastSell - firstSell).toFixed(2));
  const changePercent =
    firstSell > 0 ? Number(((changeAmount / firstSell) * 100).toFixed(2)) : 0;

  return {
    days,
    points,
    minSell,
    maxSell,
    avgSell,
    changeAmount,
    changePercent,
  };
}

/**
 * Returns the active BCCR Sell Exchange Rate (Colones per $1 USD)
 * from the database (LogisticsRateConfig), live BCCR API, or persistent cache.
 */
export async function getBccrSellRate(): Promise<number> {
  try {
    const dbConfig = await prisma.logisticsRateConfig.findUnique({
      where: { id: "rates-config" },
    });

    // 1. Honor manual override unconditionally if enabled in the Backdoor
    if (
      dbConfig?.useManualExchangeRate &&
      typeof dbConfig.manualExchangeRateCRC === "number" &&
      dbConfig.manualExchangeRateCRC > 300 &&
      dbConfig.manualExchangeRateCRC < 1500
    ) {
      return Number(dbConfig.manualExchangeRateCRC.toFixed(2));
    }

    // 2. If cachedExchangeRateCRC was recently synced, return it
    const updatedAtMs = dbConfig?.exchangeRateUpdatedAt
      ? new Date(dbConfig.exchangeRateUpdatedAt).getTime()
      : 0;
    const isFresh = updatedAtMs > 0 && Date.now() - updatedAtMs < CACHE_MAX_AGE_MS;

    if (
      isFresh &&
      typeof dbConfig?.cachedExchangeRateCRC === "number" &&
      dbConfig.cachedExchangeRateCRC > 300 &&
      dbConfig.cachedExchangeRateCRC < 1500
    ) {
      return Number(dbConfig.cachedExchangeRateCRC.toFixed(2));
    }

    // 3. Fetch fresh live BCCR rate and persist to both LogisticsRateConfig & BccrExchangeRate
    const live = await fetchLivePairFromProviders();
    if (live) {
      try {
        await Promise.all([
          prisma.logisticsRateConfig.upsert({
            where: { id: "rates-config" },
            update: {
              cachedExchangeRateCRC: live.sellRate,
              exchangeRateUpdatedAt: new Date(),
            },
            create: {
              id: "rates-config",
              cachedExchangeRateCRC: live.sellRate,
              useManualExchangeRate: false,
              exchangeRateUpdatedAt: new Date(),
            },
          }),
          retainDailyExchangeRate({
            date: getCostaRicaDateString(),
            buyRate: live.buyRate,
            sellRate: live.sellRate,
            source: live.source,
          }),
        ]);
      } catch {}
      return live.sellRate;
    }

    // 4. Fallback to cached DB rate if live providers timed out
    if (
      typeof dbConfig?.cachedExchangeRateCRC === "number" &&
      dbConfig.cachedExchangeRateCRC > 300 &&
      dbConfig.cachedExchangeRateCRC < 1500
    ) {
      return Number(dbConfig.cachedExchangeRateCRC.toFixed(2));
    }
  } catch {}

  try {
    const cachePaths = [
      path.join(process.cwd(), ".cache", "live_exchange_rate.json"),
      path.join(process.cwd(), "src", "data", "live_exchange_rate.json"),
    ];
    for (const cachePath of cachePaths) {
      if (fs.existsSync(cachePath)) {
        const parsed = JSON.parse(fs.readFileSync(cachePath, "utf-8"));
        if (typeof parsed?.rate === "number" && parsed.rate > 300 && parsed.rate < 1500) {
          return Number(parsed.rate.toFixed(2));
        }
      }
    }
  } catch {}

  return 455.21;
}

export async function getLiveExchangeRate(): Promise<{ rate: number }> {
  const rate = await getBccrSellRate();
  return { rate };
}
