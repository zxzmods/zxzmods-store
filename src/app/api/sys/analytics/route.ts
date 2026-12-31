import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { requireStealthSession } from "@/lib/stealthAuth";
import { resolveEffectivePermissions } from "@/lib/backdoorPermissions";
import { computeProductLivePricing } from "@/lib/productPricing";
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

export const dynamic = "force-dynamic";

function getExchangeRate(): number {
  try {
    const cachePaths = [
      path.join(process.cwd(), ".cache", "live_exchange_rate.json"),
      path.join(process.cwd(), "src", "data", "live_exchange_rate.json"),
    ];
    for (const cachePath of cachePaths) {
      if (fs.existsSync(cachePath)) {
        const parsed = JSON.parse(fs.readFileSync(cachePath, "utf-8"));
        if (typeof parsed?.rate === "number" && parsed.rate > 300 && parsed.rate < 1500) {
          return parsed.rate;
        }
      }
    }
  } catch {}
  return 455.21;
}

export interface TimeBucketStat {
  key: string;
  labelEs: string;
  labelEn: string;
  subLabel?: string;
  grossOrdersCRC: number;
  ordersProfitCRC: number;
  partsCostCRC: number;
  realShippingCostCRC?: number;
  shippingTaxInFavorCRC?: number;
  grossServiceCRC: number;
  grossInstallationCRC: number;
  totalProfitCRC: number;
  totalGrossCRC: number;
  pickupGasExpenseCRC: number;
  ordersInProgress: number;
  ordersCompleted: number;
  ordersCount: number;
  unitsSold: number;
}

