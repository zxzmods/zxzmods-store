import { prisma } from "@/lib/prisma";
import { computeProductLivePricing } from "@/lib/productPricing";
import { getLiveExchangeRate } from "@/lib/exchangeRate";
import {
  extractSplitPayment,
  isRemaining30Confirmed,
  extractLastPayment,
  isLastPaymentFinalConfirmed,
} from "@/lib/splitPayment";
import {
  isOrderRegisteredWithHacienda,
  resolveOrderDiscountCRC,
} from "@/lib/orderFinancials";
import {
  resolveEffectiveStaffOrderTotalCRC,
  resolveTrancheHaciendaConfig,
} from "@/lib/staffOrderControls";
import {
  resolvePrimaryPaymentDate,
  resolveRemaining30PaymentDate,
  resolveLastPaymentFinalDate,
  resolveServicePaymentDate,
  resolveInstallPaymentDate,
  toCostaRicaDateParts,
} from "@/lib/paymentDates";

export const MONTH_NAMES_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre",
];

export const MONTH_NAMES_EN = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function calculateReverseVat(totalWithVat: number) {
  const roundedTotal = Math.round(totalWithVat * 100) / 100;
  const subtotal = Math.round((roundedTotal / 1.13) * 100) / 100;
  const ivaAmount = Math.round((roundedTotal - subtotal) * 100) / 100;
  return {
    totalAmount: roundedTotal,
    subtotal,
    ivaAmount,
  };
}

export interface MonthPair {
  month: number; // 1..12
  year: number;
  key: string;   // YYYY-MM
}

function toMonthKey(year: number, month1Based: number): string {
  return `${year}-${String(month1Based).padStart(2, "0")}`;
}

function dateToCrMonthKey(date: Date | null | undefined): string | null {
  if (!date) return null;
  const cr = toCostaRicaDateParts(date);
  return toMonthKey(cr.year, cr.month + 1);
}

export interface SingleMonthMetrics {
  monthKey: string;
  monthYear: string;
  month: number;
  year: number;
  labelEs: string;
  labelEn: string;
  grossIncomeWithVat: number;
  totalSalesSubtotal: number;
  haciendaSalesSubtotal: number;
  nonHaciendaGrossTotal: number;
  nonHaciendaSavedTaxProfitCRC: number;
  incomeIvaTotal: number;
  partsCostSubtotal: number;
  realPartsCostCRC: number;
  projectedFallbackPartsCostCRC: number;
  realShippingGrossCRC: number;
  realShippingNetCRC: number;
  shippingTaxInFavorCRC: number;
  productTaxInFavorCRC: number;
  manualExpensesSubtotal: number;
  manualExpensesIvaCRC: number;
  grossExpenseWithVat: number;
  expenseIvaTotal: number; // shippingTaxInFavor + productTaxInFavor + manualExpensesIva
  totalCogsSubtotal: number; // partsCost + realShippingNet + deductibleManualExpenses
  grossProfit: number;
  netProfitBeforeTax: number;
  incomeTaxProvision: number;
  netIvaPayable: number;
  isTaxCredit: boolean;
  taxCreditAmount: number;
  rawNetIva: number;
  totalTaxesToPayGeneratedCRC: number; // incomeIvaTotal + incomeTaxProvision
  totalPositiveTaxesInFavorCRC: number; // expenseIvaTotal
  totalNetTaxToPayHaciendaCRC: number; // netIvaPayable + incomeTaxProvision
  partnerDistributableCash: number;
  totalPickupGasExpenseCRC: number;
  totalDiscountsCRC: number;
  shippingWeightLb: number;
}

/**
 * High-performance batch calculator for 1 or multiple selected months + annual history.
 * Integrates:
 * 1. Exact Costa Rica payment proof dates (`paymentDates.ts`)
 * 2. Registered real product costs & real shipping costs (`OrderRealCostEntry`)
 * 3. Positive 13% tax-in-favor from ALL registered real shipping costs (per user rule)
 * 4. Hacienda vs. Non-Hacienda tax rules
 */
