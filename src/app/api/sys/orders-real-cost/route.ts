import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStealthSession } from "@/lib/stealthAuth";
import { getLiveExchangeRate, getExchangeRateForDate } from "@/lib/exchangeRate";
import { computeProductLivePricing } from "@/lib/productPricing";
import { parseComboItemLine, normalizeComboQuantity } from "@/lib/comboItems";
import { recordAuditLog } from "@/lib/audit";
import { resolvePrimaryPaymentDate, toCostaRicaDateParts } from "@/lib/paymentDates";

export const dynamic = "force-dynamic";

function computeReverseVat13(grossCRC: number): { subtotalCRC: number; taxCRC: number } {
  const safeGross = Math.max(0, Number(grossCRC) || 0);
  const subtotalCRC = Math.round((safeGross / 1.13) * 100) / 100;
  const taxCRC = Math.round((safeGross - subtotalCRC) * 100) / 100;
  return { subtotalCRC, taxCRC };
}

export async function GET(request: Request) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const includeQuotations = searchParams.get("includeQuotations") === "true";

    const [orders, products, combos, ratesConfig, entries] = await Promise.all([
      prisma.order.findMany({
        where: {
          status: {
            notIn: ["CANCELLED", "REJECTED"],
          },
        },
        include: {
          user: {
            select: {
              id: true,
              displayName: true,
              email: true,
              phoneNumber: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.product.findMany({
        select: {
          id: true,
          sku: true,
          slug: true,
          nameEs: true,
          nameEn: true,
          brandName: true,
          imageUrl: true,
          priceCRC: true,
          profitCRC: true,
          processingPriceD: true,
          processingPriceCRC: true,
          supplierLastPriceUSD: true,
          dealerDiscountPercent: true,
          shippingPriceD: true,
          shippingPriceCRC: true,
          shippingWeightLb: true,
          lockedExchangeRate: true,
        },
      }),
      prisma.combo.findMany({
        select: {
          id: true,
          slug: true,
          titleEs: true,
          titleEn: true,
          imageUrl: true,
          priceCRC: true,
          itemsJson: true,
        },
      }),
      prisma.logisticsRateConfig.findUnique({
        where: { id: "rates-config" },
      }),
      prisma.orderRealCostEntry.findMany({
        orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
      }),
    ]);

    const liveRateInfo = await getLiveExchangeRate().catch(() => ({ rate: 455.21 }));
    const sellRate =
      ratesConfig?.useManualExchangeRate && ratesConfig?.manualExchangeRateCRC
        ? ratesConfig.manualExchangeRateCRC
        : liveRateInfo.rate || ratesConfig?.cachedExchangeRateCRC || 455.21;

    const shippingRatePerLbUSD = ratesConfig?.shippingRatePerLbUSD ?? 4.5;
    const shippingRatePerCuFtUSD = ratesConfig?.shippingRatePerCubicFootUSD ?? 15.0;

    const prodMap = new Map<string, (typeof products)[number]>();
    for (const p of products) {
      if (p.id) prodMap.set(p.id.toLowerCase(), p);
      if (p.sku) prodMap.set(p.sku.toLowerCase(), p);
      if (p.slug) prodMap.set(p.slug.toLowerCase(), p);
    }
    const comboMap = new Map<string, (typeof combos)[number]>();
    for (const c of combos) {
      if (c.id) comboMap.set(c.id.toLowerCase(), c);
      if (c.slug) comboMap.set(c.slug.toLowerCase(), c);
    }

    const entriesByOrderMap = new Map<string, typeof entries>();
    for (const entry of entries) {
      const list = entriesByOrderMap.get(entry.orderId) || [];
      list.push(entry);
      entriesByOrderMap.set(entry.orderId, list);
    }

    let totalRealProductCostCRC = 0;
    let totalProjectedProductCostCRC = 0;
    let totalRealShippingCostCRC = 0;
    let totalProjectedShippingCostCRC = 0;
    let totalShippingTaxInFavorCRC = 0;
    let totalProductTaxInFavorCRC = 0;
    let totalShippingNetExclTaxCRC = 0;
    let totalWeightLb = 0;
    let ordersCompleteCount = 0;
    let ordersPartialCount = 0;
    let ordersPendingCount = 0;

    const monthlyMap = new Map<
      string,
      {
        monthKey: string;
        realProductCostCRC: number;
        realShippingCostCRC: number;
        shippingTaxInFavorCRC: number;
        weightLb: number;
        entriesCount: number;
      }
    >();

    for (const entry of entries) {
      const crParts = toCostaRicaDateParts(entry.paidAt);
      const monthKey = `${crParts.year}-${String(crParts.month + 1).padStart(2, "0")}`;
      const bucket = monthlyMap.get(monthKey) || {
        monthKey,
        realProductCostCRC: 0,
        realShippingCostCRC: 0,
        shippingTaxInFavorCRC: 0,
        weightLb: 0,
        entriesCount: 0,
      };
      bucket.entriesCount += 1;
      if (entry.entryType === "SHIPPING_COST") {
        bucket.realShippingCostCRC += entry.amountCRC;
        bucket.shippingTaxInFavorCRC += entry.taxInFavorCRC;
        bucket.weightLb += entry.weightLb || 0;
      } else {
        bucket.realProductCostCRC += entry.amountCRC;
      }
      monthlyMap.set(monthKey, bucket);
    }

    const enrichedOrders = [];

    for (const order of orders) {
      const statusUpper = String(order.status || "").toUpperCase();
      const orderEntries = entriesByOrderMap.get(order.id) || [];

      if (statusUpper === "COTIZACION" && !includeQuotations && orderEntries.length === 0) {
        continue;
      }

      let rawItems: any[] = [];
      try {
        const parsed =
          typeof order.itemsJson === "string" ? JSON.parse(order.itemsJson) : order.itemsJson;
        if (Array.isArray(parsed)) rawItems = parsed;
      } catch {}

      let parsedDocs: any = {};
      if (order.serviceDocumentsJson) {
        try {
          parsedDocs =
            typeof order.serviceDocumentsJson === "string"
              ? JSON.parse(order.serviceDocumentsJson)
              : order.serviceDocumentsJson;
        } catch {}
      }

      let projectedProductCostCRC = 0;
      let projectedProductCostUSD = 0;
      let projectedShippingCostCRC = 0;
      let projectedShippingCostUSD = 0;
      let projectedWeightLb = 0;

      const orderItems = rawItems.map((it, idx) => {
        const qty = Math.max(1, Number(it?.quantity) || 1);
        const rawId = String(it?.id || "").split("__")[0].toLowerCase().trim();
        const skuKey = String(it?.sku || "").toLowerCase().trim();
        const slugKey = String(it?.slug || "").toLowerCase().trim();
        const itemKey = String(it?.id || it?.sku || `item_${idx}`);

        const matchedCombo =
          (rawId ? comboMap.get(rawId) : undefined) ||
          (slugKey ? comboMap.get(slugKey) : undefined) ||
          (skuKey ? comboMap.get(skuKey) : undefined);

        const matchedProd = !matchedCombo
          ? (rawId ? prodMap.get(rawId) : undefined) ||
            (skuKey ? prodMap.get(skuKey) : undefined) ||
            (slugKey ? prodMap.get(slugKey) : undefined)
          : undefined;

        let unitProjProdCRC = 0;
        let unitProjProdUSD = 0;
        let unitProjShipCRC = 0;
        let unitProjShipUSD = 0;
        let unitWeightLb = 0;

        if (matchedProd) {
          const live = computeProductLivePricing(matchedProd, sellRate);
          unitProjProdCRC = Math.max(0, Math.round(live.livePPriceCRC));
          unitProjProdUSD = Number(live.pPriceUSD.toFixed(2));
          unitProjShipCRC = Math.max(0, Math.round(live.liveSPriceCRC));
          unitProjShipUSD = Number(live.sPriceUSD.toFixed(2));
          unitWeightLb = matchedProd.shippingWeightLb || 0;
        } else if (matchedCombo && matchedCombo.itemsJson) {
          try {
            const compList = JSON.parse(matchedCombo.itemsJson);
            if (Array.isArray(compList)) {
              for (const comp of compList) {
                let compProd = null;
                let compQty = 1;
                if (typeof comp === "object" && comp !== null) {
                  compQty = normalizeComboQuantity(comp.comboQuantity ?? comp.quantity ?? 1);
                  compProd =
                    prodMap.get(String(comp.id || "").toLowerCase()) ||
                    prodMap.get(String(comp.sku || "").toLowerCase()) ||
                    prodMap.get(String(comp.slug || "").toLowerCase());
                } else if (typeof comp === "string") {
                  const parsed = parseComboItemLine(comp);
                  compQty = parsed.quantity;
                  if (parsed.sku) {
                    compProd = prodMap.get(parsed.sku.toLowerCase());
                  }
                }
                if (compProd) {
                  const cLive = computeProductLivePricing(compProd, sellRate);
                  unitProjProdCRC += Math.max(0, Math.round(cLive.livePPriceCRC)) * compQty;
                  unitProjProdUSD += cLive.pPriceUSD * compQty;
                  unitProjShipCRC += Math.max(0, Math.round(cLive.liveSPriceCRC)) * compQty;
                  unitProjShipUSD += cLive.sPriceUSD * compQty;
                  unitWeightLb += (compProd.shippingWeightLb || 0) * compQty;
                }
              }
            }
          } catch {}
        }

        if (unitProjProdCRC === 0) {
          const saleUnit = Number(it?.priceCRC || 0);
          const estNet = Math.round(saleUnit / 1.13);
          unitProjProdCRC = Math.round(estNet * 0.6);
          unitProjProdUSD = Number((unitProjProdCRC / sellRate).toFixed(2));
          unitProjShipCRC = Math.round(estNet * 0.1);
          unitProjShipUSD = Number((unitProjShipCRC / sellRate).toFixed(2));
        }

        const lineProjProdCRC = unitProjProdCRC * qty;
        const lineProjProdUSD = Number((unitProjProdUSD * qty).toFixed(2));
        const lineProjShipCRC = unitProjShipCRC * qty;
        const lineProjShipUSD = Number((unitProjShipUSD * qty).toFixed(2));
        const lineWeightLb = Number((unitWeightLb * qty).toFixed(2));

        projectedProductCostCRC += lineProjProdCRC;
        projectedProductCostUSD += lineProjProdUSD;
        projectedShippingCostCRC += lineProjShipCRC;
        projectedShippingCostUSD += lineProjShipUSD;
        projectedWeightLb += lineWeightLb;

        const itemProductEntries = orderEntries.filter(
          (e) =>
            e.entryType === "PRODUCT_COST" &&
            (e.itemKey === itemKey || (it?.sku && e.itemSku === it.sku))
        );
        const itemShippingEntries = orderEntries.filter(
          (e) =>
            e.entryType === "SHIPPING_COST" &&
            (e.itemKey === itemKey || (it?.sku && e.itemSku === it.sku))
        );

        const realItemProdCRC = itemProductEntries.reduce((s, e) => s + e.amountCRC, 0);
        const realItemProdUSD = itemProductEntries.reduce((s, e) => s + e.amountUSD, 0);
        const realItemShipCRC = itemShippingEntries.reduce((s, e) => s + e.amountCRC, 0);
        const realItemShipTaxCRC = itemShippingEntries.reduce((s, e) => s + e.taxInFavorCRC, 0);

        return {
          itemKey,
          id: it?.id || null,
          sku: it?.sku || matchedProd?.sku || matchedCombo?.slug || `ITM-${idx + 1}`,
          title:
            it?.nameEs ||
            it?.titleEs ||
            it?.name ||
            it?.title ||
            matchedProd?.nameEs ||
            matchedCombo?.titleEs ||
            `Artículo ${idx + 1}`,
          nameEs:
            it?.nameEs ||
            it?.titleEs ||
            matchedProd?.nameEs ||
            matchedCombo?.titleEs ||
            it?.name ||
            it?.title ||
            `Artículo ${idx + 1}`,
          nameEn:
            it?.nameEn ||
            it?.titleEn ||
            matchedProd?.nameEn ||
            matchedCombo?.titleEn ||
            it?.name ||
            it?.title ||
            `Item ${idx + 1}`,
          brand: it?.brand || matchedProd?.brandName || (matchedCombo ? "ZxZ Mods" : null),
          imageUrl:
            it?.imageUrl ||
            matchedProd?.imageUrl ||
            matchedCombo?.imageUrl ||
            "/images/logo.png",
          quantity: qty,
          parametersSummary: it?.parametersSummary || null,
          projectedProductCostCRC: lineProjProdCRC,
          projectedProductCostUSD: lineProjProdUSD,
          projectedShippingCostCRC: lineProjShipCRC,
          projectedShippingCostUSD: lineProjShipUSD,
          projectedWeightLb: lineWeightLb,
          realProductCostCRC: Math.round(realItemProdCRC),
          realProductCostUSD: Number(realItemProdUSD.toFixed(2)),
          realShippingCostCRC: Math.round(realItemShipCRC),
          realShippingTaxInFavorCRC: Math.round(realItemShipTaxCRC),
          entriesCount: itemProductEntries.length + itemShippingEntries.length,
        };
      });

      const productEntries = orderEntries.filter((e) => e.entryType === "PRODUCT_COST");
      const shippingEntries = orderEntries.filter((e) => e.entryType === "SHIPPING_COST");

      const legacyCustomCostCRC =
        productEntries.length === 0 &&
        typeof parsedDocs?.orderPartsCostCRC === "number" &&
        parsedDocs.orderPartsCostCRC > 0
          ? Math.round(parsedDocs.orderPartsCostCRC)
          : 0;

      const realProductCostCRC =
        productEntries.length > 0
          ? Math.round(productEntries.reduce((s, e) => s + e.amountCRC, 0))
          : legacyCustomCostCRC;
      const realProductCostUSD =
        productEntries.length > 0
          ? Number(productEntries.reduce((s, e) => s + e.amountUSD, 0).toFixed(2))
          : Number((legacyCustomCostCRC / sellRate).toFixed(2));

      const realShippingCostCRC = Math.round(
        shippingEntries.reduce((s, e) => s + e.amountCRC, 0)
      );
      const realShippingCostUSD = Number(
        shippingEntries.reduce((s, e) => s + e.amountUSD, 0).toFixed(2)
      );
      const shippingTaxInFavorCRC = Math.round(
        shippingEntries.reduce((s, e) => s + e.taxInFavorCRC, 0) * 100
      ) / 100;
      const productTaxInFavorCRC = Math.round(
        productEntries.reduce((s, e) => s + e.taxInFavorCRC, 0) * 100
      ) / 100;
      const realShippingNetCRC = Math.max(0, Math.round((realShippingCostCRC - shippingTaxInFavorCRC) * 100) / 100);
      const realWeightLb = Number(
        shippingEntries.reduce((s, e) => s + (e.weightLb || 0), 0).toFixed(2)
      );

      let costStatus: "UNREGISTERED" | "PARTIAL" | "COMPLETE" = "UNREGISTERED";
      const hasAnyProductCost = realProductCostCRC > 0;
      const hasAnyShippingCost = realShippingCostCRC > 0 || projectedShippingCostCRC === 0;
      const prodRatio =
        projectedProductCostCRC > 0 ? realProductCostCRC / projectedProductCostCRC : hasAnyProductCost ? 1 : 0;

      if (!hasAnyProductCost && realShippingCostCRC === 0) {
        costStatus = "UNREGISTERED";
        ordersPendingCount++;
      } else if (prodRatio >= 0.85 && hasAnyShippingCost) {
        costStatus = "COMPLETE";
        ordersCompleteCount++;
      } else {
        costStatus = "PARTIAL";
        ordersPartialCount++;
      }

      totalRealProductCostCRC += realProductCostCRC;
      totalProjectedProductCostCRC += projectedProductCostCRC;
      totalRealShippingCostCRC += realShippingCostCRC;
      totalProjectedShippingCostCRC += projectedShippingCostCRC;
      totalShippingTaxInFavorCRC += shippingTaxInFavorCRC;
      totalProductTaxInFavorCRC += productTaxInFavorCRC;
      totalShippingNetExclTaxCRC += realShippingNetCRC;
      totalWeightLb += realWeightLb;

      const payDate = resolvePrimaryPaymentDate(order);

      enrichedOrders.push({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        customerName:
          order.customerName || order.user?.displayName || order.guestEmail || "Cliente",
        customerEmail: order.guestEmail || order.user?.email || null,
        totalSaleCRC: order.totalCRC,
        createdAt: order.createdAt.toISOString(),
        paymentDate: payDate ? payDate.toISOString() : order.createdAt.toISOString(),
        itemsCount: orderItems.reduce((s, i) => s + i.quantity, 0),
        items: orderItems,
        projectedProductCostCRC,
        projectedProductCostUSD: Number(projectedProductCostUSD.toFixed(2)),
        projectedShippingCostCRC,
        projectedShippingCostUSD: Number(projectedShippingCostUSD.toFixed(2)),
        projectedWeightLb: Number(projectedWeightLb.toFixed(2)),
        realProductCostCRC,
        realProductCostUSD,
        realShippingCostCRC,
        realShippingCostUSD,
        realShippingNetCRC,
        shippingTaxInFavorCRC,
        productTaxInFavorCRC,
        realWeightLb,
        hasLegacyCustomCost: legacyCustomCostCRC > 0,
        costStatus,
        entries: orderEntries.map((e) => ({
          ...e,
          paidAt: e.paidAt.toISOString(),
          createdAt: e.createdAt.toISOString(),
          updatedAt: e.updatedAt.toISOString(),
        })),
      });
    }

    const avgCostPerLbUSD =
      totalWeightLb > 0
        ? Number((totalRealShippingCostCRC / sellRate / totalWeightLb).toFixed(2))
        : shippingRatePerLbUSD;

    const monthlyStats = Array.from(monthlyMap.values()).sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey)
    );

    return NextResponse.json({
      success: true,
      exchangeRate: sellRate,
      shippingRatePerLbUSD,
      shippingRatePerCuFtUSD,
      stats: {
        totalOrdersCount: enrichedOrders.length,
        ordersCompleteCount,
        ordersPartialCount,
        ordersPendingCount,
        totalRealProductCostCRC: Math.round(totalRealProductCostCRC),
        totalProjectedProductCostCRC: Math.round(totalProjectedProductCostCRC),
        totalRealShippingCostCRC: Math.round(totalRealShippingCostCRC),
        totalProjectedShippingCostCRC: Math.round(totalProjectedShippingCostCRC),
        totalShippingTaxInFavorCRC: Math.round(totalShippingTaxInFavorCRC * 100) / 100,
        totalProductTaxInFavorCRC: Math.round(totalProductTaxInFavorCRC * 100) / 100,
        totalTaxInFavorCRC:
          Math.round((totalShippingTaxInFavorCRC + totalProductTaxInFavorCRC) * 100) / 100,
        totalShippingNetExclTaxCRC: Math.round(totalShippingNetExclTaxCRC * 100) / 100,
        totalWeightLb: Number(totalWeightLb.toFixed(2)),
        avgCostPerLbUSD,
      },
      monthlyStats,
      orders: enrichedOrders,
    });
  } catch (error) {
    console.error("Error in GET /api/sys/orders-real-cost:", error);
    return NextResponse.json(
      { success: false, error: "Error al cargar los costos reales de órdenes." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json();
    const {
      orderId,
      entryType,
      itemKey = null,
      itemTitle = null,
      itemSku = null,
      quantityCovered = 1,
      currency = "USD",
      amountOriginal,
      weightLb = null,
      ratePerLbUSD = null,
      includesTax,
      customTaxInFavorCRC,
      supplierName = null,
      invoiceOrTrackingRef = null,
      sourceAccountId = null,
      notes = null,
      paidAt,
    } = body;

    const VALID_SOURCE_ACCOUNTS = new Set(["COLONES_BANK", "MERAKI_USA_BANK", "PAYPAL"]);
    const normalizedSourceAccountId =
      typeof sourceAccountId === "string" &&
      VALID_SOURCE_ACCOUNTS.has(sourceAccountId.trim().toUpperCase())
        ? sourceAccountId.trim().toUpperCase()
        : null;

    if (!orderId || typeof orderId !== "string") {
      return NextResponse.json(
        { success: false, error: "Se requiere el ID de la orden." },
        { status: 400 }
      );
    }

    const normalizedType =
      String(entryType || "").toUpperCase() === "SHIPPING_COST"
        ? "SHIPPING_COST"
        : "PRODUCT_COST";

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, orderNumber: true },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Orden no encontrada." },
        { status: 404 }
      );
    }

    const parsedPaidAt = paidAt ? new Date(paidAt) : new Date();
    const safePaidAt = isNaN(parsedPaidAt.getTime()) ? new Date() : parsedPaidAt;

    const [ratesConfig, dateRateInfo] = await Promise.all([
      prisma.logisticsRateConfig.findUnique({ where: { id: "rates-config" } }),
      getExchangeRateForDate(paidAt || safePaidAt).catch(async () => {
        const live = await getLiveExchangeRate().catch(() => ({ rate: 455.21 }));
        return { sellRate: live.rate, buyRate: live.rate - 4, date: "", source: "fallback", retained: false, isFallback: true };
      }),
    ]);

    const sellRate =
      dateRateInfo.sellRate > 300
        ? dateRateInfo.sellRate
        : ratesConfig?.useManualExchangeRate && ratesConfig?.manualExchangeRateCRC
        ? ratesConfig.manualExchangeRateCRC
        : ratesConfig?.cachedExchangeRateCRC || 455.21;

    const normalizedCurrency = String(currency || "USD").toUpperCase() === "CRC" ? "CRC" : "USD";
    const parsedWeight =
      weightLb !== null && weightLb !== undefined && weightLb !== ""
        ? Math.max(0, Number(weightLb) || 0)
        : null;
    const effectiveRatePerLb =
      ratePerLbUSD !== null && ratePerLbUSD !== undefined && ratePerLbUSD !== ""
        ? Math.max(0, Number(ratePerLbUSD) || 0)
        : ratesConfig?.shippingRatePerLbUSD ?? 4.5;

    let rawAmount = Number(amountOriginal);
    if (
      (!Number.isFinite(rawAmount) || rawAmount <= 0) &&
      normalizedType === "SHIPPING_COST" &&
      parsedWeight &&
      parsedWeight > 0
    ) {
      const calcUsd = parsedWeight * effectiveRatePerLb;
      rawAmount = normalizedCurrency === "USD" ? calcUsd : calcUsd * sellRate;
    }

    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      return NextResponse.json(
        { success: false, error: "El monto registrado debe ser mayor a 0." },
        { status: 400 }
      );
    }

    const amountCRC =
      normalizedCurrency === "CRC"
        ? Math.round(rawAmount * 100) / 100
        : Math.round(rawAmount * sellRate * 100) / 100;
    const amountUSD =
      normalizedCurrency === "USD"
        ? Math.round(rawAmount * 100) / 100
        : Math.round((rawAmount / sellRate) * 100) / 100;

    // Shipping cost per lb already includes taxes by default (13% IVA credit in favor)
    const effectiveIncludesTax =
      includesTax !== undefined
        ? Boolean(includesTax)
        : normalizedType === "SHIPPING_COST";

    let taxInFavorCRC = 0;
    if (
      customTaxInFavorCRC !== undefined &&
      customTaxInFavorCRC !== null &&
      customTaxInFavorCRC !== ""
    ) {
      taxInFavorCRC = Math.min(amountCRC, Math.max(0, Number(customTaxInFavorCRC) || 0));
      taxInFavorCRC = Math.round(taxInFavorCRC * 100) / 100;
    } else if (effectiveIncludesTax) {
      taxInFavorCRC = computeReverseVat13(amountCRC).taxCRC;
    }

    const netCostExclTaxCRC = Math.max(
      0,
      Math.round((amountCRC - taxInFavorCRC) * 100) / 100
    );

    const created = await prisma.orderRealCostEntry.create({
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        entryType: normalizedType,
        itemKey: itemKey ? String(itemKey) : null,
        itemTitle: itemTitle ? String(itemTitle).trim() : null,
        itemSku: itemSku ? String(itemSku).trim() : null,
        quantityCovered: Math.max(0.01, Number(quantityCovered) || 1),
        currency: normalizedCurrency,
        exchangeRateUsed: sellRate,
        amountOriginal: Math.round(rawAmount * 100) / 100,
        amountCRC,
        amountUSD,
        weightLb: parsedWeight,
        ratePerLbUSD: normalizedType === "SHIPPING_COST" ? effectiveRatePerLb : null,
        includesTax: effectiveIncludesTax,
        taxInFavorCRC,
        netCostExclTaxCRC,
        supplierName: supplierName ? String(supplierName).trim() : null,
        invoiceOrTrackingRef: invoiceOrTrackingRef ? String(invoiceOrTrackingRef).trim() : null,
        sourceAccountId: normalizedSourceAccountId,
        notes: notes ? String(notes).trim() : null,
        paidAt: safePaidAt,
        registeredBy: auth.session.email || auth.session.role,
      },
    });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "ORDER_REAL_COST_CREATE",
      entityType: "ORDER_REAL_COST",
      entityId: created.id,
      newData: created as unknown as Record<string, unknown>,
      details: `Costo real (${normalizedType}) registrado en orden #${order.orderNumber}: ₡${Math.round(amountCRC).toLocaleString("en-US")} (IVA a favor: ₡${Math.round(taxInFavorCRC).toLocaleString("en-US")})`,
    });

    return NextResponse.json({
      success: true,
      entry: {
        ...created,
        paidAt: created.paidAt.toISOString(),
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error in POST /api/sys/orders-real-cost:", error);
    return NextResponse.json(
      { success: false, error: "No se pudo registrar el costo real." },
      { status: 500 }
    );
  }
}
