export type PaymentPlanType = "FULL_100" | "SPLIT_70_30" | "LAST_PAYMENT";

export type LastPaymentInitialMode = "AMOUNT" | "PERCENTAGE";

export interface LastPaymentData {
  enabled: true;
  plan: "LAST_PAYMENT";
  initialMode: LastPaymentInitialMode;
  initialInputValue: number;
  totalPartsCRC: number;
  installationCostCRC: number;
  totalInstallationValueCRC?: number | null;
  includedInstallationValueCRC?: number | null;
  manualInstallOverride?: boolean;
  estimatedInstallHours?: number | null;
  serviceCostCRC: number;
  grandTotalCRC: number;
  initialAmountCRC: number;
  finalBalanceCRC: number;
  initialConfirmed?: boolean;
  initialConfirmedAt?: string | null;
  initialConfirmedBy?: string | null;
  finalProofUrl?: string | null;
  finalPaidAt?: string | null;
  finalCurrency?: "CRC" | "USD" | null;
  finalReference?: string | null;
  finalConfirmed?: boolean;
  finalConfirmedAt?: string | null;
  finalConfirmedBy?: string | null;
  finalRejected?: boolean;
  finalRejectedAt?: string | null;
  finalRejectedBy?: string | null;
  finalRejectionReason?: string | null;
  agreementSentAt?: string | null;
  agreementSentTo?: string | null;
}

/** Minimum parts/products total in CRC required to enable the 70% / 30% split payment option */
export const SPLIT_PAYMENT_MIN_PRODUCTS_CRC = 80000;

export function isEligibleForSplitPayment(productsTotalCRC: number): boolean {
  return Math.round(Number(productsTotalCRC) || 0) >= SPLIT_PAYMENT_MIN_PRODUCTS_CRC;
}

export interface SplitPaymentData {
  enabled: true;
  plan: "SPLIT_70_30";
  depositPercent: 70;
  remainingPercent: 30;
  totalOrderCRC: number;
  initial70AmountCRC: number;
  remaining30AmountCRC: number;
  initial70Confirmed?: boolean;
  initial70ConfirmedAt?: string | null;
  initial70ConfirmedBy?: string | null;
  remaining30ProofUrl?: string | null;
  remaining30PaidAt?: string | null;
  remaining30Currency?: "CRC" | "USD" | null;
  remaining30Reference?: string | null;
  remaining30Confirmed?: boolean;
  remaining30ConfirmedAt?: string | null;
  remaining30ConfirmedBy?: string | null;
  remaining30Rejected?: boolean;
  remaining30RejectedAt?: string | null;
  remaining30RejectedBy?: string | null;
  remaining30RejectionReason?: string | null;
  remaining30ReceiptEmailSent?: boolean;
  remaining30ReceiptEmailSentAt?: string | null;
}

export function computeSplitPaymentAmounts(totalCRC: number): {
  totalOrderCRC: number;
  initial70AmountCRC: number;
  remaining30AmountCRC: number;
} {
  const safeTotal = Math.max(0, Math.round(Number(totalCRC) || 0));
  const initial70AmountCRC = Math.round(safeTotal * 0.7);
  const remaining30AmountCRC = Math.max(0, safeTotal - initial70AmountCRC);
  return {
    totalOrderCRC: safeTotal,
    initial70AmountCRC,
    remaining30AmountCRC,
  };
}

export function createInitialSplitPaymentData(totalCRC: number): SplitPaymentData {
  const { totalOrderCRC, initial70AmountCRC, remaining30AmountCRC } =
    computeSplitPaymentAmounts(totalCRC);
  return {
    enabled: true,
    plan: "SPLIT_70_30",
    depositPercent: 70,
    remainingPercent: 30,
    totalOrderCRC,
    initial70AmountCRC,
    remaining30AmountCRC,
    initial70Confirmed: false,
    remaining30ProofUrl: null,
    remaining30Confirmed: false,
    remaining30Rejected: false,
  };
}

