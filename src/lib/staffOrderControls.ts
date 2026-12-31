import {
  parseOrderDocs,
  extractSplitPayment,
  extractLastPayment,
  SplitPaymentData,
  LastPaymentData,
} from "@/lib/splitPayment";

/**
 * STRICTLY STAFF-ONLY (*un) FINANCIAL CONTROLS
 * Never exposed to client-facing storefront routes, receipts, or customer APIs.
 *
 * Covers:
 * 1. Per-tranche Factura Electrónica / Hacienda toggles (e.g., 70% Hacienda ON, 30% Hacienda OFF -> 30% IVA converts to profit)
 * 2. Staff-only Final Payout Amount override (e.g., client pays ₡325,000 cash instead of ₡325,470)
 * 3. Mandatory Payment Destination account tracking per payment state (for future Accounts Balance ledger)
 */

export type PaymentDestinationId =
  | "COLONES_BANK"
  | "MERAKI_USA_BANK"
  | "PAYPAL"
  | "CASH";

export type PaymentStageKey =
  | "PRIMARY"       // 100% Full Order OR 70% Deposit OR Last Payment Initial Deposit
  | "REMAINING_30"  // Remaining 30% on Split 70/30
  | "LAST_FINAL"    // Consolidated Final Balance on Last Payment
  | "SERVICE"       // Transport / Delivery / Pick-up / Home Install fee
  | "INSTALLATION"; // Workshop installation labor fee

export interface PaymentDestinationOption {
  id: PaymentDestinationId;
  labelEs: string;
  labelEn: string;
  shortEs: string;
  shortEn: string;
  currency: "CRC" | "USD";
}

export const PAYMENT_DESTINATION_OPTIONS: PaymentDestinationOption[] = [
  {
    id: "COLONES_BANK",
    labelEs: "Cuenta Bancaria Colones (₡)",
    labelEn: "Colones Bank Account (₡)",
    shortEs: "Banco Colones (₡)",
    shortEn: "Colones Bank (₡)",
    currency: "CRC",
  },
  {
    id: "MERAKI_USA_BANK",
    labelEs: "Meraki Bank Account USA ($)",
    labelEn: "Meraki Bank Account USA ($)",
    shortEs: "Meraki USA ($)",
    shortEn: "Meraki USA ($)",
    currency: "USD",
  },
  {
    id: "PAYPAL",
    labelEs: "PayPal ($)",
    labelEn: "PayPal ($)",
    shortEs: "PayPal ($)",
    shortEn: "PayPal ($)",
    currency: "USD",
  },
  {
    id: "CASH",
    labelEs: "Efectivo (Cash)",
    labelEn: "Cash (Efectivo)",
    shortEs: "Efectivo",
    shortEn: "Cash",
    currency: "CRC",
  },
];

export const VALID_PAYMENT_DESTINATION_IDS = new Set<string>(
  PAYMENT_DESTINATION_OPTIONS.map((o) => o.id)
);

export function isValidPaymentDestinationId(val: unknown): val is PaymentDestinationId {
  return typeof val === "string" && VALID_PAYMENT_DESTINATION_IDS.has(val.trim().toUpperCase());
}

export function normalizePaymentDestinationId(val: unknown): PaymentDestinationId | null {
  if (typeof val !== "string") return null;
  const upper = val.trim().toUpperCase();
  return VALID_PAYMENT_DESTINATION_IDS.has(upper) ? (upper as PaymentDestinationId) : null;
}

export function getPaymentDestinationMeta(
  id: string | null | undefined
): PaymentDestinationOption | null {
  if (!id) return null;
  const upper = String(id).trim().toUpperCase();
  return PAYMENT_DESTINATION_OPTIONS.find((o) => o.id === upper) || null;
}

export interface PaymentDestinationRecord {
  accountId: PaymentDestinationId;
  amountCRC?: number;
  currency?: "CRC" | "USD";
  recordedAt: string;
  recordedBy?: string | null;
}

export interface TrancheHaciendaFlags {
  initial70?: boolean;
  remaining30?: boolean;
  lpInitial?: boolean;
  lpFinal?: boolean;
}

export interface StaffFinanceUnConfig {
  trancheHacienda?: TrancheHaciendaFlags;
  finalPayoutOverrideCRC?: number | null;
  finalPayoutNote?: string | null;
  finalPayoutUpdatedAt?: string | null;
  finalPayoutUpdatedBy?: string | null;
  paymentDestinations?: Partial<Record<PaymentStageKey, PaymentDestinationRecord>>;
}

