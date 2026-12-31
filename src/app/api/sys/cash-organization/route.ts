import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStealthPermission } from "@/lib/stealthAuth";
import {
  getLiveExchangeRate,
  getExchangeRateForDate,
  getCostaRicaDateString,
} from "@/lib/exchangeRate";
import { recordAuditLog } from "@/lib/audit";
import {
  extractSplitPayment,
  isRemaining30Confirmed,
  extractLastPayment,
  isLastPaymentFinalConfirmed,
  parseOrderDocs,
} from "@/lib/splitPayment";
import {
  extractStaffFinanceUn,
  resolveEffectiveStaffOrderTotalCRC,
  PaymentStageKey,
} from "@/lib/staffOrderControls";
import {
  resolvePrimaryPaymentDate,
  resolveRemaining30PaymentDate,
  resolveLastPaymentFinalDate,
  resolveServicePaymentDate,
  resolveInstallPaymentDate,
} from "@/lib/paymentDates";

export const dynamic = "force-dynamic";

type CashAccountId = "COLONES_BANK" | "MERAKI_USA_BANK" | "PAYPAL";

const CASH_ACCOUNTS_META: Array<{
  id: CashAccountId;
  labelEs: string;
  labelEn: string;
  shortEs: string;
  shortEn: string;
  nativeCurrency: "CRC" | "USD";
  accentHex: string;
}> = [
  {
    id: "COLONES_BANK",
    labelEs: "Cuenta Bancaria Colones",
    labelEn: "Colones Bank Account",
    shortEs: "Banco Colones (₡)",
    shortEn: "Colones Bank (₡)",
    nativeCurrency: "CRC",
    accentHex: "#0284C7",
  },
  {
    id: "MERAKI_USA_BANK",
    labelEs: "Meraki Bank Account USA",
    labelEn: "Meraki Bank Account USA",
    shortEs: "Meraki USA ($)",
    shortEn: "Meraki USA ($)",
    nativeCurrency: "USD",
    accentHex: "#0F172A",
  },
  {
    id: "PAYPAL",
    labelEs: "PayPal",
    labelEn: "PayPal",
    shortEs: "PayPal ($)",
    shortEn: "PayPal ($)",
    nativeCurrency: "USD",
    accentHex: "#1E3A8A",
  },
];

const VALID_CASH_ACCOUNT_SET = new Set<string>(CASH_ACCOUNTS_META.map((a) => a.id));

function normalizeCashAccountId(raw: unknown): CashAccountId | null {
  if (typeof raw !== "string") return null;
  const up = raw.trim().toUpperCase();
  return VALID_CASH_ACCOUNT_SET.has(up) ? (up as CashAccountId) : null;
}

interface AccountMovement {
  id: string;
  kind:
    | "ORDER_INFLOW"
    | "OPENING_BALANCE"
    | "DEPOSIT"
    | "TRANSFER_IN"
    | "TRANSFER_OUT"
    | "REAL_COST"
    | "EXPENSE"
    | "PROFIT_PAYOUT";
  direction: "IN" | "OUT";
  accountId: CashAccountId;
  counterpartAccountId?: CashAccountId | null;
  titleEs: string;
  titleEn: string;
  subtitle?: string | null;
  orderNumber?: string | null;
  recipientName?: string | null;
  category?: string | null;
  amountCRC: number;
  amountUSD: number;
  currency: "CRC" | "USD";
  amountOriginal: number;
  occurredAt: string;
  registeredBy?: string | null;
  deletableLedgerId?: string | null;
}

async function resolveLiveSellRate(): Promise<number> {
  const [ratesConfig, liveRateInfo] = await Promise.all([
    prisma.logisticsRateConfig.findUnique({ where: { id: "rates-config" } }),
    getLiveExchangeRate().catch(() => ({ rate: 500 })),
  ]);
  const r =
    ratesConfig?.useManualExchangeRate && ratesConfig?.manualExchangeRateCRC
      ? ratesConfig.manualExchangeRateCRC
      : liveRateInfo.rate || ratesConfig?.cachedExchangeRateCRC || 500;
  return Number.isFinite(r) && r > 300 ? r : 500;
}