export function parseOrderDocs(orderOrDocs: any): Record<string, any> {
  if (!orderOrDocs) return {};
  if (typeof orderOrDocs === "string") {
    try {
      const parsed = JSON.parse(orderOrDocs);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof orderOrDocs === "object") {
    if ("serviceDocumentsJson" in orderOrDocs) {
      return parseOrderDocs(orderOrDocs.serviceDocumentsJson);
    }
    return orderOrDocs;
  }
  return {};
}

export function extractSplitPayment(orderOrDocs: any): SplitPaymentData | null {
  if (!orderOrDocs) return null;
  const docs = parseOrderDocs(orderOrDocs);
  const rawSp = docs?.splitPayment;
  const isSplit =
    rawSp?.enabled === true ||
    rawSp?.plan === "SPLIT_70_30" ||
    docs?.paymentPlan === "SPLIT_70_30";

  if (!isSplit) return null;

  // Resolve base parts net total if amounts were not yet populated
  let fallbackTotal = Number(rawSp?.totalOrderCRC) || 0;
  if (fallbackTotal <= 0 && typeof orderOrDocs === "object" && orderOrDocs !== null) {
    const partsSub = Number(orderOrDocs.partsSubtotalCRC) || 0;
    const disc = Number(orderOrDocs.discountCRC) || 0;
    const total = Number(orderOrDocs.totalCRC) || 0;
    fallbackTotal = partsSub > 0 ? Math.max(0, partsSub - disc) : Math.max(0, total);
  }

  const computed = computeSplitPaymentAmounts(fallbackTotal);
  const initial70 =
    typeof rawSp?.initial70AmountCRC === "number" && rawSp.initial70AmountCRC > 0
      ? Math.round(rawSp.initial70AmountCRC)
      : computed.initial70AmountCRC;
  const remaining30 =
    typeof rawSp?.remaining30AmountCRC === "number" && rawSp.remaining30AmountCRC > 0
      ? Math.round(rawSp.remaining30AmountCRC)
      : computed.remaining30AmountCRC;
  const totalOrder =
    typeof rawSp?.totalOrderCRC === "number" && rawSp.totalOrderCRC > 0
      ? Math.round(rawSp.totalOrderCRC)
      : initial70 + remaining30;

  return {
    enabled: true,
    plan: "SPLIT_70_30",
    depositPercent: 70,
    remainingPercent: 30,
    totalOrderCRC: totalOrder,
    initial70AmountCRC: initial70,
    remaining30AmountCRC: remaining30,
    initial70Confirmed: Boolean(rawSp?.initial70Confirmed),
    initial70ConfirmedAt: rawSp?.initial70ConfirmedAt || null,
    initial70ConfirmedBy: rawSp?.initial70ConfirmedBy || null,
    remaining30ProofUrl: rawSp?.remaining30ProofUrl || null,
    remaining30PaidAt: rawSp?.remaining30PaidAt || null,
    remaining30Currency:
      rawSp?.remaining30Currency === "USD"
        ? "USD"
        : rawSp?.remaining30Currency === "CRC"
        ? "CRC"
        : null,
    remaining30Reference: rawSp?.remaining30Reference || null,
    remaining30Confirmed: Boolean(rawSp?.remaining30Confirmed),
    remaining30ConfirmedAt: rawSp?.remaining30ConfirmedAt || null,
    remaining30ConfirmedBy: rawSp?.remaining30ConfirmedBy || null,
    remaining30Rejected: Boolean(rawSp?.remaining30Rejected),
    remaining30RejectedAt: rawSp?.remaining30RejectedAt || null,
    remaining30RejectedBy: rawSp?.remaining30RejectedBy || null,
    remaining30RejectionReason: rawSp?.remaining30RejectionReason || null,
    remaining30ReceiptEmailSent: Boolean(rawSp?.remaining30ReceiptEmailSent),
    remaining30ReceiptEmailSentAt: rawSp?.remaining30ReceiptEmailSentAt || null,
  };
}

export function isSplitPaymentOrder(orderOrDocs: any): boolean {
  return extractSplitPayment(orderOrDocs) !== null;
}

export function hasRemaining30Proof(orderOrDocs: any): boolean {
  const sp = extractSplitPayment(orderOrDocs);
  return Boolean(sp?.remaining30ProofUrl && sp.remaining30ProofUrl.trim().length > 0);
}

export function isRemaining30Confirmed(orderOrDocs: any): boolean {
  const sp = extractSplitPayment(orderOrDocs);
  return Boolean(sp?.remaining30Confirmed === true);
}

export function isRemaining30PendingReview(orderOrDocs: any): boolean {
  const sp = extractSplitPayment(orderOrDocs);
  if (!sp) return false;
  return Boolean(
    sp.remaining30ProofUrl &&
      sp.remaining30ProofUrl.trim().length > 0 &&
      !sp.remaining30Confirmed &&
      !sp.remaining30Rejected
  );
}

/**
 * Determines whether the customer can currently pay / upload the 30% remaining balance.
 * Requires:
 *  - Split 70/30 order
 *  - 30% not yet confirmed
 *  - Order is in REMAINING_30_PAYMENT stage, OR rejected specifically for REMAINING_30,
 *    OR has the ZxZ Check Certificate attached and initial 70% payment already confirmed.
 */
export function canPayRemaining30(order: any): boolean {
  if (!order) return false;
  const sp = extractSplitPayment(order);
  if (!sp || sp.remaining30Confirmed) return false;

  const statusUpper = String(order.status || "").toUpperCase();
  if (
    statusUpper === "CANCELLED" ||
    statusUpper === "COTIZACION" ||
    statusUpper === "PENDING" ||
    statusUpper === "PAYMENT_CONFIRMATION"
  ) {
    return false;
  }

  if (statusUpper === "REMAINING_30_PAYMENT") return true;

  const docs = parseOrderDocs(order);
  if (statusUpper === "PAYMENT_REJECTED" && docs?.rejectionPaymentType === "REMAINING_30") {
    return true;
  }

  const hasCert = Boolean(order.isCertified || order.zxzCertificationJson);
  if (hasCert && statusUpper !== "PAYMENT_REJECTED") {
    return true;
  }

  return false;
}

export function mergeSplitPaymentIntoDocsJson(
  existingDocsJson: string | Record<string, any> | null | undefined,
  patch: Partial<SplitPaymentData>
): string {
  const docs = { ...parseOrderDocs(existingDocsJson) };
  const prevSp = docs.splitPayment && typeof docs.splitPayment === "object" ? docs.splitPayment : {};
  docs.paymentPlan = "SPLIT_70_30";
  docs.splitPayment = {
    enabled: true,
    plan: "SPLIT_70_30",
    depositPercent: 70,
    remainingPercent: 30,
    ...prevSp,
    ...patch,
  };
  return JSON.stringify(docs);
}

/**
 * Computes consolidated Last Payment totals (parts + installation + transport/logistics services),
 * initial payment (in CRC or %, allowing ₡0), and the remaining final balance paid at the end.
 */
export function computeLastPaymentAmounts(opts: {
  partsNetCRC: number;
  installationCostCRC?: number;
  serviceCostCRC?: number;
  initialMode?: LastPaymentInitialMode;
  initialInputValue?: number;
}): {
  initialMode: LastPaymentInitialMode;
  initialInputValue: number;
  totalPartsCRC: number;
  installationCostCRC: number;
  estimatedInstallHours?: number | null;
  serviceCostCRC: number;
  grandTotalCRC: number;
  initialAmountCRC: number;
  finalBalanceCRC: number;
} {
  const totalPartsCRC = Math.max(0, Math.round(Number(opts.partsNetCRC) || 0));
  const installationCostCRC = Math.max(0, Math.round(Number(opts.installationCostCRC) || 0));
  const serviceCostCRC = Math.max(0, Math.round(Number(opts.serviceCostCRC) || 0));
  const grandTotalCRC = totalPartsCRC + installationCostCRC + serviceCostCRC;

  const initialMode: LastPaymentInitialMode =
    String(opts.initialMode || "AMOUNT").toUpperCase() === "PERCENTAGE"
      ? "PERCENTAGE"
      : "AMOUNT";

  const rawInput = Math.max(0, Number(opts.initialInputValue) || 0);
  let initialInputValue = rawInput;
  let initialAmountCRC = 0;

  if (initialMode === "PERCENTAGE") {
    initialInputValue = Math.min(100, rawInput);
    initialAmountCRC = Math.min(grandTotalCRC, Math.round((grandTotalCRC * initialInputValue) / 100));
  } else {
    initialInputValue = Math.min(grandTotalCRC, Math.round(rawInput));
    initialAmountCRC = initialInputValue;
  }

  const finalBalanceCRC = Math.max(0, grandTotalCRC - initialAmountCRC);

  return {
    initialMode,
    initialInputValue,
    totalPartsCRC,
    installationCostCRC,
    serviceCostCRC,
    grandTotalCRC,
    initialAmountCRC,
    finalBalanceCRC,
  };
}

export function createInitialLastPaymentData(opts: {
  partsNetCRC: number;
  installationCostCRC?: number;
  serviceCostCRC?: number;
  initialMode?: LastPaymentInitialMode;
  initialInputValue?: number;
}): LastPaymentData {
  const calc = computeLastPaymentAmounts(opts);
  return {
    enabled: true,
    plan: "LAST_PAYMENT",
    ...calc,
    initialConfirmed: false,
    initialConfirmedAt: null,
    initialConfirmedBy: null,
    finalProofUrl: null,
    finalPaidAt: null,
    finalCurrency: null,
    finalReference: null,
    finalConfirmed: false,
    finalConfirmedAt: null,
    finalConfirmedBy: null,
    finalRejected: false,
    finalRejectedAt: null,
    finalRejectedBy: null,
    finalRejectionReason: null,
    agreementSentAt: null,
    agreementSentTo: null,
  };
}

export function extractLastPayment(orderOrDocs: any): LastPaymentData | null {
  if (!orderOrDocs) return null;
  const docs = parseOrderDocs(orderOrDocs);
  const rawLp = docs?.lastPayment;
  const isLast =
    rawLp?.enabled === true ||
    rawLp?.plan === "LAST_PAYMENT" ||
    docs?.paymentPlan === "LAST_PAYMENT";

  if (!isLast) return null;

  let partsNetCRC = Number(rawLp?.totalPartsCRC) || 0;
  let installationCostCRC = Number(rawLp?.installationCostCRC) || 0;
  let serviceCostCRC = Number(rawLp?.serviceCostCRC) || 0;

  if (typeof orderOrDocs === "object" && orderOrDocs !== null) {
    if (partsNetCRC <= 0) {
      const pSub = Number(orderOrDocs.partsSubtotalCRC) || 0;
      const disc = Number(orderOrDocs.discountCRC) || 0;
      const tot = Number(orderOrDocs.totalCRC) || 0;
      partsNetCRC = pSub > 0 ? Math.max(0, pSub - disc) : Math.max(0, tot);
    }
    if (installationCostCRC <= 0) {
      installationCostCRC = Math.max(
        0,
        Math.round((Number(orderOrDocs.installationCostCRC) || 0) + (Number(orderOrDocs.laborSubtotalCRC) || 0))
      );
    }
    if (serviceCostCRC <= 0) {
      serviceCostCRC = Math.max(
        0,
        Math.round((Number(orderOrDocs.shippingCostCRC) || 0) + (Number(orderOrDocs.pickupCostCRC) || 0))
      );
    }
  }

  const initialMode: LastPaymentInitialMode =
    String(rawLp?.initialMode || "AMOUNT").toUpperCase() === "PERCENTAGE"
      ? "PERCENTAGE"
      : "AMOUNT";
  const initialInputValue =
    typeof rawLp?.initialInputValue === "number" && Number.isFinite(rawLp.initialInputValue)
      ? rawLp.initialInputValue
      : typeof rawLp?.initialAmountCRC === "number" && Number.isFinite(rawLp.initialAmountCRC)
      ? rawLp.initialAmountCRC
      : 0;

  const computed = computeLastPaymentAmounts({
    partsNetCRC,
    installationCostCRC,
    serviceCostCRC,
    initialMode,
    initialInputValue,
  });

  const orderStatusUpper =
    typeof orderOrDocs === "object" && orderOrDocs !== null && typeof orderOrDocs.status === "string"
      ? orderOrDocs.status.trim().toUpperCase()
      : "";
  const isUnconfirmedStage = [
    "COTIZACION",
    "PENDING",
    "PAYMENT_PENDING",
    "PAYMENT_CONFIRMATION",
    "PAYMENT_REJECTED",
    "REJECTED",
    "CANCELLED",
  ].includes(orderStatusUpper);
  const hasOrderObjProofField =
    typeof orderOrDocs === "object" && orderOrDocs !== null && "paymentProofUrl" in orderOrDocs;
  const orderHasInitialProof = hasOrderObjProofField
    ? Boolean(orderOrDocs.paymentProofUrl && String(orderOrDocs.paymentProofUrl).trim().length > 0)
    : true;
  const rawInitialConfirmed = Boolean(rawLp?.initialConfirmed);
  const safeInitialConfirmed =
    !isUnconfirmedStage &&
    rawInitialConfirmed &&
    (computed.initialAmountCRC === 0 ||
      (rawLp?.initialConfirmedBy !== "ZERO_INITIAL" && orderHasInitialProof));
  const hasFinalProof = Boolean(rawLp?.finalProofUrl && String(rawLp.finalProofUrl).trim().length > 0);
  const safeFinalConfirmed = !isUnconfirmedStage && Boolean(rawLp?.finalConfirmed) && hasFinalProof;

  return {
    enabled: true,
    plan: "LAST_PAYMENT",
    ...computed,
    totalInstallationValueCRC:
      typeof rawLp?.totalInstallationValueCRC === "number" && rawLp.totalInstallationValueCRC >= 0
        ? Math.round(rawLp.totalInstallationValueCRC)
        : null,
    includedInstallationValueCRC:
      typeof rawLp?.includedInstallationValueCRC === "number" && rawLp.includedInstallationValueCRC >= 0
        ? Math.round(rawLp.includedInstallationValueCRC)
        : null,
    manualInstallOverride: Boolean(rawLp?.manualInstallOverride),
    estimatedInstallHours:
      typeof rawLp?.estimatedInstallHours === "number" && rawLp.estimatedInstallHours > 0
        ? rawLp.estimatedInstallHours
        : null,
    initialConfirmed: safeInitialConfirmed,
    initialConfirmedAt: safeInitialConfirmed ? (rawLp?.initialConfirmedAt || null) : null,
    initialConfirmedBy: safeInitialConfirmed ? (rawLp?.initialConfirmedBy || null) : null,
    finalProofUrl: rawLp?.finalProofUrl || null,
    finalPaidAt: rawLp?.finalPaidAt || null,
    finalCurrency: rawLp?.finalCurrency || null,
    finalReference: rawLp?.finalReference || null,
    finalConfirmed: safeFinalConfirmed,
    finalConfirmedAt: safeFinalConfirmed ? (rawLp?.finalConfirmedAt || null) : null,
    finalConfirmedBy: safeFinalConfirmed ? (rawLp?.finalConfirmedBy || null) : null,
    finalRejected: Boolean(rawLp?.finalRejected),
    finalRejectedAt: rawLp?.finalRejectedAt || null,
    finalRejectedBy: rawLp?.finalRejectedBy || null,
    finalRejectionReason: rawLp?.finalRejectionReason || null,
    agreementSentAt: rawLp?.agreementSentAt || null,
    agreementSentTo: rawLp?.agreementSentTo || null,
  };
}

export function isLastPaymentOrder(orderOrDocs: any): boolean {
  return extractLastPayment(orderOrDocs) !== null;
}

export function isLastPaymentFinalConfirmed(orderOrDocs: any): boolean {
  const lp = extractLastPayment(orderOrDocs);
  return Boolean(lp?.finalConfirmed === true);
}

export function hasLastPaymentFinalProof(orderOrDocs: any): boolean {
  const lp = extractLastPayment(orderOrDocs);
  return Boolean(lp?.finalProofUrl && lp.finalProofUrl.trim().length > 0);
}

export function getOrderPaymentPlanType(orderOrDocs: any): PaymentPlanType {
  if (isLastPaymentOrder(orderOrDocs)) return "LAST_PAYMENT";
  if (isSplitPaymentOrder(orderOrDocs)) return "SPLIT_70_30";
  return "FULL_100";
}