export function extractStaffFinanceUn(orderOrDocs: any): StaffFinanceUnConfig {
  const docs = parseOrderDocs(orderOrDocs);
  const raw = docs?.staffFinanceUn;
  if (!raw || typeof raw !== "object") return {};

  const trancheHacienda: TrancheHaciendaFlags = {};
  if (raw.trancheHacienda && typeof raw.trancheHacienda === "object") {
    if (typeof raw.trancheHacienda.initial70 === "boolean") {
      trancheHacienda.initial70 = raw.trancheHacienda.initial70;
    }
    if (typeof raw.trancheHacienda.remaining30 === "boolean") {
      trancheHacienda.remaining30 = raw.trancheHacienda.remaining30;
    }
    if (typeof raw.trancheHacienda.lpInitial === "boolean") {
      trancheHacienda.lpInitial = raw.trancheHacienda.lpInitial;
    }
    if (typeof raw.trancheHacienda.lpFinal === "boolean") {
      trancheHacienda.lpFinal = raw.trancheHacienda.lpFinal;
    }
  }

  const paymentDestinations: Partial<Record<PaymentStageKey, PaymentDestinationRecord>> = {};
  if (raw.paymentDestinations && typeof raw.paymentDestinations === "object") {
    const stages: PaymentStageKey[] = [
      "PRIMARY",
      "REMAINING_30",
      "LAST_FINAL",
      "SERVICE",
      "INSTALLATION",
    ];
    for (const st of stages) {
      const entry = raw.paymentDestinations[st];
      if (!entry) continue;
      if (typeof entry === "string") {
        const norm = normalizePaymentDestinationId(entry);
        if (norm) {
          paymentDestinations[st] = {
            accountId: norm,
            recordedAt: new Date().toISOString(),
          };
        }
      } else if (typeof entry === "object") {
        const norm = normalizePaymentDestinationId(entry.accountId);
        if (norm) {
          paymentDestinations[st] = {
            accountId: norm,
            amountCRC:
              typeof entry.amountCRC === "number" && Number.isFinite(entry.amountCRC)
                ? Math.max(0, Math.round(entry.amountCRC))
                : undefined,
            currency: entry.currency === "USD" ? "USD" : entry.currency === "CRC" ? "CRC" : undefined,
            recordedAt: typeof entry.recordedAt === "string" ? entry.recordedAt : new Date().toISOString(),
            recordedBy: typeof entry.recordedBy === "string" ? entry.recordedBy : null,
          };
        }
      }
    }
  }

  const finalPayoutOverrideCRC =
    typeof raw.finalPayoutOverrideCRC === "number" &&
    Number.isFinite(raw.finalPayoutOverrideCRC) &&
    raw.finalPayoutOverrideCRC >= 0
      ? Math.round(raw.finalPayoutOverrideCRC)
      : null;

  return {
    trancheHacienda: Object.keys(trancheHacienda).length > 0 ? trancheHacienda : undefined,
    finalPayoutOverrideCRC,
    finalPayoutNote:
      typeof raw.finalPayoutNote === "string" && raw.finalPayoutNote.trim()
        ? raw.finalPayoutNote.trim()
        : null,
    finalPayoutUpdatedAt:
      typeof raw.finalPayoutUpdatedAt === "string" ? raw.finalPayoutUpdatedAt : null,
    finalPayoutUpdatedBy:
      typeof raw.finalPayoutUpdatedBy === "string" ? raw.finalPayoutUpdatedBy : null,
    paymentDestinations:
      Object.keys(paymentDestinations).length > 0 ? paymentDestinations : undefined,
  };
}

/**
 * Resolves the staff-effective order total in CRC.
 * If staff set a custom final payout amount (e.g. ₡325,000 cash instead of ₡325,470),
 * returns that override for all Backdoor financial views while keeping client order.totalCRC untouched.
 */
export function resolveEffectiveStaffOrderTotalCRC(
  order: any,
  fallbackOriginalTotalCRC?: number
): {
  effectiveTotalCRC: number;
  originalTotalCRC: number;
  hasOverride: boolean;
  adjustmentDeltaCRC: number;
  note: string | null;
} {
  const originalTotalCRC = Math.max(
    0,
    Math.round(
      fallbackOriginalTotalCRC !== undefined
        ? Number(fallbackOriginalTotalCRC) || 0
        : Number(order?.totalCRC) || 0
    )
  );
  const sf = extractStaffFinanceUn(order);
  if (typeof sf.finalPayoutOverrideCRC === "number" && sf.finalPayoutOverrideCRC >= 0) {
    const effectiveTotalCRC = Math.round(sf.finalPayoutOverrideCRC);
    return {
      effectiveTotalCRC,
      originalTotalCRC,
      hasOverride: true,
      adjustmentDeltaCRC: effectiveTotalCRC - originalTotalCRC,
      note: sf.finalPayoutNote || null,
    };
  }
  return {
    effectiveTotalCRC: originalTotalCRC,
    originalTotalCRC,
    hasOverride: false,
    adjustmentDeltaCRC: 0,
    note: null,
  };
}