export async function GET() {
  const auth = await requireStealthPermission({ screen: "cash_organization" });
  if (!auth.authorized) return auth.response;

  try {
    const [sellRate, orders, schedules, realCosts, ledgerEntries, retainedRates] = await Promise.all([
      resolveLiveSellRate(),
      prisma.order.findMany({
        where: {
          status: { notIn: ["CANCELLED", "REJECTED"] },
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          totalCRC: true,
          partsSubtotalCRC: true,
          discountCRC: true,
          shippingCostCRC: true,
          pickupCostCRC: true,
          installationCostCRC: true,
          laborSubtotalCRC: true,
          paidCurrency: true,
          paymentProofUrl: true,
          servicePaymentProofUrl: true,
          installationPaymentProofUrl: true,
          serviceDocumentsJson: true,
          customerName: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.serviceSchedule.findMany({
        where: { status: { not: "CANCELLED" } },
        select: {
          orderId: true,
          costCRC: true,
          paymentProofUrl: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.orderRealCostEntry.findMany({
        orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
      }),
      prisma.cashLedgerEntry.findMany({
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      }),
      prisma.bccrExchangeRate.findMany({
        select: { date: true, sellRate: true },
      }),
    ]);

    const retainedRateMap = new Map<string, number>();
    for (const r of retainedRates) {
      if (r.sellRate > 300) retainedRateMap.set(r.date, r.sellRate);
    }

    const scheduleByOrderMap = new Map<string, (typeof schedules)[number]>();
    for (const s of schedules) {
      if (s.orderId) scheduleByOrderMap.set(s.orderId, s);
    }

    type AccountBucket = {
      id: CashAccountId;
      labelEs: string;
      labelEn: string;
      shortEs: string;
      shortEn: string;
      nativeCurrency: "CRC" | "USD";
      accentHex: string;
      openingBalanceCRC: number;
      openingBalanceUSD: number;
      orderInflowsCRC: number;
      orderInflowsUSD: number;
      orderPaymentsCount: number;
      depositsCRC: number;
      depositsUSD: number;
      transfersInCRC: number;
      transfersInUSD: number;
      transfersOutCRC: number;
      transfersOutUSD: number;
      realCostsDrawnCRC: number;
      realCostsDrawnUSD: number;
      realCostsCount: number;
      expensesDrawnCRC: number;
      expensesDrawnUSD: number;
      expensesCount: number;
      profitPayoutsCRC: number;
      profitPayoutsUSD: number;
      profitPayoutsCount: number;
      availableBalanceCRC: number;
      availableBalanceUSD: number;
      movements: AccountMovement[];
    };

    const buckets = new Map<CashAccountId, AccountBucket>();
    for (const meta of CASH_ACCOUNTS_META) {
      buckets.set(meta.id, {
        ...meta,
        openingBalanceCRC: 0,
        openingBalanceUSD: 0,
        orderInflowsCRC: 0,
        orderInflowsUSD: 0,
        orderPaymentsCount: 0,
        depositsCRC: 0,
        depositsUSD: 0,
        transfersInCRC: 0,
        transfersInUSD: 0,
        transfersOutCRC: 0,
        transfersOutUSD: 0,
        realCostsDrawnCRC: 0,
        realCostsDrawnUSD: 0,
        realCostsCount: 0,
        expensesDrawnCRC: 0,
        expensesDrawnUSD: 0,
        expensesCount: 0,
        profitPayoutsCRC: 0,
        profitPayoutsUSD: 0,
        profitPayoutsCount: 0,
        availableBalanceCRC: 0,
        availableBalanceUSD: 0,
        movements: [],
      });
    }

    // Track any order payments routed to CASH (not one of the 3 bank/PayPal accounts) for visibility
    let cashInflowsUnbankedCRC = 0;
    let cashInflowsUnbankedCount = 0;

    // 1. Inflows from confirmed order payments mapped to COLONES_BANK, MERAKI_USA_BANK, or PAYPAL
    for (const order of orders) {
      const statusUpper = String(order.status || "").toUpperCase();
      const docs = parseOrderDocs(order);
      const sf = extractStaffFinanceUn(order);
      const dests = sf.paymentDestinations;
      if (!dests) continue;

      const sp = extractSplitPayment(order);
      const lp = extractLastPayment(order);
      const staffTot = resolveEffectiveStaffOrderTotalCRC(order).effectiveTotalCRC;
      const matchedSched =
        scheduleByOrderMap.get(order.id) || scheduleByOrderMap.get(order.orderNumber);

      const hasPartsProof = Boolean(order.paymentProofUrl && order.paymentProofUrl.trim());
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

      const is30Confirmed = Boolean(sp && isRemaining30Confirmed(order));
      const isLpFinalConfirmed = Boolean(lp && isLastPaymentFinalConfirmed(order));

      const hasServiceProof = Boolean(
        (order.servicePaymentProofUrl && order.servicePaymentProofUrl.trim()) ||
          (matchedSched?.paymentProofUrl && matchedSched.paymentProofUrl.trim())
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
        docs?.servicePaymentRejected !== true;

      const isInstallConfirmed =
        (docs?.installationPaymentConfirmed === true ||
          ["READY_TO_SET_RETURN_DATE", "READY_FOR_PICKUP", "READY_TO_PICK_UP", "COMPLETED"].includes(
            statusUpper
          )) &&
        docs?.installationPaymentRejected !== true &&
        Boolean(
          (order.installationPaymentProofUrl && order.installationPaymentProofUrl.trim()) ||
            docs?.installationPaymentConfirmed === true
        );

      const creditOrderStage = (
        stage: PaymentStageKey,
        isConfirmed: boolean,
        fallbackAmountCRC: number,
        paidDate: Date,
        titleEs: string,
        titleEn: string
      ) => {
        const rec = dests[stage];
        if (!rec || !isConfirmed) return;
        const amtCRC =
          typeof rec.amountCRC === "number" && rec.amountCRC > 0
            ? Math.round(rec.amountCRC)
            : Math.max(0, Math.round(fallbackAmountCRC));
        if (amtCRC <= 0) return;

        const accId = normalizeCashAccountId(rec.accountId);
        if (!accId) {
          if (rec.accountId === "CASH") {
            cashInflowsUnbankedCRC += amtCRC;
            cashInflowsUnbankedCount += 1;
          }
          return;
        }
        const b = buckets.get(accId);
        if (!b) return;
        const paidDateKey = getCostaRicaDateString(paidDate || order.updatedAt);
        const effectiveDayRate = retainedRateMap.get(paidDateKey) || sellRate;
        const amtUSD = Number((amtCRC / effectiveDayRate).toFixed(2));
        b.orderInflowsCRC += amtCRC;
        b.orderInflowsUSD += amtUSD;
        b.orderPaymentsCount += 1;
        b.movements.push({
          id: `ord_${order.id}_${stage}`,
          kind: "ORDER_INFLOW",
          direction: "IN",
          accountId: accId,
          titleEs: `${titleEs} — #${order.orderNumber}`,
          titleEn: `${titleEn} — #${order.orderNumber}`,
          subtitle: order.customerName || null,
          orderNumber: order.orderNumber,
          amountCRC: amtCRC,
          amountUSD: amtUSD,
          currency: b.nativeCurrency,
          amountOriginal: b.nativeCurrency === "USD" ? amtUSD : amtCRC,
          occurredAt: (paidDate || order.updatedAt).toISOString(),
          registeredBy: rec.recordedBy || null,
        });
      };

      const primaryFallback = lp
        ? Math.min(staffTot, lp.initialAmountCRC || 0)
        : sp
        ? Math.min(staffTot, sp.initial70AmountCRC || Math.round(staffTot * 0.7))
        : staffTot;

      creditOrderStage(
        "PRIMARY",
        isPartsConfirmed,
        primaryFallback,
        resolvePrimaryPaymentDate(order) || order.createdAt,
        sp ? "Pago Inicial 70%" : lp ? "Pago Inicial (Last Payment)" : "Pago de Orden (100%)",
        sp ? "Initial 70% Payment" : lp ? "Initial Payment (Last Payment)" : "Order Payment (100%)"
      );

      if (sp) {
        const rem30Fallback = Math.max(0, staffTot - primaryFallback);
        creditOrderStage(
          "REMAINING_30",
          is30Confirmed,
          rem30Fallback,
          resolveRemaining30PaymentDate(order) || order.updatedAt,
          "Pago 30% Restante",
          "Remaining 30% Payment"
        );
      }

      if (lp) {
        const lpFinalFallback = Math.max(0, staffTot - primaryFallback);
        creditOrderStage(
          "LAST_FINAL",
          isLpFinalConfirmed,
          lpFinalFallback,
          resolveLastPaymentFinalDate(order) || order.updatedAt,
          "Pago Final Consolidado",
          "Consolidated Final Payment"
        );
      }

      const srvFallback = Math.max(
        (Number(order.shippingCostCRC) || 0) + (Number(order.pickupCostCRC) || 0),
        Number(matchedSched?.costCRC) || 0
      );
      creditOrderStage(
        "SERVICE",
        isServiceConfirmed && !lp,
        srvFallback,
        resolveServicePaymentDate(order, matchedSched) || order.updatedAt,
        "Pago de Servicio / Transporte",
        "Service / Transport Payment"
      );

      const instFallback = Math.max(
        Number(order.installationCostCRC) || 0,
        Number(order.laborSubtotalCRC) || 0
      );
      creditOrderStage(
        "INSTALLATION",
        isInstallConfirmed && !lp,
        instFallback,
        resolveInstallPaymentDate(order) || order.updatedAt,
        "Pago de Instalación / Mano de Obra",
        "Installation / Labor Payment"
      );
    }

    // 2. Real Order Costs (Parts & Shipping) assigned to accounts vs unassigned queue
    const unassignedRealCosts: any[] = [];
    const assignedRealCosts: any[] = [];

    for (const rc of realCosts) {
      const accId = normalizeCashAccountId(rc.sourceAccountId);
      const serialized = {
        id: rc.id,
        orderId: rc.orderId,
        orderNumber: rc.orderNumber,
        entryType: rc.entryType,
        itemTitle: rc.itemTitle,
        itemSku: rc.itemSku,
        currency: rc.currency,
        amountOriginal: rc.amountOriginal,
        amountCRC: Math.round(rc.amountCRC),
        amountUSD: Number(rc.amountUSD.toFixed(2)),
        supplierName: rc.supplierName,
        invoiceOrTrackingRef: rc.invoiceOrTrackingRef,
        sourceAccountId: accId,
        notes: rc.notes,
        paidAt: rc.paidAt.toISOString(),
        registeredBy: rc.registeredBy,
      };

      if (!accId) {
        unassignedRealCosts.push(serialized);
        continue;
      }

      assignedRealCosts.push(serialized);
      const b = buckets.get(accId);
      if (!b) continue;
      b.realCostsDrawnCRC += Math.round(rc.amountCRC);
      b.realCostsDrawnUSD += Number(rc.amountUSD.toFixed(2));
      b.realCostsCount += 1;
      b.movements.push({
        id: `rc_${rc.id}`,
        kind: "REAL_COST",
        direction: "OUT",
        accountId: accId,
        titleEs:
          rc.entryType === "SHIPPING_COST"
            ? `Costo Envío Real — #${rc.orderNumber}`
            : `Costo Repuesto Real — #${rc.orderNumber}`,
        titleEn:
          rc.entryType === "SHIPPING_COST"
            ? `Real Shipping Cost — #${rc.orderNumber}`
            : `Real Parts Cost — #${rc.orderNumber}`,
        subtitle: rc.itemTitle || rc.supplierName || rc.notes || null,
        orderNumber: rc.orderNumber,
        category: rc.entryType,
        amountCRC: Math.round(rc.amountCRC),
        amountUSD: Number(rc.amountUSD.toFixed(2)),
        currency: rc.currency === "USD" ? "USD" : "CRC",
        amountOriginal: rc.amountOriginal,
        occurredAt: rc.paidAt.toISOString(),
        registeredBy: rc.registeredBy,
      });
    }

    // 3. Cash Ledger Entries (OPENING_BALANCE, DEPOSIT, EXPENSE, PROFIT_PAYOUT, TRANSFER)
    const payouts: any[] = [];
    const expenses: any[] = [];
    const transfers: any[] = [];
    const openingBalances: any[] = [];
    const payoutsByRecipientMap = new Map<
      string,
      { recipientName: string; totalCRC: number; totalUSD: number; count: number; lastPayoutAt: string }
    >();

    for (const le of ledgerEntries) {
      const accId = normalizeCashAccountId(le.accountId);
      if (!accId) continue;
      const b = buckets.get(accId);
      if (!b) continue;

      const amtCRC = Math.round(le.amountCRC);
      const amtUSD = Number(le.amountUSD.toFixed(2));
      const cur: "CRC" | "USD" = le.currency === "USD" ? "USD" : "CRC";
      const serialized = {
        id: le.id,
        entryType: le.entryType,
        accountId: accId,
        toAccountId: normalizeCashAccountId(le.toAccountId),
        currency: cur,
        exchangeRateUsed: le.exchangeRateUsed,
        amountOriginal: le.amountOriginal,
        amountCRC: amtCRC,
        amountUSD: amtUSD,
        recipientName: le.recipientName,
        category: le.category,
        description: le.description,
        orderId: le.orderId,
        orderNumber: le.orderNumber,
        occurredAt: le.occurredAt.toISOString(),
        registeredBy: le.registeredBy,
      };

      if (le.entryType === "OPENING_BALANCE") {
        b.openingBalanceCRC += amtCRC;
        b.openingBalanceUSD += amtUSD;
        openingBalances.push(serialized);
        b.movements.push({
          id: `le_${le.id}`,
          kind: "OPENING_BALANCE",
          direction: "IN",
          accountId: accId,
          titleEs: "Saldo Inicial Registrado",
          titleEn: "Opening Balance Recorded",
          subtitle: le.description || null,
          amountCRC: amtCRC,
          amountUSD: amtUSD,
          currency: cur,
          amountOriginal: le.amountOriginal,
          occurredAt: le.occurredAt.toISOString(),
          registeredBy: le.registeredBy,
          deletableLedgerId: le.id,
        });
      } else if (le.entryType === "DEPOSIT") {
        b.depositsCRC += amtCRC;
        b.depositsUSD += amtUSD;
        b.movements.push({
          id: `le_${le.id}`,
          kind: "DEPOSIT",
          direction: "IN",
          accountId: accId,
          titleEs: le.description || "Depósito Manual",
          titleEn: le.description || "Manual Deposit",
          subtitle: le.orderNumber ? `#${le.orderNumber}` : null,
          orderNumber: le.orderNumber,
          amountCRC: amtCRC,
          amountUSD: amtUSD,
          currency: cur,
          amountOriginal: le.amountOriginal,
          occurredAt: le.occurredAt.toISOString(),
          registeredBy: le.registeredBy,
          deletableLedgerId: le.id,
        });
      } else if (le.entryType === "EXPENSE") {
        b.expensesDrawnCRC += amtCRC;
        b.expensesDrawnUSD += amtUSD;
        b.expensesCount += 1;
        expenses.push(serialized);
        b.movements.push({
          id: `le_${le.id}`,
          kind: "EXPENSE",
          direction: "OUT",
          accountId: accId,
          titleEs: le.description || "Gasto / Costo Registrado",
          titleEn: le.description || "Recorded Cost / Expense",
          subtitle: le.orderNumber ? `Orden #${le.orderNumber}` : le.category || null,
          orderNumber: le.orderNumber,
          category: le.category,
          amountCRC: amtCRC,
          amountUSD: amtUSD,
          currency: cur,
          amountOriginal: le.amountOriginal,
          occurredAt: le.occurredAt.toISOString(),
          registeredBy: le.registeredBy,
          deletableLedgerId: le.id,
        });
      } else if (le.entryType === "PROFIT_PAYOUT") {
        b.profitPayoutsCRC += amtCRC;
        b.profitPayoutsUSD += amtUSD;
        b.profitPayoutsCount += 1;
        payouts.push(serialized);

        const recName = (le.recipientName || "Socio / Staff").trim();
        const key = recName.toLowerCase();
        const existingRec = payoutsByRecipientMap.get(key);
        if (existingRec) {
          existingRec.totalCRC += amtCRC;
          existingRec.totalUSD = Number((existingRec.totalUSD + amtUSD).toFixed(2));
          existingRec.count += 1;
          if (le.occurredAt.toISOString() > existingRec.lastPayoutAt) {
            existingRec.lastPayoutAt = le.occurredAt.toISOString();
          }
        } else {
          payoutsByRecipientMap.set(key, {
            recipientName: recName,
            totalCRC: amtCRC,
            totalUSD: amtUSD,
            count: 1,
            lastPayoutAt: le.occurredAt.toISOString(),
          });
        }

        b.movements.push({
          id: `le_${le.id}`,
          kind: "PROFIT_PAYOUT",
          direction: "OUT",
          accountId: accId,
          titleEs: `Retiro de Ganancia — ${recName}`,
          titleEn: `Profit Payout — ${recName}`,
          subtitle: le.description || null,
          recipientName: recName,
          amountCRC: amtCRC,
          amountUSD: amtUSD,
          currency: cur,
          amountOriginal: le.amountOriginal,
          occurredAt: le.occurredAt.toISOString(),
          registeredBy: le.registeredBy,
          deletableLedgerId: le.id,
        });
      } else if (le.entryType === "TRANSFER") {
        const destAccId = normalizeCashAccountId(le.toAccountId);
        transfers.push(serialized);
        b.transfersOutCRC += amtCRC;
        b.transfersOutUSD += amtUSD;
        const destMeta = CASH_ACCOUNTS_META.find((m) => m.id === destAccId);
        const srcMeta = CASH_ACCOUNTS_META.find((m) => m.id === accId);
        b.movements.push({
          id: `le_out_${le.id}`,
          kind: "TRANSFER_OUT",
          direction: "OUT",
          accountId: accId,
          counterpartAccountId: destAccId,
          titleEs: `Transferencia hacia ${destMeta?.shortEs || destAccId || "Cuenta"}`,
          titleEn: `Transfer to ${destMeta?.shortEn || destAccId || "Account"}`,
          subtitle: le.description || null,
          amountCRC: amtCRC,
          amountUSD: amtUSD,
          currency: cur,
          amountOriginal: le.amountOriginal,
          occurredAt: le.occurredAt.toISOString(),
          registeredBy: le.registeredBy,
          deletableLedgerId: le.id,
        });
        if (destAccId && buckets.has(destAccId)) {
          const destBucket = buckets.get(destAccId)!;
          destBucket.transfersInCRC += amtCRC;
          destBucket.transfersInUSD += amtUSD;
          destBucket.movements.push({
            id: `le_in_${le.id}`,
            kind: "TRANSFER_IN",
            direction: "IN",
            accountId: destAccId,
            counterpartAccountId: accId,
            titleEs: `Transferencia desde ${srcMeta?.shortEs || accId}`,
            titleEn: `Transfer from ${srcMeta?.shortEn || accId}`,
            subtitle: le.description || null,
            amountCRC: amtCRC,
            amountUSD: amtUSD,
            currency: cur,
            amountOriginal: le.amountOriginal,
            occurredAt: le.occurredAt.toISOString(),
            registeredBy: le.registeredBy,
            deletableLedgerId: le.id,
          });
        }
      }
    }

    // 4. Finalize balances & sort movements descending per account
    const accountsList = Array.from(buckets.values()).map((b) => {
      const totalInCRC = b.openingBalanceCRC + b.orderInflowsCRC + b.depositsCRC + b.transfersInCRC;
      const totalOutCRC = b.realCostsDrawnCRC + b.expensesDrawnCRC + b.profitPayoutsCRC + b.transfersOutCRC;
      const totalInUSD = b.openingBalanceUSD + b.orderInflowsUSD + b.depositsUSD + b.transfersInUSD;
      const totalOutUSD = b.realCostsDrawnUSD + b.expensesDrawnUSD + b.profitPayoutsUSD + b.transfersOutUSD;

      b.availableBalanceCRC = Math.round(totalInCRC - totalOutCRC);
      b.availableBalanceUSD = Number((totalInUSD - totalOutUSD).toFixed(2));
      b.movements.sort((a, c) => c.occurredAt.localeCompare(a.occurredAt));

      return {
        ...b,
        orderInflowsUSD: Number(b.orderInflowsUSD.toFixed(2)),
        openingBalanceUSD: Number(b.openingBalanceUSD.toFixed(2)),
        depositsUSD: Number(b.depositsUSD.toFixed(2)),
        transfersInUSD: Number(b.transfersInUSD.toFixed(2)),
        transfersOutUSD: Number(b.transfersOutUSD.toFixed(2)),
        realCostsDrawnUSD: Number(b.realCostsDrawnUSD.toFixed(2)),
        expensesDrawnUSD: Number(b.expensesDrawnUSD.toFixed(2)),
        profitPayoutsUSD: Number(b.profitPayoutsUSD.toFixed(2)),
      };
    });

    const totals = {
      availableCashCRC: accountsList.reduce((s, a) => s + a.availableBalanceCRC, 0),
      availableCashUSD: Number(
        accountsList.reduce((s, a) => s + a.availableBalanceUSD, 0).toFixed(2)
      ),
      totalOrderInflowsCRC: accountsList.reduce((s, a) => s + a.orderInflowsCRC, 0),
      totalOrderInflowsUSD: Number(
        accountsList.reduce((s, a) => s + a.orderInflowsUSD, 0).toFixed(2)
      ),
      totalCostsAndExpensesCRC: accountsList.reduce(
        (s, a) => s + a.realCostsDrawnCRC + a.expensesDrawnCRC,
        0
      ),
      totalCostsAndExpensesUSD: Number(
        accountsList.reduce((s, a) => s + a.realCostsDrawnUSD + a.expensesDrawnUSD, 0).toFixed(2)
      ),
      totalProfitPayoutsCRC: accountsList.reduce((s, a) => s + a.profitPayoutsCRC, 0),
      totalProfitPayoutsUSD: Number(
        accountsList.reduce((s, a) => s + a.profitPayoutsUSD, 0).toFixed(2)
      ),
      unassignedRealCostsCount: unassignedRealCosts.length,
      unassignedRealCostsCRC: unassignedRealCosts.reduce((s, r) => s + r.amountCRC, 0),
      cashInflowsUnbankedCRC,
      cashInflowsUnbankedCount,
    };

    const payoutsByRecipient = Array.from(payoutsByRecipientMap.values()).sort(
      (a, b) => b.totalCRC - a.totalCRC
    );

    return NextResponse.json({
      success: true,
      sellRate,
      accounts: accountsList,
      totals,
      payouts,
      payoutsByRecipient,
      expenses,
      transfers,
      openingBalances,
      unassignedRealCosts,
      assignedRealCosts,
    });
  } catch (error) {
    console.error("[SYS_CASH_ORG_GET_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Error al cargar Organización de Caja" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const entryType = String(body.entryType || "").trim().toUpperCase();

    if (
      !["OPENING_BALANCE", "PROFIT_PAYOUT", "EXPENSE", "TRANSFER", "DEPOSIT"].includes(entryType)
    ) {
      return NextResponse.json(
        { success: false, error: "Tipo de movimiento de caja inválido." },
        { status: 400 }
      );
    }

    const auth = await requireStealthPermission({
      screen: "cash_organization",
      action:
        entryType === "PROFIT_PAYOUT"
          ? "canRegisterProfitPayout"
          : "canManageCashOrganization",
    });
    if (!auth.authorized) return auth.response;

    const accountId = normalizeCashAccountId(body.accountId);
    if (!accountId) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Cuenta inválida. Selecciona Cuenta Bancaria Colones, Meraki Bank USA o PayPal.",
        },
        { status: 400 }
      );
    }

    let toAccountId: CashAccountId | null = null;
    if (entryType === "TRANSFER") {
      toAccountId = normalizeCashAccountId(body.toAccountId);
      if (!toAccountId || toAccountId === accountId) {
        return NextResponse.json(
          {
            success: false,
            error: "Para una transferencia debes seleccionar una cuenta destino diferente.",
          },
          { status: 400 }
        );
      }
    }

    const recipientName =
      typeof body.recipientName === "string" ? body.recipientName.trim().slice(0, 140) : null;
    if (entryType === "PROFIT_PAYOUT" && !recipientName) {
      return NextResponse.json(
        {
          success: false,
          error: "Ingresa el nombre de la persona beneficiaria del retiro de ganancia.",
        },
        { status: 400 }
      );
    }

    const amountOriginal = Number(body.amount);
    if (!Number.isFinite(amountOriginal) || amountOriginal <= 0) {
      return NextResponse.json(
        { success: false, error: "Ingresa un monto mayor a 0." },
        { status: 400 }
      );
    }

    const currency: "CRC" | "USD" =
      String(body.currency || "CRC").toUpperCase() === "USD" ? "USD" : "CRC";
    const occurredAt = body.occurredAt ? new Date(body.occurredAt) : new Date();
    const safeDate = Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt;

    const customRate = Number(body.exchangeRate);
    let rateUsed: number;
    if (Number.isFinite(customRate) && customRate > 300) {
      rateUsed = Number(customRate.toFixed(2));
    } else {
      const dateRateInfo = await getExchangeRateForDate(body.occurredAt || safeDate).catch(
        async () => ({ sellRate: await resolveLiveSellRate() })
      );
      rateUsed =
        dateRateInfo.sellRate > 300 ? dateRateInfo.sellRate : await resolveLiveSellRate();
    }

    const amountCRC =
      currency === "USD"
        ? Math.round(amountOriginal * rateUsed)
        : Math.round(amountOriginal);
    const amountUSD =
      currency === "USD"
        ? Number(amountOriginal.toFixed(2))
        : Number((amountOriginal / rateUsed).toFixed(2));

    const created = await prisma.cashLedgerEntry.create({
      data: {
        entryType,
        accountId,
        toAccountId,
        currency,
        exchangeRateUsed: rateUsed,
        amountOriginal,
        amountCRC,
        amountUSD,
        recipientName,
        category:
          typeof body.category === "string" && body.category.trim()
            ? body.category.trim().toUpperCase().slice(0, 50)
            : entryType === "PROFIT_PAYOUT"
            ? "PARTNER_PAYOUT"
            : null,
        description:
          typeof body.description === "string" && body.description.trim()
            ? body.description.trim().slice(0, 400)
            : null,
        orderId:
          typeof body.orderId === "string" && body.orderId.trim() ? body.orderId.trim() : null,
        orderNumber:
          typeof body.orderNumber === "string" && body.orderNumber.trim()
            ? body.orderNumber.trim().slice(0, 40)
            : null,
        occurredAt: safeDate,
        registeredBy: auth.session.email || auth.session.role,
      },
    });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "CASH_LEDGER_CREATE",
      entityType: "CASH_LEDGER",
      entityId: created.id,
      newData: {
        entryType,
        accountId,
        toAccountId,
        currency,
        amountOriginal,
        amountCRC,
        amountUSD,
        recipientName,
      },
      details: `Cash ledger ${entryType} (${currency} ${amountOriginal}) on ${accountId}${
        recipientName ? ` -> ${recipientName}` : ""
      }${toAccountId ? ` -> ${toAccountId}` : ""}`,
    });

    return NextResponse.json({ success: true, entry: created });
  } catch (error) {
    console.error("[SYS_CASH_ORG_POST_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Error al registrar movimiento en Organización de Caja" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireStealthPermission({
    screen: "cash_organization",
    action: "canManageCashOrganization",
  });
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const rawIds: unknown[] = Array.isArray(body.realCostIds)
      ? body.realCostIds
      : body.realCostId
      ? [body.realCostId]
      : [];
    const ids = rawIds.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    if (ids.length === 0) {
      return NextResponse.json(
        { success: false, error: "Selecciona al menos un registro de costo real." },
        { status: 400 }
      );
    }

    const sourceAccountId =
      body.sourceAccountId === null || body.sourceAccountId === ""
        ? null
        : normalizeCashAccountId(body.sourceAccountId);

    if (body.sourceAccountId && !sourceAccountId) {
      return NextResponse.json(
        { success: false, error: "Cuenta de origen inválida." },
        { status: 400 }
      );
    }

    await prisma.orderRealCostEntry.updateMany({
      where: { id: { in: ids } },
      data: { sourceAccountId },
    });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "CASH_COST_ASSIGN_ACCOUNT",
      entityType: "ORDER_REAL_COST",
      entityId: ids.join(",").slice(0, 120),
      newData: { sourceAccountId, count: ids.length },
      details: `Assigned ${ids.length} real cost entry(s) to account ${sourceAccountId || "UNASSIGNED"}`,
    });

    return NextResponse.json({
      success: true,
      updatedCount: ids.length,
      sourceAccountId,
    });
  } catch (error) {
    console.error("[SYS_CASH_ORG_PATCH_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Error al asignar cuenta a los costos reales" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "ID requerido" }, { status: 400 });
    }

    const existing = await prisma.cashLedgerEntry.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Registro de caja no encontrado" },
        { status: 404 }
      );
    }

    const auth = await requireStealthPermission({
      screen: "cash_organization",
      action:
        existing.entryType === "PROFIT_PAYOUT"
          ? "canRegisterProfitPayout"
          : "canManageCashOrganization",
    });
    if (!auth.authorized) return auth.response;

    await prisma.cashLedgerEntry.delete({ where: { id } });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "CASH_LEDGER_DELETE",
      entityType: "CASH_LEDGER",
      entityId: id,
      oldData: {
        entryType: existing.entryType,
        accountId: existing.accountId,
        amountCRC: existing.amountCRC,
        recipientName: existing.recipientName,
      },
      details: `Deleted cash ledger entry ${existing.entryType} (${existing.accountId})`,
    });

    return NextResponse.json({ success: true, deletedId: id });
  } catch (error) {
    console.error("[SYS_CASH_ORG_DELETE_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar movimiento de caja" },
      { status: 500 }
    );
  }
}