export async function GET() {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;
  const eff = resolveEffectivePermissions(auth.session.role, auth.session.permissions);
  if (!eff.screens.overview && !eff.screens.analytics && !eff.screens.financial_dashboard) {
    return NextResponse.json(
      { success: false, error: "Forbidden: Analytics/Overview screen permission required." },
      { status: 403 }
    );
  }

  try {
    const [
      orders,
      products,
      combos,
      packages,
      schedules,
      usersCount,
      vehiclesCount,
      auditLogs,
      ratesConfig,
      realCostEntries,
    ] = await Promise.all([
      prisma.order.findMany({
        include: {
          user: {
            select: {
              id: true,
              email: true,
              displayName: true,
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
          priceCRC: true,
          profitCRC: true,
          processingPriceD: true,
          processingPriceCRC: true,
          supplierLastPriceUSD: true,
          dealerDiscountPercent: true,
          shippingPriceD: true,
          shippingPriceCRC: true,
          lockedExchangeRate: true,
          installationPriceCRC: true,
          isInstallationIncluded: true,
          discountPercent: true,
          ivaPercent: true,
          isArchived: true,
        },
      }),
      prisma.combo.findMany({
        select: {
          id: true,
          slug: true,
          titleEs: true,
          priceCRC: true,
          installationPriceCRC: true,
          isArchived: true,
        },
      }),
      prisma.performancePackage.findMany({
        select: {
          id: true,
          slug: true,
          titleEs: true,
          priceCRC: true,
          installationPriceCRC: true,
        },
      }),
      prisma.serviceSchedule.findMany({
        where: { status: { not: "CANCELLED" } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.user.count(),
      prisma.garageVehicle.count(),
      prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
      prisma.logisticsRateConfig.findUnique({
        where: { id: "rates-config" },
      }),
      prisma.orderRealCostEntry.findMany({
        orderBy: { paidAt: "desc" },
      }),
    ]);

    const dbRate =
      ratesConfig?.useManualExchangeRate && ratesConfig?.manualExchangeRateCRC
        ? ratesConfig.manualExchangeRateCRC
        : ratesConfig?.cachedExchangeRateCRC;
    const sellRate =
      typeof dbRate === "number" && dbRate > 300 ? dbRate : getExchangeRate();

    // Build lookup map for products by id, sku, slug
    const productMap = new Map<string, (typeof products)[number]>();
    for (const p of products) {
      productMap.set(p.id, p);
      productMap.set(p.sku, p);
      productMap.set(p.slug, p);
    }

    // Build lookup map for real cost entries by orderId
    const realCostByOrderMap = new Map<string, typeof realCostEntries>();
    let totalRealProductCostCRC = 0;
    let totalRealShippingCostCRC = 0;
    let totalShippingTaxInFavorCRC = 0;
    for (const rc of realCostEntries) {
      const list = realCostByOrderMap.get(rc.orderId) || [];
      list.push(rc);
      realCostByOrderMap.set(rc.orderId, list);
      if (rc.entryType === "SHIPPING_COST") {
        totalRealShippingCostCRC += rc.amountCRC;
        totalShippingTaxInFavorCRC += rc.taxInFavorCRC;
      } else {
        totalRealProductCostCRC += rc.amountCRC;
        totalShippingTaxInFavorCRC += rc.taxInFavorCRC;
      }
    }

    // Build lookup map for schedules by orderId or orderNumber
    const scheduleByOrderMap = new Map<string, (typeof schedules)[number]>();
    for (const s of schedules) {
      if (s.orderId) {
        scheduleByOrderMap.set(s.orderId, s);
      }
    }

    // Global accumulators
    let grossOrdersIncomeCRC = 0;
    let ordersProfitCRC = 0;
    let totalPartsCostCRC = 0;
    let grossServiceIncomeCRC = 0;
    let totalPickupGasExpenseCRC = 0;
    let grossInstallationIncomeCRC = 0;
    let totalTaxCRC = 0;
    let totalDiscountCRC = 0;
    let totalUnitsSold = 0;

    let ordersInProgressCount = 0;
    let ordersCompletedCount = 0;
    let ordersPendingPaymentCount = 0;
    let ordersCancelledCount = 0;
    let electronicInvoicesCount = 0;

    const statusDistribution: Record<string, number> = {};
    const serviceTypeDistribution: Record<string, { count: number; revenueCRC: number }> = {
      shop_installation: { count: 0, revenueCRC: 0 },
      home_installation: { count: 0, revenueCRC: 0 },
      pickup: { count: 0, revenueCRC: 0 },
      delivery: { count: 0, revenueCRC: 0 },
    };

    // Time-series buckets initialization (Costa Rica local calendar UTC-6)
    const now = new Date();
    const nowCr = toCostaRicaDateParts(now);
    const currentYear = nowCr.year;

    const monthNamesEs = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    const monthNamesEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    // 1. Monthly buckets (12 months of current year)
    const monthlyBuckets: TimeBucketStat[] = Array.from({ length: 12 }, (_, m) => ({
      key: `${currentYear}-${String(m + 1).padStart(2, "0")}`,
      labelEs: monthNamesEs[m],
      labelEn: monthNamesEn[m],
      subLabel: `${monthNamesEs[m]} ${currentYear}`,
      grossOrdersCRC: 0,
      ordersProfitCRC: 0,
      partsCostCRC: 0,
      grossServiceCRC: 0,
      grossInstallationCRC: 0,
      totalProfitCRC: 0,
      totalGrossCRC: 0,
      pickupGasExpenseCRC: 0,
      ordersInProgress: 0,
      ordersCompleted: 0,
      ordersCount: 0,
      unitsSold: 0,
    }));

    // 2. Daily buckets (last 14 days ending today in Costa Rica local time)
    const dailyBuckets: TimeBucketStat[] = [];
    const dailyMap = new Map<string, TimeBucketStat>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.UTC(nowCr.year, nowCr.month, nowCr.day - i));
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(d.getUTCDate()).padStart(2, "0");
      const dateKey = `${yyyy}-${mm}-${dd}`;
      const bucket: TimeBucketStat = {
        key: dateKey,
        labelEs: `${d.getUTCDate()} ${monthNamesEs[d.getUTCMonth()]}`,
        labelEn: `${monthNamesEn[d.getUTCMonth()]} ${d.getUTCDate()}`,
        subLabel: dateKey,
        grossOrdersCRC: 0,
        ordersProfitCRC: 0,
        partsCostCRC: 0,
        grossServiceCRC: 0,
        grossInstallationCRC: 0,
        totalProfitCRC: 0,
        totalGrossCRC: 0,
        pickupGasExpenseCRC: 0,
        ordersInProgress: 0,
        ordersCompleted: 0,
        ordersCount: 0,
        unitsSold: 0,
      };
      dailyBuckets.push(bucket);
      dailyMap.set(dateKey, bucket);
    }

    // 3. Hourly buckets (24 hours: 00:00 to 23:00)
    const hourlyBuckets: TimeBucketStat[] = Array.from({ length: 24 }, (_, h) => {
      const hour12 = h === 0 ? "12a" : h < 12 ? `${h}a` : h === 12 ? "12p" : `${h - 12}p`;
      const hour24 = `${String(h).padStart(2, "0")}:00`;
      return {
        key: hour24,
        labelEs: hour12,
        labelEn: hour12,
        subLabel: hour24,
        grossOrdersCRC: 0,
        ordersProfitCRC: 0,
        partsCostCRC: 0,
        grossServiceCRC: 0,
        grossInstallationCRC: 0,
        totalProfitCRC: 0,
        totalGrossCRC: 0,
        pickupGasExpenseCRC: 0,
        ordersInProgress: 0,
        ordersCompleted: 0,
        ordersCount: 0,
        unitsSold: 0,
      };
    });

    // Enriched orders list for Recent Activities table
    const enrichedOrders: Array<{
      id: string;
      orderNumber: string;
      customerName: string;
      customerEmail: string;
      customerPhone: string;
      status: string;
      serviceType: string;
      grossOrdersCRC: number;
      ordersProfitCRC: number;
      grossServiceCRC: number;
      grossInstallationCRC: number;
      totalGrossCRC: number;
      totalProfitCRC: number;
      itemsCount: number;
      firstItemTitle: string;
      createdAt: string;
      updatedAt: string;
      isInstallationPaymentConfirmed: boolean;
    }> = [];

    for (const order of orders) {
      const statusUpper = (order.status || "PENDING").toUpperCase();
      statusDistribution[statusUpper] = (statusDistribution[statusUpper] || 0) + 1;

      const isCancelled = statusUpper === "CANCELLED" || statusUpper === "REJECTED";
      const isCompleted = statusUpper === "COMPLETED" || statusUpper === "DELIVERED";
      const isPendingVerification =
        statusUpper === "PENDING" ||
        statusUpper === "CONFIRM_SERVICE_PAYMENT" ||
        statusUpper === "CONFIRM_INSTALLATION_PAYMENT";
      const isInProgress = !isCancelled && !isCompleted;

      if (isCancelled) {
        ordersCancelledCount++;
      } else if (isCompleted) {
        ordersCompletedCount++;
      } else {
        ordersInProgressCount++;
      }

      if (isPendingVerification) {
        ordersPendingPaymentCount++;
      }

      if (order.requiresElectronicInvoice) {
        electronicInvoicesCount++;
      }

      // Parse itemsJson to compute exact product profit, cost, and units
      let itemsList: any[] = [];
      try {
        const parsed = typeof order.itemsJson === "string" ? JSON.parse(order.itemsJson) : order.itemsJson;
        if (Array.isArray(parsed)) itemsList = parsed;
      } catch {}

      let orderItemsProfitCRC = 0;
      let orderItemsCostCRC = 0;
      let orderUnitsCount = 0;
      let orderItemsInstallSumCRC = 0;

      for (const item of itemsList) {
        const qty = Math.max(1, Number(item.quantity) || 1);
        orderUnitsCount += qty;

        const rawId = String(item.id || "").split("__")[0];
        const sku = String(item.sku || "");
        const matchedProduct = productMap.get(rawId) || productMap.get(sku);

        const unitPriceCRC = Number(item.priceCRC) || matchedProduct?.priceCRC || 0;

        if (matchedProduct) {
          // Project live profit with USD exchange rate fluctuation reflected (not theoretical initial profit)
          const livePricing = computeProductLivePricing(matchedProduct, sellRate);
          const unitCost = livePricing.liveBaseCostCRC;
          const unitProfit =
            matchedProduct.profitCRC > 0
              ? livePricing.effectiveProfitCRC
              : unitCost > 0
              ? Math.max(0, unitPriceCRC - unitCost)
              : Math.round(unitPriceCRC * 0.28);

          orderItemsProfitCRC += unitProfit * qty;
          orderItemsCostCRC += (unitCost > 0 ? unitCost : Math.max(0, unitPriceCRC - unitProfit)) * qty;
        } else {
          const estimatedProfit = Math.round(unitPriceCRC * 0.28);
          orderItemsProfitCRC += estimatedProfit * qty;
          orderItemsCostCRC += Math.max(0, unitPriceCRC - estimatedProfit) * qty;
        }

        if (item.installationPriceCRC) {
          orderItemsInstallSumCRC += Number(item.installationPriceCRC) * qty;
        }
      }

      // Parse serviceDocumentsJson for any additional metadata
      let parsedDoc: any = {};
      if (order.serviceDocumentsJson) {
        try {
          parsedDoc =
            typeof order.serviceDocumentsJson === "string"
              ? JSON.parse(order.serviceDocumentsJson)
              : order.serviceDocumentsJson;
        } catch {}
      }

      const discountCRC = resolveOrderDiscountCRC(order);
      const baseGrossPartsCRC = Math.max(
        0,
        (Number(order.partsSubtotalCRC) || Number(order.totalCRC) || 0) - discountCRC
      );
      const staffTotalRes = resolveEffectiveStaffOrderTotalCRC(order, baseGrossPartsCRC);
      const orderGrossPartsCRC = staffTotalRes.effectiveTotalCRC;
      const payoutDeltaCRC = staffTotalRes.hasOverride ? staffTotalRes.adjustmentDeltaCRC : 0;

      // Prefer registered real product & net shipping costs from OrderRealCostEntry when available
      const orderRealEntries = realCostByOrderMap.get(order.id) || [];
      let usedExplicitCostOverride = false;
      if (orderRealEntries.length > 0) {
        const realProdCRC = orderRealEntries
          .filter((e) => e.entryType === "PRODUCT_COST")
          .reduce((s, e) => s + e.amountCRC, 0);
        const realShipNetCRC = orderRealEntries
          .filter((e) => e.entryType === "SHIPPING_COST")
          .reduce((s, e) => s + e.netCostExclTaxCRC, 0);
        if (realProdCRC > 0 || realShipNetCRC > 0) {
          orderItemsCostCRC = Math.round(
            (realProdCRC > 0 ? realProdCRC : orderItemsCostCRC) + realShipNetCRC
          );
          const netSaleExclVat = Math.round(orderGrossPartsCRC / 1.13);
          orderItemsProfitCRC = Math.max(0, netSaleExclVat - orderItemsCostCRC);
          usedExplicitCostOverride = true;
        }
      } else if (typeof parsedDoc?.orderPartsCostCRC === "number" && parsedDoc.orderPartsCostCRC >= 0) {
        orderItemsCostCRC = Number(parsedDoc.orderPartsCostCRC);
        const netSaleExclVat = Math.round(orderGrossPartsCRC / 1.13);
        orderItemsProfitCRC = Math.max(0, netSaleExclVat - orderItemsCostCRC);
        usedExplicitCostOverride = true;
      }

      const netOrderProfitCRC = usedExplicitCostOverride
        ? orderItemsProfitCRC
        : Math.max(0, orderItemsProfitCRC - discountCRC + Math.round(payoutDeltaCRC / 1.13));

      // Service / Transport gross income for this order
      const matchedSched =
        scheduleByOrderMap.get(order.id) || scheduleByOrderMap.get(order.orderNumber);
      const orderServiceCRC = Math.max(
        (Number(order.shippingCostCRC) || 0) + (Number(order.pickupCostCRC) || 0),
        Number(parsedDoc?.serviceCostCRC) || 0,
        Number(matchedSched?.costCRC) || 0
      );

      // Installation gross income for this order
      const orderInstallCRC = Math.max(
        (Number(order.installationCostCRC) || 0) + (Number(order.laborSubtotalCRC) || 0),
        Number(parsedDoc?.installationCostCRC) || 0,
        orderItemsInstallSumCRC
      );

      // Gasoline Expense rule for Pick-up Service:
      // "From the service the pick-up is the only one that needs to get subtracted 500 colones per km due to gasoline from the profit. Is the only non-complete profit"
      const isPickup =
        (order.serviceType || "").toUpperCase().includes("PICKUP") ||
        (matchedSched?.serviceType || "").toLowerCase() === "pickup" ||
        (Number(order.pickupCostCRC) || 0) > 0;

      let pickupKm = 0;
      if (isPickup) {
        if (typeof parsedDoc?.distanceKm === "number" && parsedDoc.distanceKm > 0) {
          pickupKm = parsedDoc.distanceKm;
        } else if (typeof matchedSched?.distanceKm === "number" && matchedSched.distanceKm > 0) {
          pickupKm = matchedSched.distanceKm;
        } else if (Number(order.pickupCostCRC) > 0) {
          const baseRate = 1500;
          pickupKm = Number(order.pickupCostCRC) > 10000
            ? Math.round((Number(order.pickupCostCRC) - 10000) / baseRate)
            : Math.round(Number(order.pickupCostCRC) / baseRate);
        }
      }

      const pickupGasExpenseCRC = isPickup && pickupKm > 0 ? Math.round(pickupKm * 500) : 0;
      const serviceProfitCRC = Math.max(0, orderServiceCRC - pickupGasExpenseCRC);

      // =====================================================================
      // STRICT PAID INCOME RULE:
      // "Don't add income that hasn't been payed. Ex, if an order is projected
      // for an installation cost, but the installation hasn't been payed
      // (installation payment proof added to order) then don't add the income
      // to the data. Only add if payment proof and payment has been confirmed."
      // =====================================================================

      // 1. Parts Payment: Requires order.paymentProofUrl and non-pending confirmed status
      //    Supports 70%/30% Split Payment: only count 70% until the remaining 30% is also paid & confirmed!
      const hasPartsProof = Boolean(order.paymentProofUrl && order.paymentProofUrl.trim().length > 0);
      const isPartsConfirmed =
        hasPartsProof &&
        statusUpper !== "COTIZACION" &&
        statusUpper !== "PENDING" &&
        statusUpper !== "PAYMENT_PENDING" &&
        statusUpper !== "PAYMENT_CONFIRMATION" &&
        statusUpper !== "PAYMENT_REJECTED" &&
        statusUpper !== "CANCELLED" &&
        statusUpper !== "REJECTED";

      const splitPayment = extractSplitPayment(order);
      const is30Confirmed = Boolean(splitPayment && isRemaining30Confirmed(order));
      const lastPayment = extractLastPayment(order);
      const isLpFinalConfirmed = Boolean(lastPayment && isLastPaymentFinalConfirmed(order));
      const fullTaxCRC = Number(order.taxCRC) || 0;

      // Primary slice (100% full order OR 70% upfront deposit OR Last Payment initial amount)
      let slice1GrossPartsCRC = 0;
      let slice1ProfitCRC = 0;
      let slice1PartsCostCRC = 0;
      let slice1TaxCRC = 0;
      let slice1DiscountCRC = 0;

      // Secondary slice (30% remaining balance OR Last Payment final balance, ONLY when confirmed)
      let slice2GrossPartsCRC = 0;
      let slice2ProfitCRC = 0;
      let slice2PartsCostCRC = 0;
      let slice2TaxCRC = 0;
      let slice2DiscountCRC = 0;

      if (lastPayment) {
        const lpInitialPaid =
          lastPayment.initialAmountCRC > 0 && isPartsConfirmed;
        if (lpInitialPaid) {
          const initialPartsGross = Math.min(orderGrossPartsCRC, lastPayment.initialAmountCRC);
          const ratioInit = orderGrossPartsCRC > 0 ? initialPartsGross / orderGrossPartsCRC : 0;
          slice1GrossPartsCRC = initialPartsGross;
          slice1ProfitCRC = Math.round(netOrderProfitCRC * ratioInit);
          slice1PartsCostCRC = Math.round(orderItemsCostCRC * ratioInit);
          slice1TaxCRC = Math.round(fullTaxCRC * ratioInit);
          slice1DiscountCRC = Math.round(discountCRC * ratioInit);
        }
        if (isLpFinalConfirmed && statusUpper !== "COTIZACION") {
          slice2GrossPartsCRC = Math.max(0, orderGrossPartsCRC - slice1GrossPartsCRC);
          slice2ProfitCRC = Math.max(0, netOrderProfitCRC - slice1ProfitCRC);
          slice2PartsCostCRC = Math.max(0, orderItemsCostCRC - slice1PartsCostCRC);
          slice2TaxCRC = Math.max(0, fullTaxCRC - slice1TaxCRC);
          slice2DiscountCRC = Math.max(0, discountCRC - slice1DiscountCRC);
        }
      } else if (isPartsConfirmed) {
        if (splitPayment) {
          const initial70Gross = Math.min(
            orderGrossPartsCRC,
            Math.max(0, Number(splitPayment.initial70AmountCRC) || Math.round(orderGrossPartsCRC * 0.7))
          );
          const ratio70 = orderGrossPartsCRC > 0 ? initial70Gross / orderGrossPartsCRC : 0.7;

          slice1GrossPartsCRC = initial70Gross;
          slice1ProfitCRC = Math.round(netOrderProfitCRC * ratio70);
          slice1PartsCostCRC = Math.round(orderItemsCostCRC * ratio70);
          slice1TaxCRC = Math.round(fullTaxCRC * ratio70);
          slice1DiscountCRC = Math.round(discountCRC * ratio70);

          if (is30Confirmed) {
            slice2GrossPartsCRC = Math.max(0, orderGrossPartsCRC - slice1GrossPartsCRC);
            slice2ProfitCRC = Math.max(0, netOrderProfitCRC - slice1ProfitCRC);
            slice2PartsCostCRC = Math.max(0, orderItemsCostCRC - slice1PartsCostCRC);
            slice2TaxCRC = Math.max(0, fullTaxCRC - slice1TaxCRC);
            slice2DiscountCRC = Math.max(0, discountCRC - slice1DiscountCRC);
          }
        } else {
          slice1GrossPartsCRC = orderGrossPartsCRC;
          slice1ProfitCRC = netOrderProfitCRC;
          slice1PartsCostCRC = orderItemsCostCRC;
          slice1TaxCRC = fullTaxCRC;
          slice1DiscountCRC = discountCRC;
        }
      }

      const trancheHacienda = resolveTrancheHaciendaConfig(order, {
        splitData: splitPayment,
        lastPaymentData: lastPayment,
        grossTotalCRC: orderGrossPartsCRC,
      });
      if (!trancheHacienda.primaryHacienda) {
        // Non-Hacienda primary tranche: 13% IVA converts directly into profit (0 tax payable)
        const savedIva1 = slice1GrossPartsCRC > 0 ? Math.round(slice1GrossPartsCRC - slice1GrossPartsCRC / 1.13) : 0;
        slice1ProfitCRC += savedIva1;
        slice1TaxCRC = 0;
      }
      if (!trancheHacienda.secondaryHacienda) {
        // Non-Hacienda secondary tranche (e.g. 30% or Last Payment Final): 13% IVA converts directly into profit
        const savedIva2 = slice2GrossPartsCRC > 0 ? Math.round(slice2GrossPartsCRC - slice2GrossPartsCRC / 1.13) : 0;
        slice2ProfitCRC += savedIva2;
        slice2TaxCRC = 0;
      }

      const effectiveGrossPartsCRC = slice1GrossPartsCRC + slice2GrossPartsCRC;
      const effectiveNetOrderProfitCRC = slice1ProfitCRC + slice2ProfitCRC;
      const effectivePartsCostCRC = slice1PartsCostCRC + slice2PartsCostCRC;
      const effectiveTaxCRC = slice1TaxCRC + slice2TaxCRC;
      const effectiveDiscountCRC = slice1DiscountCRC + slice2DiscountCRC;
      const effectiveUnitsSold = isPartsConfirmed ? orderUnitsCount : 0;

      // 2. Service Payment: Requires servicePaymentProofUrl or schedule proof and confirmed status
      const hasServiceProof = Boolean(
        (order.servicePaymentProofUrl && order.servicePaymentProofUrl.trim().length > 0) ||
        (matchedSched?.paymentProofUrl && matchedSched.paymentProofUrl.trim().length > 0)
      );
      const isServiceConfirmed =
        hasServiceProof &&
        statusUpper !== "COTIZACION" &&
        statusUpper !== "PENDING" &&
        statusUpper !== "PAYMENT_PENDING" &&
        statusUpper !== "PAYMENT_CONFIRMATION" &&
        statusUpper !== "PROGRAM_SERVICE" &&
        statusUpper !== "CONFIRM_SERVICE_PAYMENT" &&
        statusUpper !== "PAYMENT_REJECTED" &&
        statusUpper !== "CANCELLED" &&
        statusUpper !== "REJECTED" &&
        parsedDoc?.servicePaymentRejected !== true;

      const effectiveServiceCRC = isServiceConfirmed ? orderServiceCRC : 0;
      const effectivePickupGasExpenseCRC = isServiceConfirmed ? pickupGasExpenseCRC : 0;
      const effectiveServiceProfitCRC = isServiceConfirmed
        ? Math.max(0, orderServiceCRC - pickupGasExpenseCRC)
        : 0;

      // 3. Installation Payment: Requires installationPaymentProofUrl or explicit confirmation
      const hasInstallProof =
        Boolean(order.installationPaymentProofUrl && order.installationPaymentProofUrl.trim().length > 0) ||
        parsedDoc?.installationPaymentConfirmed === true ||
        Boolean(parsedDoc?.installationPaymentProofUrl && parsedDoc.installationPaymentProofUrl.trim().length > 0) ||
        Boolean(parsedDoc?.receiptUrl && parsedDoc.receiptUrl.trim().length > 0);

      const isInstallConfirmed =
        hasInstallProof &&
        statusUpper !== "COTIZACION" &&
        statusUpper !== "PENDING" &&
        statusUpper !== "PAYMENT_PENDING" &&
        statusUpper !== "PAYMENT_CONFIRMATION" &&
        statusUpper !== "INSTALLING" &&
        statusUpper !== "INSTALLATION_PAYMENT" &&
        statusUpper !== "CONFIRM_INSTALLATION_PAYMENT" &&
        statusUpper !== "PAYMENT_REJECTED" &&
        statusUpper !== "CANCELLED" &&
        statusUpper !== "REJECTED" &&
        parsedDoc?.installationPaymentRejected !== true &&
        (parsedDoc?.installationPaymentConfirmed === true ||
          ["READY_TO_SET_RETURN_DATE", "READY_FOR_PICKUP", "READY_TO_PICK_UP", "COMPLETED"].includes(statusUpper));

      const effectiveInstallCRC = isInstallConfirmed ? orderInstallCRC : 0;

      const orderTotalProfitCRC =
        effectiveNetOrderProfitCRC + effectiveServiceProfitCRC + effectiveInstallCRC;
      const orderTotalGrossCRC =
        effectiveGrossPartsCRC + effectiveServiceCRC + effectiveInstallCRC;

      if (!isCancelled) {
        grossOrdersIncomeCRC += effectiveGrossPartsCRC;
        ordersProfitCRC += effectiveNetOrderProfitCRC;
        totalPartsCostCRC += effectivePartsCostCRC;
        grossServiceIncomeCRC += effectiveServiceCRC;
        totalPickupGasExpenseCRC += effectivePickupGasExpenseCRC;
        grossInstallationIncomeCRC += effectiveInstallCRC;
        totalTaxCRC += effectiveTaxCRC;
        totalDiscountCRC += effectiveDiscountCRC;
        totalUnitsSold += effectiveUnitsSold;

        // Service distribution (only if service or installation confirmed)
        const st = (order.serviceType || "").toUpperCase();
        if (effectiveServiceCRC > 0 || effectiveInstallCRC > 0) {
          if (st.includes("PICKUP")) {
            serviceTypeDistribution.pickup.count++;
            serviceTypeDistribution.pickup.revenueCRC += effectiveServiceCRC + effectiveInstallCRC;
          } else if (st.includes("HOME")) {
            serviceTypeDistribution.home_installation.count++;
            serviceTypeDistribution.home_installation.revenueCRC += effectiveServiceCRC + effectiveInstallCRC;
          } else if (st.includes("SHIPPING") || st.includes("DELIVERY")) {
            serviceTypeDistribution.delivery.count++;
            serviceTypeDistribution.delivery.revenueCRC += effectiveServiceCRC;
          } else {
            serviceTypeDistribution.shop_installation.count++;
            serviceTypeDistribution.shop_installation.revenueCRC += effectiveInstallCRC;
          }
        }

        // Helper to bucket income & activity into the exact Costa Rica local date the payment proof was sent
        const applyToTimeBuckets = (
          targetDate: Date,
          delta: {
            grossOrdersCRC?: number;
            ordersProfitCRC?: number;
            partsCostCRC?: number;
            grossServiceCRC?: number;
            grossInstallationCRC?: number;
            pickupGasExpenseCRC?: number;
            totalProfitCRC?: number;
            totalGrossCRC?: number;
            ordersCount?: number;
            unitsSold?: number;
            ordersInProgress?: number;
            ordersCompleted?: number;
          }
        ) => {
          const cr = toCostaRicaDateParts(targetDate);
          const targets: TimeBucketStat[] = [];
          if (cr.year === currentYear && monthlyBuckets[cr.month]) {
            targets.push(monthlyBuckets[cr.month]);
          }
          const db = dailyMap.get(cr.dateKey);
          if (db) targets.push(db);
          if (hourlyBuckets[cr.hour]) targets.push(hourlyBuckets[cr.hour]);

          for (const b of targets) {
            if (delta.grossOrdersCRC) b.grossOrdersCRC += delta.grossOrdersCRC;
            if (delta.ordersProfitCRC) b.ordersProfitCRC += delta.ordersProfitCRC;
            if (delta.partsCostCRC) b.partsCostCRC += delta.partsCostCRC;
            if (delta.grossServiceCRC) b.grossServiceCRC += delta.grossServiceCRC;
            if (delta.grossInstallationCRC) b.grossInstallationCRC += delta.grossInstallationCRC;
            if (delta.pickupGasExpenseCRC) b.pickupGasExpenseCRC += delta.pickupGasExpenseCRC;
            if (delta.totalProfitCRC) b.totalProfitCRC += delta.totalProfitCRC;
            if (delta.totalGrossCRC) b.totalGrossCRC += delta.totalGrossCRC;
            if (delta.ordersCount) b.ordersCount += delta.ordersCount;
            if (delta.unitsSold) b.unitsSold += delta.unitsSold;
            if (delta.ordersInProgress) b.ordersInProgress += delta.ordersInProgress;
            if (delta.ordersCompleted) b.ordersCompleted += delta.ordersCompleted;
          }
        };

        // 1. Primary payment proof date (or order.createdAt if no payment proof yet)
        const primaryPayDate = isPartsConfirmed
          ? resolvePrimaryPaymentDate(order, parsedDoc)
          : new Date(order.createdAt);

        applyToTimeBuckets(primaryPayDate, {
          grossOrdersCRC: slice1GrossPartsCRC,
          ordersProfitCRC: slice1ProfitCRC,
          partsCostCRC: slice1PartsCostCRC,
          totalProfitCRC: slice1ProfitCRC,
          totalGrossCRC: slice1GrossPartsCRC,
          ordersCount: 1,
          unitsSold: effectiveUnitsSold,
          ordersInProgress: isInProgress ? 1 : 0,
          ordersCompleted: isCompleted ? 1 : 0,
        });

        // 2. Remaining 30% split OR Last Payment Final balance proof date (only when confirmed)
        if (slice2GrossPartsCRC > 0) {
          const slice2Date = lastPayment
            ? resolveLastPaymentFinalDate(order, parsedDoc, lastPayment)
            : resolveRemaining30PaymentDate(order, parsedDoc, splitPayment);
          applyToTimeBuckets(slice2Date, {
            grossOrdersCRC: slice2GrossPartsCRC,
            ordersProfitCRC: slice2ProfitCRC,
            partsCostCRC: slice2PartsCostCRC,
            totalProfitCRC: slice2ProfitCRC,
            totalGrossCRC: slice2GrossPartsCRC,
          });
        }

        // 3. Service / Transport payment proof date
        if (effectiveServiceCRC > 0) {
          const servicePayDate =
            lastPayment && isLpFinalConfirmed
              ? resolveLastPaymentFinalDate(order, parsedDoc, lastPayment)
              : resolveServicePaymentDate(order, parsedDoc, matchedSched);
          applyToTimeBuckets(servicePayDate, {
            grossServiceCRC: effectiveServiceCRC,
            pickupGasExpenseCRC: effectivePickupGasExpenseCRC,
            totalProfitCRC: effectiveServiceProfitCRC,
            totalGrossCRC: effectiveServiceCRC,
          });
        }

        // 4. Installation payment proof date
        if (effectiveInstallCRC > 0) {
          const installPayDate =
            lastPayment && isLpFinalConfirmed
              ? resolveLastPaymentFinalDate(order, parsedDoc, lastPayment)
              : resolveInstallPaymentDate(order, parsedDoc);
          applyToTimeBuckets(installPayDate, {
            grossInstallationCRC: effectiveInstallCRC,
            totalProfitCRC: effectiveInstallCRC,
            totalGrossCRC: effectiveInstallCRC,
          });
        }
      }

      const displayActivityDate = isPartsConfirmed
        ? resolvePrimaryPaymentDate(order, parsedDoc)
        : order.createdAt;

      enrichedOrders.push({
        id: order.id,
        orderNumber: order.orderNumber,
        customerName:
          order.customerName ||
          order.user?.displayName ||
          order.user?.email?.split("@")[0] ||
          order.guestEmail ||
          "Cliente ZxZ",
        customerEmail: order.user?.email || order.guestEmail || "",
        customerPhone: order.customerPhone || order.user?.phoneNumber || "",
        status: order.status,
        serviceType: order.serviceType,
        grossOrdersCRC: effectiveGrossPartsCRC,
        ordersProfitCRC: effectiveNetOrderProfitCRC,
        grossServiceCRC: effectiveServiceCRC,
        grossInstallationCRC: effectiveInstallCRC,
        totalGrossCRC: orderTotalGrossCRC,
        totalProfitCRC: orderTotalProfitCRC,
        itemsCount: orderUnitsCount,
        firstItemTitle: itemsList[0]?.title || itemsList[0]?.name || `Orden #${order.orderNumber}`,
        createdAt: displayActivityDate.toISOString(),
        updatedAt: order.updatedAt.toISOString(),
        isInstallationPaymentConfirmed: isInstallConfirmed,
      });
    }

    // Bucket registered real shipping costs & tax-in-favor into time buckets by paidAt date
    for (const rc of realCostEntries) {
      const cr = toCostaRicaDateParts(rc.paidAt);
      const targets: TimeBucketStat[] = [];
      if (cr.year === currentYear && monthlyBuckets[cr.month]) {
        targets.push(monthlyBuckets[cr.month]);
      }
      const db = dailyMap.get(cr.dateKey);
      if (db) targets.push(db);
      if (hourlyBuckets[cr.hour]) targets.push(hourlyBuckets[cr.hour]);
      for (const b of targets) {
        if (rc.entryType === "SHIPPING_COST") {
          b.realShippingCostCRC = (b.realShippingCostCRC || 0) + Math.round(rc.amountCRC);
        }
        if (rc.taxInFavorCRC > 0) {
          b.shippingTaxInFavorCRC =
            (b.shippingTaxInFavorCRC || 0) + Math.round(rc.taxInFavorCRC);
        }
      }
    }

    const totalProfitCRC =
      ordersProfitCRC + Math.max(0, grossServiceIncomeCRC - totalPickupGasExpenseCRC) + grossInstallationIncomeCRC;
    const totalConsolidatedGrossCRC =
      grossOrdersIncomeCRC + grossServiceIncomeCRC + grossInstallationIncomeCRC;
    const validOrdersCount = Math.max(0, orders.length - ordersCancelledCount);
    const averageOrderValueCRC =
      validOrdersCount > 0 ? Math.round(totalConsolidatedGrossCRC / validOrdersCount) : 0;
    const profitMarginPercent =
      totalConsolidatedGrossCRC > 0
        ? Math.round((totalProfitCRC / totalConsolidatedGrossCRC) * 1000) / 10
        : 0;

    // Month-over-month comparison (Costa Rica local month)
    const curMonthIdx = nowCr.month;
    const prevMonthIdx = curMonthIdx > 0 ? curMonthIdx - 1 : 11;
    const curMonthGross = monthlyBuckets[curMonthIdx]?.totalGrossCRC || 0;
    const prevMonthGross = monthlyBuckets[prevMonthIdx]?.totalGrossCRC || 0;
    const monthGrowthPercent =
      prevMonthGross > 0
        ? Math.round(((curMonthGross - prevMonthGross) / prevMonthGross) * 100)
        : curMonthGross > 0
        ? 100
        : 0;

    const catalogProfitProjections = products
      .filter((p) => !p.isArchived)
      .map((p) => ({
        product: p,
        livePricing: computeProductLivePricing(p, sellRate),
      }));

    const profitAlertProducts = catalogProfitProjections
      .filter((item) => item.livePricing.hasProfitAlert)
      .map(({ product: p, livePricing }) => ({
        id: p.id,
        sku: p.sku,
        slug: p.slug,
        nameEs: p.nameEs,
        nameEn: p.nameEn,
        lockedTPriceCRC: livePricing.lockedTPriceCRC,
        initialProfitCRC: livePricing.initialProfitCRC,
        effectiveProfitCRC: livePricing.effectiveProfitCRC,
        profitDeltaCRC: livePricing.profitDeltaCRC,
        profitLossPercent: livePricing.profitLossPercent,
        alertThresholdProfitCRC: livePricing.alertThresholdProfitCRC,
        suggestedTPriceCRC: livePricing.suggestedTPriceCRC,
      }));

    return NextResponse.json({
      success: true,
      exchangeRate: sellRate,
      profitAlertProducts,
      kpis: {
        grossOrdersIncomeCRC,
        ordersProfitCRC,
        totalPartsCostCRC,
        totalRealProductCostCRC: Math.round(totalRealProductCostCRC),
        totalRealShippingCostCRC: Math.round(totalRealShippingCostCRC),
        totalShippingTaxInFavorCRC: Math.round(totalShippingTaxInFavorCRC),
        grossServiceIncomeCRC,
        totalPickupGasExpenseCRC,
        grossInstallationIncomeCRC,
        totalProfitCRC,
        totalConsolidatedGrossCRC,
        totalTaxCRC,
        totalDiscountCRC,
        averageOrderValueCRC,
        profitMarginPercent,
        monthGrowthPercent,
        ordersInProgressCount,
        ordersCompletedCount,
        ordersPendingPaymentCount,
        ordersCancelledCount,
        totalOrdersCount: orders.length,
        scheduledServicesCount: schedules.length,
        electronicInvoicesCount,
        totalUnitsSold,
        usersCount,
        vehiclesCount,
        activeProductsCount: products.filter((p) => !p.isArchived).length,
        activeCombosCount: combos.filter((c) => !c.isArchived).length,
        packagesCount: packages.length,
      },
      statusDistribution,
      serviceTypeDistribution,
      series: {
        months: monthlyBuckets,
        days: dailyBuckets,
        hours: hourlyBuckets,
      },
      recentOrders: enrichedOrders.slice(0, 25),
      recentAuditLogs: auditLogs,
    });
  } catch (error) {
    console.error("[SYS_ANALYTICS_GET_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to compute backdoor analytics" },
      { status: 500 }
    );
  }
}