export interface ResolvedTrancheHacienda {
  planType: "FULL_100" | "SPLIT_70_30" | "LAST_PAYMENT";
  /** "FULL" = 100% declared, "PARTIAL" = mixed tranches, "NONE" = 0% declared */
  mode: "FULL" | "PARTIAL" | "NONE";
  /** Primary tranche (100% full order, 70% initial, or Last Payment initial) */
  primaryHacienda: boolean;
  /** Secondary tranche (30% remaining, or Last Payment final) */
  secondaryHacienda: boolean;
  /** Explicit per-tranche flags */
  initial70: boolean;
  remaining30: boolean;
  lpInitial: boolean;
  lpFinal: boolean;
  /** Share of order gross total declared to Hacienda (0..1) */
  haciendaShareRatio: number;
  haciendaGrossCRC: number;
  nonHaciendaGrossCRC: number;
}

/**
 * Resolves Hacienda / Factura Electrónica registration per payment tranche.
 * - FULL_100: uses single order-level `haciendaRegistered` (defaulting to `requiresElectronicInvoice`).
 * - SPLIT_70_30: 70% and 30% can each be toggled independently.
 * - LAST_PAYMENT: Initial and Final payments can each be toggled independently.
 */
export function resolveTrancheHaciendaConfig(
  order: any,
  opts?: {
    splitData?: SplitPaymentData | null;
    lastPaymentData?: LastPaymentData | null;
    grossTotalCRC?: number;
    haciendaOverride?: boolean;
    trancheOverrides?: TrancheHaciendaFlags;
  }
): ResolvedTrancheHacienda {
  const docs = parseOrderDocs(order);
  const sf = extractStaffFinanceUn(order);
  const baseHacienda =
    opts?.haciendaOverride !== undefined
      ? opts.haciendaOverride
      : typeof docs?.haciendaRegistered === "boolean"
      ? docs.haciendaRegistered
      : Boolean(order?.requiresElectronicInvoice);

  const splitData =
    opts?.splitData !== undefined ? opts.splitData : extractSplitPayment(order);
  const lastPaymentData =
    opts?.lastPaymentData !== undefined ? opts.lastPaymentData : extractLastPayment(order);

  const grossTotal = Math.max(
    0,
    Math.round(
      opts?.grossTotalCRC !== undefined
        ? opts.grossTotalCRC
        : resolveEffectiveStaffOrderTotalCRC(order).effectiveTotalCRC
    )
  );

  const mergedTranches: TrancheHaciendaFlags = {
    ...(sf.trancheHacienda || {}),
    ...(opts?.trancheOverrides || {}),
  };

  if (splitData) {
    const initial70 =
      typeof mergedTranches.initial70 === "boolean"
        ? mergedTranches.initial70
        : baseHacienda;
    const remaining30 =
      typeof mergedTranches.remaining30 === "boolean"
        ? mergedTranches.remaining30
        : baseHacienda;

    const initial70Gross = Math.min(
      grossTotal,
      Math.max(0, Math.round(splitData.initial70AmountCRC || Math.round(grossTotal * 0.7)))
    );
    const remaining30Gross = Math.max(0, grossTotal - initial70Gross);

    const haciendaGrossCRC =
      (initial70 ? initial70Gross : 0) + (remaining30 ? remaining30Gross : 0);
    const nonHaciendaGrossCRC = Math.max(0, grossTotal - haciendaGrossCRC);
    const haciendaShareRatio =
      grossTotal > 0 ? haciendaGrossCRC / grossTotal : initial70 && remaining30 ? 1 : 0;

    const mode: "FULL" | "PARTIAL" | "NONE" =
      initial70 && remaining30
        ? "FULL"
        : !initial70 && !remaining30
        ? "NONE"
        : "PARTIAL";

    return {
      planType: "SPLIT_70_30",
      mode,
      primaryHacienda: initial70,
      secondaryHacienda: remaining30,
      initial70,
      remaining30,
      lpInitial: baseHacienda,
      lpFinal: baseHacienda,
      haciendaShareRatio,
      haciendaGrossCRC,
      nonHaciendaGrossCRC,
    };
  }

  if (lastPaymentData) {
    const lpInitial =
      typeof mergedTranches.lpInitial === "boolean"
        ? mergedTranches.lpInitial
        : baseHacienda;
    const lpFinal =
      typeof mergedTranches.lpFinal === "boolean"
        ? mergedTranches.lpFinal
        : baseHacienda;

    const initGross = Math.min(
      grossTotal,
      Math.max(0, Math.round(lastPaymentData.initialAmountCRC || 0))
    );
    const finalGross = Math.max(0, grossTotal - initGross);

    const haciendaGrossCRC =
      (lpInitial ? initGross : 0) + (lpFinal ? finalGross : 0);
    const nonHaciendaGrossCRC = Math.max(0, grossTotal - haciendaGrossCRC);
    const haciendaShareRatio =
      grossTotal > 0 ? haciendaGrossCRC / grossTotal : lpInitial && lpFinal ? 1 : 0;

    const effectiveInitHacienda = initGross > 0 ? lpInitial : lpFinal;
    const mode: "FULL" | "PARTIAL" | "NONE" =
      effectiveInitHacienda && lpFinal
        ? "FULL"
        : !effectiveInitHacienda && !lpFinal
        ? "NONE"
        : "PARTIAL";

    return {
      planType: "LAST_PAYMENT",
      mode,
      primaryHacienda: lpInitial,
      secondaryHacienda: lpFinal,
      initial70: baseHacienda,
      remaining30: baseHacienda,
      lpInitial,
      lpFinal,
      haciendaShareRatio,
      haciendaGrossCRC,
      nonHaciendaGrossCRC,
    };
  }

  return {
    planType: "FULL_100",
    mode: baseHacienda ? "FULL" : "NONE",
    primaryHacienda: baseHacienda,
    secondaryHacienda: baseHacienda,
    initial70: baseHacienda,
    remaining30: baseHacienda,
    lpInitial: baseHacienda,
    lpFinal: baseHacienda,
    haciendaShareRatio: baseHacienda ? 1 : 0,
    haciendaGrossCRC: baseHacienda ? grossTotal : 0,
    nonHaciendaGrossCRC: baseHacienda ? 0 : grossTotal,
  };
}