export async function computeMultiMonthFinancialReport(
  requestedMonths: Array<{ month: number; year: number }>,
  options?: { persistClosures?: boolean; historyYear?: number }
) {
  const safePairs: MonthPair[] = requestedMonths
    .filter((m) => m.month >= 1 && m.month <= 12 && m.year >= 2020 && m.year <= 2100)
    .map((m) => ({
      month: m.month,
      year: m.year,
      key: toMonthKey(m.year, m.month),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));

  const uniquePairsMap = new Map<string, MonthPair>();
  for (const p of safePairs) uniquePairsMap.set(p.key, p);
  const selectedPairs = Array.from(uniquePairsMap.values());

  const historyYear =
    options?.historyYear ||
    selectedPairs[selectedPairs.length - 1]?.year ||
    new Date().getFullYear();

  // Union of selected months + 12 months of historyYear so we only hit Prisma ONCE
  const allEvalKeys = new Map<string, MonthPair>();
  for (const p of selectedPairs) allEvalKeys.set(p.key, p);
  for (let m = 1; m <= 12; m++) {
    const k = toMonthKey(historyYear, m);
    if (!allEvalKeys.has(k)) {
      allEvalKeys.set(k, { month: m, year: historyYear, key: k });
    }
  }

  const [orders, products, combos, schedules, realCostEntries, allExpenseTxs, ratesConfig] =
    await Promise.all([
      prisma.order.findMany({
        where: {
          status: { notIn: ["CANCELLED", "REJECTED"] },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.product.findMany({
        select: {
          id: true,
          sku: true,
          slug: true,
          priceCRC: true,
          profitCRC: true,
          processingPriceD: true,
          processingPriceCRC: true,
          supplierLastPriceUSD: true,
          dealerDiscountPercent: true,
          shippingPriceD: true,
          shippingPriceCRC: true,
          lockedExchangeRate: true,
        },
      }),
      prisma.combo.findMany({
        select: {
          id: true,
          slug: true,
          itemsJson: true,
          priceCRC: true,
        },
      }),
      prisma.serviceSchedule.findMany({
        where: { status: { not: "CANCELLED" } },
      }),
      prisma.orderRealCostEntry.findMany({
        orderBy: { paidAt: "desc" },
      }),
      prisma.transaction.findMany({
        where: {
          type: { in: ["EXPENSE_LOGISTICS", "EXPENSE_OPERATIONAL"] },
        },
        orderBy: { date: "desc" },
      }),
      prisma.logisticsRateConfig.findUnique({
        where: { id: "rates-config" },
      }),
    ]);

  const liveRateInfo = await getLiveExchangeRate().catch(() => ({ rate: 455.21 }));
  const sellRate =
    ratesConfig?.useManualExchangeRate && ratesConfig?.manualExchangeRateCRC
      ? ratesConfig.manualExchangeRateCRC
      : liveRateInfo.rate || ratesConfig?.cachedExchangeRateCRC || 455.21;

  const productMap = new Map<string, (typeof products)[number]>();
  for (const p of products) {
    if (p.id) productMap.set(p.id.toLowerCase(), p);
    if (p.sku) productMap.set(p.sku.toLowerCase(), p);
    if (p.slug) productMap.set(p.slug.toLowerCase(), p);
  }
  const comboMap = new Map<string, (typeof combos)[number]>();
  for (const c of combos) {
    if (c.id) comboMap.set(c.id.toLowerCase(), c);
    if (c.slug) comboMap.set(c.slug.toLowerCase(), c);
  }
  const scheduleByOrderMap = new Map<string, (typeof schedules)[number]>();
  for (const s of schedules) {
    if (s.orderId) scheduleByOrderMap.set(s.orderId, s);
  }

  // Group real cost entries by orderId AND by paidAt monthKey
  const realEntriesByOrder = new Map<string, typeof realCostEntries>();
  const shippingEntriesByMonth = new Map<string, typeof realCostEntries>();
  const productEntriesByMonth = new Map<string, typeof realCostEntries>();

  for (const entry of realCostEntries) {
    const byOrd = realEntriesByOrder.get(entry.orderId) || [];
    byOrd.push(entry);
    realEntriesByOrder.set(entry.orderId, byOrd);

    const mk = dateToCrMonthKey(entry.paidAt);
    if (!mk) continue;
    if (entry.entryType === "SHIPPING_COST") {
      const list = shippingEntriesByMonth.get(mk) || [];
      list.push(entry);
      shippingEntriesByMonth.set(mk, list);
    } else {
      const list = productEntriesByMonth.get(mk) || [];
      list.push(entry);
      productEntriesByMonth.set(mk, list);
    }
  }

  // Group manual expense transactions by monthKey (CR time)
  const expensesByMonth = new Map<string, typeof allExpenseTxs>();
  for (const tx of allExpenseTxs) {
    const mk = dateToCrMonthKey(tx.date);
    if (!mk) continue;
    const list = expensesByMonth.get(mk) || [];
    list.push(tx);
    expensesByMonth.set(mk, list);
  }

  // Per-month accumulator state
  interface MonthAccumulator {
    pair: MonthPair;
    grossIncomeWithVat: number;
    totalSalesSubtotal: number;
    haciendaSalesSubtotal: number;
    nonHaciendaGrossTotal: number;
    nonHaciendaSavedTaxProfitCRC: number;
    incomeIvaTotal: number;
    realPartsCostCRC: number;
    projectedFallbackPartsCostCRC: number;
    haciendaPartsCostCRC: number;
    totalPickupGasExpenseCRC: number;
    totalDiscountsCRC: number;
    ordersBreakdown: Array<{
      orderId: string;
      orderNumber: string;
      monthKey: string;
      customerName: string;
      itemsCount: number;
      firstItemTitle: string;
      partsSaleGrossCRC: number;
      partsSaleSubtotalCRC: number;
      partsCostCRC: number;
      realShippingCostCRC: number;
      shippingTaxInFavorCRC: number;
      isCustomCost: boolean;
      isRealRegisteredCost: boolean;
      profitCRC: number;
      haciendaRegistered: boolean;
      savedTaxProfitCRC: number;
      createdAt: string;
    }>;
  }

  const accumMap = new Map<string, MonthAccumulator>();
  for (const [k, pair] of Array.from(allEvalKeys.entries())) {
    accumMap.set(k, {
      pair,
      grossIncomeWithVat: 0,
      totalSalesSubtotal: 0,
      haciendaSalesSubtotal: 0,
      nonHaciendaGrossTotal: 0,
      nonHaciendaSavedTaxProfitCRC: 0,
      incomeIvaTotal: 0,
      realPartsCostCRC: 0,
      projectedFallbackPartsCostCRC: 0,
      haciendaPartsCostCRC: 0,
      totalPickupGasExpenseCRC: 0,
      totalDiscountsCRC: 0,
      ordersBreakdown: [],
    });
  }

  const computeOrderProjectedProductOnlyCost = (itemsList: any[]): number => {
    let sum = 0;
    for (const item of itemsList) {
      const qty = Math.max(1, Number(item?.quantity) || 1);
      const rawId = String(item?.id || "").split("__")[0].toLowerCase().trim();
      const sku = String(item?.sku || "").toLowerCase().trim();
      const slug = String(item?.slug || "").toLowerCase().trim();

      const matchedCombo =
        (rawId ? comboMap.get(rawId) : undefined) ||
        (slug ? comboMap.get(slug) : undefined) ||
        (sku ? comboMap.get(sku) : undefined);

      const matchedProd = !matchedCombo
        ? (rawId ? productMap.get(rawId) : undefined) ||
          (sku ? productMap.get(sku) : undefined) ||
          (slug ? productMap.get(slug) : undefined)
        : undefined;

      if (matchedProd) {
        const live = computeProductLivePricing(matchedProd, sellRate);
        // Use P_price (product cost) when real shipping is tracked separately, else liveBaseCostCRC
        const unitProdCost =
          live.livePPriceCRC > 0 ? live.livePPriceCRC : live.liveBaseCostCRC;
        sum += Math.max(0, Math.round(unitProdCost)) * qty;
      } else if (matchedCombo && matchedCombo.itemsJson) {
        let comboCost = 0;
        try {
          const compList = JSON.parse(matchedCombo.itemsJson);
          if (Array.isArray(compList)) {
            for (const comp of compList) {
              let cp = null;
              if (typeof comp === "object" && comp !== null) {
                cp =
                  productMap.get(String(comp.id || "").toLowerCase()) ||
                  productMap.get(String(comp.sku || "").toLowerCase()) ||
                  productMap.get(String(comp.slug || "").toLowerCase());
              } else if (typeof comp === "string") {
                const br = comp.match(/\[([A-Za-z0-9\-_]+)\]/);
                if (br?.[1]) cp = productMap.get(br[1].toLowerCase());
              }
              if (cp) {
                const cLive = computeProductLivePricing(cp, sellRate);
                comboCost += Math.max(0, Math.round(cLive.livePPriceCRC || cLive.liveBaseCostCRC));
              }
            }
          }
        } catch {}
        if (comboCost === 0) {
          comboCost = Math.round(((Number(item?.priceCRC) || matchedCombo.priceCRC || 0) / 1.13) * 0.62);
        }
        sum += comboCost * qty;
      } else {
        const unitSale = Number(item?.priceCRC) || 0;
        sum += Math.round((unitSale / 1.13) * 0.62) * qty;
      }
    }
    return sum;
  };

  // Process all orders into payment-date month buckets
  for (const order of orders) {
    const statusUpper = String(order.status || "PENDING").toUpperCase();
    if (statusUpper === "CANCELLED" || statusUpper === "REJECTED") continue;

    let parsedDoc: any = {};
    if (order.serviceDocumentsJson) {
      try {
        parsedDoc =
          typeof order.serviceDocumentsJson === "string"
            ? JSON.parse(order.serviceDocumentsJson)
            : order.serviceDocumentsJson;
      } catch {}
    }

    let itemsList: any[] = [];
    try {
      const parsed =
        typeof order.itemsJson === "string" ? JSON.parse(order.itemsJson) : order.itemsJson;
      if (Array.isArray(parsed)) itemsList = parsed;
    } catch {}

    const isHacienda = isOrderRegisteredWithHacienda(order);
    const discountCRC = resolveOrderDiscountCRC(order);
    const basePartsTotalCRC = Math.max(
      0,
      (Number(order.partsSubtotalCRC) || Number(order.totalCRC) || 0) - discountCRC
    );
    const staffPayoutRes = resolveEffectiveStaffOrderTotalCRC(order, basePartsTotalCRC);
    const rawPartsTotalCRC = staffPayoutRes.effectiveTotalCRC;

    const orderRealEntries = realEntriesByOrder.get(order.id) || [];
    const orderRealProdEntries = orderRealEntries.filter((e) => e.entryType === "PRODUCT_COST");
    const orderRealShipEntries = orderRealEntries.filter((e) => e.entryType === "SHIPPING_COST");

    const hasRealRegisteredProdCost = orderRealProdEntries.length > 0;
    const hasCustomLegacyCost =
      !hasRealRegisteredProdCost &&
      typeof parsedDoc?.orderPartsCostCRC === "number" &&
      parsedDoc.orderPartsCostCRC >= 0;

    const fullOrderProductCostCRC = hasRealRegisteredProdCost
      ? orderRealProdEntries.reduce((s, e) => s + e.amountCRC, 0)
      : hasCustomLegacyCost
      ? Number(parsedDoc.orderPartsCostCRC)
      : computeOrderProjectedProductOnlyCost(itemsList);

    const orderRealShipCRC = orderRealShipEntries.reduce((s, e) => s + e.amountCRC, 0);
    const orderRealShipTaxCRC = orderRealShipEntries.reduce((s, e) => s + e.taxInFavorCRC, 0);

    const hasPartsProof = Boolean(order.paymentProofUrl && order.paymentProofUrl.trim().length > 0);
    const isPartsConfirmed =
      hasPartsProof &&
      ![
        "COTIZACION",
        "PENDING",
        "PAYMENT_PENDING",
        "PAYMENT_CONFIRMATION",
        "PAYMENT_REJECTED",
        "REJECTED",
        "CANCELLED",
      ].includes(statusUpper);

    const splitData = extractSplitPayment(order);
    const is30Confirmed = Boolean(splitData && isRemaining30Confirmed(order));
    const lastPayment = extractLastPayment(order);
    const isLpFinalConfirmed = Boolean(lastPayment && isLastPaymentFinalConfirmed(order));
    const trancheHacienda = resolveTrancheHaciendaConfig(order, {
      splitData,
      lastPaymentData: lastPayment,
      grossTotalCRC: rawPartsTotalCRC,
    });

    const creditPartsSlice = (
      monthKey: string | null,
      grossSliceCRC: number,
      costSliceCRC: number,
      discountSliceCRC: number,
      includeBreakdownRow: boolean,
      sliceHaciendaFlag: boolean = isHacienda
    ) => {
      if (!monthKey || grossSliceCRC <= 0) return;
      const acc = accumMap.get(monthKey);
      if (!acc) return;

      const vat = calculateReverseVat(grossSliceCRC);
      acc.grossIncomeWithVat += grossSliceCRC;
      acc.totalDiscountsCRC += discountSliceCRC;

      if (sliceHaciendaFlag) {
        acc.totalSalesSubtotal += vat.subtotal;
        acc.haciendaSalesSubtotal += vat.subtotal;
        acc.incomeIvaTotal += vat.ivaAmount;
        acc.haciendaPartsCostCRC += costSliceCRC;
      } else {
        acc.totalSalesSubtotal += grossSliceCRC;
        acc.nonHaciendaGrossTotal += grossSliceCRC;
        acc.nonHaciendaSavedTaxProfitCRC += vat.ivaAmount;
      }

      if (hasRealRegisteredProdCost || hasCustomLegacyCost) {
        acc.realPartsCostCRC += costSliceCRC;
      } else {
        acc.projectedFallbackPartsCostCRC += costSliceCRC;
      }

      if (includeBreakdownRow) {
        const saleForProfit = sliceHaciendaFlag ? vat.subtotal : grossSliceCRC;
        acc.ordersBreakdown.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          monthKey,
          customerName: order.customerName || order.guestEmail || "Cliente",
          itemsCount: itemsList.reduce((s, it) => s + (Number(it?.quantity) || 1), 0),
          firstItemTitle: itemsList[0]?.title || itemsList[0]?.name || "Repuestos",
          partsSaleGrossCRC: grossSliceCRC,
          partsSaleSubtotalCRC: saleForProfit,
          partsCostCRC: Math.round(costSliceCRC),
          realShippingCostCRC: Math.round(orderRealShipCRC),
          shippingTaxInFavorCRC: Math.round(orderRealShipTaxCRC),
          isCustomCost: hasRealRegisteredProdCost || hasCustomLegacyCost,
          isRealRegisteredCost: hasRealRegisteredProdCost,
          profitCRC: Math.max(0, Math.round(saleForProfit - costSliceCRC)),
          haciendaRegistered: sliceHaciendaFlag,
          savedTaxProfitCRC: sliceHaciendaFlag ? 0 : Math.round(vat.ivaAmount),
          createdAt: (resolvePrimaryPaymentDate(order) || order.createdAt).toISOString(),
        });
      }
    };

    // A. Parts income slices on exact payment proof dates (respecting per-tranche Factura Electrónica)
    if (lastPayment) {
      const lpInitPaid =
        lastPayment.initialAmountCRC > 0 && isPartsConfirmed;
      let slice1Gross = 0;
      let slice1Cost = 0;
      let slice1Disc = 0;

      if (lpInitPaid) {
        slice1Gross = Math.min(rawPartsTotalCRC, lastPayment.initialAmountCRC);
        const r1 = rawPartsTotalCRC > 0 ? slice1Gross / rawPartsTotalCRC : 0;
        slice1Cost = fullOrderProductCostCRC * r1;
        slice1Disc = discountCRC * r1;
        const mk1 = dateToCrMonthKey(resolvePrimaryPaymentDate(order) || order.createdAt);
        creditPartsSlice(mk1, slice1Gross, slice1Cost, slice1Disc, true, trancheHacienda.lpInitial);
      }
      if (isLpFinalConfirmed && statusUpper !== "COTIZACION") {
        const slice2Gross = Math.max(0, rawPartsTotalCRC - slice1Gross);
        const slice2Cost = Math.max(0, fullOrderProductCostCRC - slice1Cost);
        const slice2Disc = Math.max(0, discountCRC - slice1Disc);
        const mk2 = dateToCrMonthKey(
          resolveLastPaymentFinalDate(order) || resolvePrimaryPaymentDate(order) || order.updatedAt
        );
        creditPartsSlice(
          mk2,
          slice2Gross,
          slice2Cost,
          slice2Disc,
          !lpInitPaid || mk2 !== dateToCrMonthKey(resolvePrimaryPaymentDate(order)),
          trancheHacienda.lpFinal
        );
      }
    } else if (isPartsConfirmed) {
      if (splitData) {
        const init70 = Math.min(
          rawPartsTotalCRC,
          Math.max(0, Number(splitData.initial70AmountCRC) || Math.round(rawPartsTotalCRC * 0.7))
        );
        const r70 = rawPartsTotalCRC > 0 ? init70 / rawPartsTotalCRC : 0.7;
        const c70 = fullOrderProductCostCRC * r70;
        const d70 = discountCRC * r70;
        const mk1 = dateToCrMonthKey(resolvePrimaryPaymentDate(order) || order.createdAt);
        creditPartsSlice(mk1, init70, c70, d70, true, trancheHacienda.initial70);

        if (is30Confirmed) {
          const rem30 = Math.max(0, rawPartsTotalCRC - init70);
          const c30 = Math.max(0, fullOrderProductCostCRC - c70);
          const d30 = Math.max(0, discountCRC - d70);
          const mk2 = dateToCrMonthKey(
            resolveRemaining30PaymentDate(order) || order.updatedAt
          );
          creditPartsSlice(mk2, rem30, c30, d30, mk2 !== mk1, trancheHacienda.remaining30);
        }
      } else {
        const mk = dateToCrMonthKey(resolvePrimaryPaymentDate(order) || order.createdAt);
        creditPartsSlice(mk, rawPartsTotalCRC, fullOrderProductCostCRC, discountCRC, true, trancheHacienda.primaryHacienda);
      }
    }

    // B. Service / Logistics income on exact service payment proof date
    const matchedSched =
      scheduleByOrderMap.get(order.id) || scheduleByOrderMap.get(order.orderNumber);
    const hasServiceProof = Boolean(
      (order.servicePaymentProofUrl && order.servicePaymentProofUrl.trim().length > 0) ||
        (matchedSched?.paymentProofUrl && matchedSched.paymentProofUrl.trim().length > 0)
    );
    const isServiceConfirmed =
      hasServiceProof &&
      ![
        "COTIZACION",
        "PENDING",
        "PAYMENT_PENDING",
        "PAYMENT_CONFIRMATION",
        "PROGRAM_SERVICE",
        "CONFIRM_SERVICE_PAYMENT",
        "PAYMENT_REJECTED",
        "REJECTED",
        "CANCELLED",
      ].includes(statusUpper) &&
      parsedDoc?.servicePaymentRejected !== true;

    if (isServiceConfirmed) {
      const serviceCRC =
        (Number(order.shippingCostCRC) || 0) + (Number(order.pickupCostCRC) || 0);
      const mkSrv = dateToCrMonthKey(
        resolveServicePaymentDate(order, matchedSched) || order.updatedAt
      );
      const acc = mkSrv ? accumMap.get(mkSrv) : undefined;
      if (acc && serviceCRC > 0) {
        acc.grossIncomeWithVat += serviceCRC;
        if (isHacienda) {
          const vat = calculateReverseVat(serviceCRC);
          acc.totalSalesSubtotal += vat.subtotal;
          acc.haciendaSalesSubtotal += vat.subtotal;
          acc.incomeIvaTotal += vat.ivaAmount;
        } else {
          acc.totalSalesSubtotal += serviceCRC;
          acc.nonHaciendaGrossTotal += serviceCRC;
          acc.nonHaciendaSavedTaxProfitCRC += calculateReverseVat(serviceCRC).ivaAmount;
        }

        const isPickup =
          String(order.serviceType || "").toUpperCase().includes("PICKUP") ||
          (Number(order.pickupCostCRC) || 0) > 0;
        if (isPickup) {
          const pickupKm =
            typeof parsedDoc?.distanceKm === "number" && parsedDoc.distanceKm > 0
              ? parsedDoc.distanceKm
              : Number(order.pickupCostCRC) > 10000
              ? Math.round((Number(order.pickupCostCRC) - 10000) / 1500)
              : Math.round((Number(order.pickupCostCRC) || 0) / 1500);
          if (pickupKm > 0) {
            acc.totalPickupGasExpenseCRC += Math.round(pickupKm * 500);
          }
        }
      }
    }

    // C. Installation income on exact install payment proof date
    const hasInstallProof =
      Boolean(
        order.installationPaymentProofUrl && order.installationPaymentProofUrl.trim().length > 0
      ) ||
      parsedDoc?.installationPaymentConfirmed === true ||
      Boolean(
        parsedDoc?.installationPaymentProofUrl &&
          parsedDoc.installationPaymentProofUrl.trim().length > 0
      );
    const isInstallConfirmed =
      hasInstallProof &&
      ![
        "COTIZACION",
        "PENDING",
        "PAYMENT_PENDING",
        "PAYMENT_CONFIRMATION",
        "INSTALLING",
        "INSTALLATION_PAYMENT",
        "CONFIRM_INSTALLATION_PAYMENT",
        "PAYMENT_REJECTED",
        "CANCELLED",
        "REJECTED",
      ].includes(statusUpper) &&
      parsedDoc?.installationPaymentRejected !== true &&
      (parsedDoc?.installationPaymentConfirmed === true ||
        ["READY_TO_SET_RETURN_DATE", "READY_FOR_PICKUP", "READY_TO_PICK_UP", "COMPLETED"].includes(
          statusUpper
        ));

    if (isInstallConfirmed) {
      const installCRC =
        (Number(order.installationCostCRC) || 0) + (Number(order.laborSubtotalCRC) || 0);
      const mkInst = dateToCrMonthKey(resolveInstallPaymentDate(order) || order.updatedAt);
      const acc = mkInst ? accumMap.get(mkInst) : undefined;
      if (acc && installCRC > 0) {
        acc.grossIncomeWithVat += installCRC;
        if (isHacienda) {
          const vat = calculateReverseVat(installCRC);
          acc.totalSalesSubtotal += vat.subtotal;
          acc.haciendaSalesSubtotal += vat.subtotal;
          acc.incomeIvaTotal += vat.ivaAmount;
        } else {
          acc.totalSalesSubtotal += installCRC;
          acc.nonHaciendaGrossTotal += installCRC;
          acc.nonHaciendaSavedTaxProfitCRC += calculateReverseVat(installCRC).ivaAmount;
        }
      }
    }
  }

  // Finalize per-month metrics combining Order Income + Real Shipping Tax Credits + Manual Expenses
  const finalizedMonths = new Map<string, SingleMonthMetrics>();

  for (const [mk, acc] of Array.from(accumMap.entries())) {
    const { month, year } = acc.pair;
    const formattedMonth = String(month).padStart(2, "0");
    const monthYear = `${formattedMonth}-${year}`;

    const monthShipEntries = shippingEntriesByMonth.get(mk) || [];
    const monthProdEntries = productEntriesByMonth.get(mk) || [];
    const monthExpenses = expensesByMonth.get(mk) || [];

    const realShippingGrossCRC = monthShipEntries.reduce((s, e) => s + e.amountCRC, 0);
    const shippingTaxInFavorCRC = monthShipEntries.reduce((s, e) => s + e.taxInFavorCRC, 0);
    const realShippingNetCRC = Math.max(0, realShippingGrossCRC - shippingTaxInFavorCRC);
    const shippingWeightLb = monthShipEntries.reduce((s, e) => s + (e.weightLb || 0), 0);

    const productTaxInFavorCRC = monthProdEntries.reduce((s, e) => s + e.taxInFavorCRC, 0);

    let manualExpensesSubtotal = 0;
    let manualExpensesIvaCRC = 0;
    let manualExpensesGross = 0;

    for (const exp of monthExpenses) {
      manualExpensesIvaCRC += exp.ivaAmount;
      manualExpensesGross += exp.totalAmount;
      if (!exp.onlyVatCredit) {
        manualExpensesSubtotal += exp.subtotal;
      }
    }

    const partsCostSubtotal =
      Math.round((acc.realPartsCostCRC + acc.projectedFallbackPartsCostCRC) * 100) / 100;

    // Positive taxes in favor = Shipping 13% IVA credit (all orders) + local product IVA + manual expense IVA
    const expenseIvaTotal =
      Math.round(
        (shippingTaxInFavorCRC + productTaxInFavorCRC + manualExpensesIvaCRC) * 100
      ) / 100;

    const grossExpenseWithVat =
      Math.round((manualExpensesGross + realShippingGrossCRC) * 100) / 100;

    // Total COGS = Parts Cost + Net Real Shipping (excl. recoverable VAT) + Deductible Manual Expenses
    const totalCogsSubtotal =
      Math.round((partsCostSubtotal + realShippingNetCRC + manualExpensesSubtotal) * 100) / 100;

    const rawNetIva = Math.round((acc.incomeIvaTotal - expenseIvaTotal) * 100) / 100;
    const isTaxCredit = rawNetIva < 0;
    const netIvaPayable = isTaxCredit ? 0 : rawNetIva;
    const taxCreditAmount = isTaxCredit ? Math.abs(rawNetIva) : 0;

    const grossProfit = Math.max(
      0,
      Math.round((acc.totalSalesSubtotal - partsCostSubtotal - realShippingNetCRC) * 100) / 100
    );
    const netProfitBeforeTax =
      Math.round((acc.totalSalesSubtotal - totalCogsSubtotal) * 100) / 100;

    // 30% Renta ONLY on Hacienda-registered sales minus Hacienda parts cost, net real shipping, and deductible expenses
    const taxableHaciendaProfit =
      Math.round(
        (acc.haciendaSalesSubtotal -
          acc.haciendaPartsCostCRC -
          realShippingNetCRC -
          manualExpensesSubtotal) *
          100
      ) / 100;
    const incomeTaxProvision =
      taxableHaciendaProfit > 0 ? Math.round(taxableHaciendaProfit * 0.3 * 100) / 100 : 0;

    const partnerDistributableCash =
      Math.round((netProfitBeforeTax - incomeTaxProvision) * 100) / 100;

    const totalTaxesToPayGeneratedCRC =
      Math.round((acc.incomeIvaTotal + incomeTaxProvision) * 100) / 100;
    const totalPositiveTaxesInFavorCRC = expenseIvaTotal;
    const totalNetTaxToPayHaciendaCRC =
      Math.round((netIvaPayable + incomeTaxProvision) * 100) / 100;

    if (options?.persistClosures) {
      await prisma.monthlyFinancialClosure.upsert({
        where: { monthYear },
        update: {
          totalSalesSubtotal: Math.round(acc.totalSalesSubtotal * 100) / 100,
          totalCogsSubtotal,
          netIvaPayable,
          netProfitBeforeTax,
          incomeTaxProvision,
          partnerDistributableCash,
        },
        create: {
          monthYear,
          totalSalesSubtotal: Math.round(acc.totalSalesSubtotal * 100) / 100,
          totalCogsSubtotal,
          netIvaPayable,
          netProfitBeforeTax,
          incomeTaxProvision,
          partnerDistributableCash,
        },
      });
    }

    finalizedMonths.set(mk, {
      monthKey: mk,
      monthYear,
      month,
      year,
      labelEs: `${MONTH_NAMES_ES[month - 1]} ${year}`,
      labelEn: `${MONTH_NAMES_EN[month - 1]} ${year}`,
      grossIncomeWithVat: Math.round(acc.grossIncomeWithVat * 100) / 100,
      totalSalesSubtotal: Math.round(acc.totalSalesSubtotal * 100) / 100,
      haciendaSalesSubtotal: Math.round(acc.haciendaSalesSubtotal * 100) / 100,
      nonHaciendaGrossTotal: Math.round(acc.nonHaciendaGrossTotal * 100) / 100,
      nonHaciendaSavedTaxProfitCRC: Math.round(acc.nonHaciendaSavedTaxProfitCRC * 100) / 100,
      incomeIvaTotal: Math.round(acc.incomeIvaTotal * 100) / 100,
      partsCostSubtotal,
      realPartsCostCRC: Math.round(acc.realPartsCostCRC * 100) / 100,
      projectedFallbackPartsCostCRC: Math.round(acc.projectedFallbackPartsCostCRC * 100) / 100,
      realShippingGrossCRC: Math.round(realShippingGrossCRC * 100) / 100,
      realShippingNetCRC: Math.round(realShippingNetCRC * 100) / 100,
      shippingTaxInFavorCRC: Math.round(shippingTaxInFavorCRC * 100) / 100,
      productTaxInFavorCRC: Math.round(productTaxInFavorCRC * 100) / 100,
      manualExpensesSubtotal: Math.round(manualExpensesSubtotal * 100) / 100,
      manualExpensesIvaCRC: Math.round(manualExpensesIvaCRC * 100) / 100,
      grossExpenseWithVat,
      expenseIvaTotal,
      totalCogsSubtotal,
      grossProfit,
      netProfitBeforeTax,
      incomeTaxProvision,
      netIvaPayable,
      isTaxCredit,
      taxCreditAmount,
      rawNetIva,
      totalTaxesToPayGeneratedCRC,
      totalPositiveTaxesInFavorCRC,
      totalNetTaxToPayHaciendaCRC,
      partnerDistributableCash,
      totalPickupGasExpenseCRC: acc.totalPickupGasExpenseCRC,
      totalDiscountsCRC: Math.round(acc.totalDiscountsCRC),
      shippingWeightLb: Number(shippingWeightLb.toFixed(2)),
    });
  }

  // Aggregate across all selectedPairs
  const selectedMonthsBreakdown = selectedPairs
    .map((p) => finalizedMonths.get(p.key)!)
    .filter(Boolean);

  const sumField = (fn: (m: SingleMonthMetrics) => number) =>
    Math.round(selectedMonthsBreakdown.reduce((acc, m) => acc + fn(m), 0) * 100) / 100;

  const aggIncomeIva = sumField((m) => m.incomeIvaTotal);
  const aggExpenseIva = sumField((m) => m.expenseIvaTotal);
  const aggRawNetIva = Math.round((aggIncomeIva - aggExpenseIva) * 100) / 100;
  const aggIsTaxCredit = aggRawNetIva < 0;
  const aggNetIvaPayable = aggIsTaxCredit ? 0 : aggRawNetIva;
  const aggTaxCreditAmount = aggIsTaxCredit ? Math.abs(aggRawNetIva) : 0;
  const aggRenta = sumField((m) => m.incomeTaxProvision);
  const aggShippingTax = sumField((m) => m.shippingTaxInFavorCRC);
  const aggProductTax = sumField((m) => m.productTaxInFavorCRC);
  const aggManualExpIva = sumField((m) => m.manualExpensesIvaCRC);

  const primaryPair = selectedPairs[selectedPairs.length - 1] || {
    month: new Date().getMonth() + 1,
    year: historyYear,
    key: toMonthKey(historyYear, new Date().getMonth() + 1),
  };

  const aggregatedMetrics = {
    monthYear:
      selectedPairs.length === 1
        ? `${String(primaryPair.month).padStart(2, "0")}-${primaryPair.year}`
        : `${selectedPairs.length}M`,
    month: primaryPair.month,
    year: primaryPair.year,
    selectedMonthKeys: selectedPairs.map((p) => p.key),
    grossIncomeWithVat: sumField((m) => m.grossIncomeWithVat),
    totalSalesSubtotal: sumField((m) => m.totalSalesSubtotal),
    haciendaSalesSubtotal: sumField((m) => m.haciendaSalesSubtotal),
    nonHaciendaGrossTotal: sumField((m) => m.nonHaciendaGrossTotal),
    nonHaciendaSavedTaxProfitCRC: sumField((m) => m.nonHaciendaSavedTaxProfitCRC),
    incomeIvaTotal: aggIncomeIva,
    partsCostSubtotal: sumField((m) => m.partsCostSubtotal),
    partsCogsSubtotal: sumField((m) => m.partsCostSubtotal),
    realPartsCostCRC: sumField((m) => m.realPartsCostCRC),
    projectedFallbackPartsCostCRC: sumField((m) => m.projectedFallbackPartsCostCRC),
    realShippingGrossCRC: sumField((m) => m.realShippingGrossCRC),
    realShippingNetCRC: sumField((m) => m.realShippingNetCRC),
    shippingTaxInFavorCRC: aggShippingTax,
    productTaxInFavorCRC: aggProductTax,
    manualExpensesSubtotal: sumField((m) => m.manualExpensesSubtotal),
    manualExpensesIvaCRC: aggManualExpIva,
    grossExpenseWithVat: sumField((m) => m.grossExpenseWithVat),
    expenseIvaTotal: aggExpenseIva,
    totalCogsSubtotal: sumField((m) => m.totalCogsSubtotal),
    grossProfit: sumField((m) => m.grossProfit),
    netProfitBeforeTax: sumField((m) => m.netProfitBeforeTax),
    incomeTaxProvision: aggRenta,
    netIvaPayable: aggNetIvaPayable,
    isTaxCredit: aggIsTaxCredit,
    taxCreditAmount: aggTaxCreditAmount,
    rawNetIva: aggRawNetIva,
    partnerDistributableCash: sumField((m) => m.partnerDistributableCash),
    totalPickupGasExpenseCRC: sumField((m) => m.totalPickupGasExpenseCRC),
    totalDiscountsCRC: Math.round(sumField((m) => m.totalDiscountsCRC)),
    shippingWeightLb: Number(sumField((m) => m.shippingWeightLb).toFixed(2)),
  };

  const taxComparator = {
    taxesToPay: {
      salesIvaPayableCRC: aggIncomeIva,
      incomeTaxRentaCRC: aggRenta,
      totalTaxesGeneratedCRC: Math.round((aggIncomeIva + aggRenta) * 100) / 100,
    },
    positiveTaxesInFavor: {
      shippingTaxInFavorCRC: aggShippingTax,
      productLocalTaxInFavorCRC: aggProductTax,
      expensesIvaInFavorCRC: aggManualExpIva,
      totalPositiveTaxesCRC: aggExpenseIva,
    },
    netBalance: {
      netIvaPayableCRC: aggNetIvaPayable,
      ivaCreditCarryoverCRC: aggTaxCreditAmount,
      totalNetTaxToPayHaciendaCRC: Math.round((aggNetIvaPayable + aggRenta) * 100) / 100,
      nonHaciendaSavedTaxProfitCRC: aggregatedMetrics.nonHaciendaSavedTaxProfitCRC,
    },
  };

  // Collect expense transactions, shipping entries, and orders breakdown across all selected months
  const selectedKeySet = new Set(selectedPairs.map((p) => p.key));

  const combinedExpenses = allExpenseTxs
    .filter((tx) => {
      const mk = dateToCrMonthKey(tx.date);
      return mk ? selectedKeySet.has(mk) : false;
    })
    .map((tx) => ({
      id: tx.id,
      date: tx.date,
      type: tx.type,
      totalAmount: tx.totalAmount,
      subtotal: tx.subtotal,
      ivaAmount: tx.ivaAmount,
      electronicInvoiceKey: tx.electronicInvoiceKey,
      description: tx.description,
      incurredBy: tx.incurredBy || "Master Admin",
      onlyVatCredit: Boolean(tx.onlyVatCredit),
      orderId: tx.orderId,
      isAutoSystemExpense: false,
      createdAt: tx.createdAt,
    }));

  const combinedShippingEntries = realCostEntries
    .filter((e) => {
      if (e.entryType !== "SHIPPING_COST") return false;
      const mk = dateToCrMonthKey(e.paidAt);
      return mk ? selectedKeySet.has(mk) : false;
    })
    .map((e) => ({
      id: e.id,
      orderId: e.orderId,
      orderNumber: e.orderNumber,
      paidAt: e.paidAt.toISOString(),
      weightLb: e.weightLb,
      ratePerLbUSD: e.ratePerLbUSD,
      amountCRC: e.amountCRC,
      amountUSD: e.amountUSD,
      taxInFavorCRC: e.taxInFavorCRC,
      netCostExclTaxCRC: e.netCostExclTaxCRC,
      supplierName: e.supplierName,
      invoiceOrTrackingRef: e.invoiceOrTrackingRef,
      registeredBy: e.registeredBy,
    }));

  const combinedOrdersBreakdown = selectedPairs
    .flatMap((p) => accumMap.get(p.key)?.ordersBreakdown || [])
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const distributableCashHistory = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const mk = toMonthKey(historyYear, m);
    const fm = finalizedMonths.get(mk)!;
    return {
      month: m,
      monthKey: mk,
      labelEs: MONTH_NAMES_ES[idx],
      labelEn: MONTH_NAMES_EN[idx],
      partnerDistributableCash: fm.partnerDistributableCash,
      grossProfit: fm.grossProfit,
      netProfitBeforeTax: fm.netProfitBeforeTax,
      incomeTaxProvision: fm.incomeTaxProvision,
      totalSalesSubtotal: fm.totalSalesSubtotal,
      totalCogsSubtotal: fm.totalCogsSubtotal,
      taxesToPayCRC: fm.totalTaxesToPayGeneratedCRC,
      positiveTaxesCRC: fm.totalPositiveTaxesInFavorCRC,
      shippingTaxInFavorCRC: fm.shippingTaxInFavorCRC,
    };
  });

  const closure = {
    monthYear: aggregatedMetrics.monthYear,
    totalSalesSubtotal: aggregatedMetrics.totalSalesSubtotal,
    totalCogsSubtotal: aggregatedMetrics.totalCogsSubtotal,
    netIvaPayable: aggregatedMetrics.netIvaPayable,
    netProfitBeforeTax: aggregatedMetrics.netProfitBeforeTax,
    incomeTaxProvision: aggregatedMetrics.incomeTaxProvision,
    partnerDistributableCash: aggregatedMetrics.partnerDistributableCash,
  };

  return {
    exchangeRate: sellRate,
    closure,
    metrics: aggregatedMetrics,
    taxComparator,
    selectedMonthsBreakdown,
    shippingEntries: combinedShippingEntries,
    expenseTransactions: combinedExpenses,
    ordersPartsBreakdown: combinedOrdersBreakdown,
    distributableCashHistory,
  };
}

/**
 * Backwards-compatible single-month closure function
 */
export async function syncMonthlyClosure(month: number, year: number, persist = true) {
  return computeMultiMonthFinancialReport([{ month, year }], {
    persistClosures: persist,
    historyYear: year,
  });
}

export async function getDistributableCashHistory(year: number) {
  const report = await computeMultiMonthFinancialReport([{ month: 1, year }], {
    persistClosures: false,
    historyYear: year,
  });
  return report.distributableCashHistory;
}