export function getPaymentDestinationForStage(
  orderOrDocs: any,
  stage: PaymentStageKey
): PaymentDestinationRecord | null {
  const sf = extractStaffFinanceUn(orderOrDocs);
  return sf.paymentDestinations?.[stage] || null;
}

export function getPaymentStageLabel(
  stage: PaymentStageKey,
  lang: "es" | "en" = "es",
  planType?: "FULL_100" | "SPLIT_70_30" | "LAST_PAYMENT"
): string {
  const isEs = lang === "es";
  switch (stage) {
    case "PRIMARY":
      if (planType === "SPLIT_70_30") {
        return isEs ? "Pago Inicial 70%" : "Initial 70% Deposit";
      }
      if (planType === "LAST_PAYMENT") {
        return isEs ? "Pago Inicial (Last Payment)" : "Initial Deposit (Last Payment)";
      }
      return isEs ? "Pago Principal de Orden (100%)" : "Primary Order Payment (100%)";
    case "REMAINING_30":
      return isEs ? "Pago del 30% Restante" : "Remaining 30% Payment";
    case "LAST_FINAL":
      return isEs ? "Pago Final Consolidado (Last Payment)" : "Consolidated Final Payment";
    case "SERVICE":
      return isEs ? "Pago de Servicio / Transporte" : "Service / Transport Payment";
    case "INSTALLATION":
      return isEs ? "Pago de Mano de Obra / Instalación" : "Installation / Labor Payment";
    default:
      return isEs ? "Pago" : "Payment";
  }
}

/**
 * Strips strictly staff-only (*un) financial metadata before returning serviceDocumentsJson to customers.
 */
export function stripStaffFinanceUnFromDoc(doc: Record<string, any>): void {
  if (!doc || typeof doc !== "object") return;
  delete doc.staffFinanceUn;
  delete doc.haciendaRegistered;
  delete doc.haciendaUpdatedAt;
  delete doc.haciendaUpdatedBy;
  delete doc.installationFullProfit;
  delete doc.installationFullProfitUpdatedAt;
  delete doc.installationFullProfitUpdatedBy;
  delete doc.orderPartsCostCRC;
}
