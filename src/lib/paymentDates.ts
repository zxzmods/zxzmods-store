import { SplitPaymentData, LastPaymentData } from "@/lib/splitPayment";

const MIN_VALID_EPOCH_MS = Date.UTC(2023, 0, 1);

function parseValidDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value : null;
  }
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    if (Number.isFinite(d.getTime()) && d.getTime() >= MIN_VALID_EPOCH_MS) {
      return d;
    }
  }
  return null;
}

/**
 * Extracts the exact upload timestamp embedded by src/lib/storage.ts in proof URLs:
 * e.g. `payments_1796431234567_a1b2c3_comprobante.jpg`
 */
export function extractTimestampFromProofUrl(url?: string | null): Date | null {
  if (!url || typeof url !== "string") return null;
  const match = url.match(/(?:^|[_/\-])(1[6-9]\d{11})(?:[_.\-]|$)/);
  if (!match) return null;
  const ms = Number(match[1]);
  const maxAllowed = Date.now() + 24 * 60 * 60 * 1000;
  if (!Number.isFinite(ms) || ms < MIN_VALID_EPOCH_MS || ms > maxAllowed) {
    return null;
  }
  const d = new Date(ms);
  return Number.isFinite(d.getTime()) ? d : null;
}

/**
 * Resolves the date the primary order payment proof was submitted.
 * Priority: explicit `paymentProofSubmittedAt` -> filename upload timestamp ->
 * `splitPayment.initial70ConfirmedAt` -> fallback `order.createdAt`.
 */
export function resolvePrimaryPaymentDate(
  order: {
    createdAt: Date | string;
    paymentProofUrl?: string | null;
  },
  parsedDoc?: Record<string, any> | null
): Date {
  return (
    parseValidDate(parsedDoc?.paymentProofSubmittedAt) ||
    extractTimestampFromProofUrl(order.paymentProofUrl) ||
    parseValidDate(parsedDoc?.splitPayment?.initial70ConfirmedAt) ||
    parseValidDate(order.createdAt) ||
    new Date()
  );
}

/**
 * Resolves the date the remaining 30% split payment proof was submitted.
 */
export function resolveRemaining30PaymentDate(
  order: {
    createdAt: Date | string;
    paymentProofUrl?: string | null;
  },
  parsedDoc?: Record<string, any> | null,
  splitPayment?: SplitPaymentData | null
): Date {
  return (
    parseValidDate(splitPayment?.remaining30PaidAt) ||
    extractTimestampFromProofUrl(splitPayment?.remaining30ProofUrl) ||
    parseValidDate(splitPayment?.remaining30ConfirmedAt) ||
    resolvePrimaryPaymentDate(order, parsedDoc)
  );
}

/**
 * Resolves the date the consolidated Final Payment proof was submitted for a Last Payment order.
 */
export function resolveLastPaymentFinalDate(
  order: {
    createdAt: Date | string;
    paymentProofUrl?: string | null;
  },
  parsedDoc?: Record<string, any> | null,
  lastPayment?: LastPaymentData | null
): Date {
  return (
    parseValidDate(lastPayment?.finalPaidAt) ||
    extractTimestampFromProofUrl(lastPayment?.finalProofUrl) ||
    parseValidDate(lastPayment?.finalConfirmedAt) ||
    resolvePrimaryPaymentDate(order, parsedDoc)
  );
}

/**
 * Resolves the date the transport/logistics service payment proof was submitted.
 */
export function resolveServicePaymentDate(
  order: {
    createdAt: Date | string;
    paymentProofUrl?: string | null;
    servicePaymentProofUrl?: string | null;
  },
  parsedDoc?: Record<string, any> | null,
  matchedSched?: { paymentProofUrl?: string | null; createdAt?: Date | string | null } | null
): Date {
  return (
    parseValidDate(parsedDoc?.servicePaymentProofSubmittedAt) ||
    extractTimestampFromProofUrl(order.servicePaymentProofUrl) ||
    extractTimestampFromProofUrl(matchedSched?.paymentProofUrl) ||
    parseValidDate(parsedDoc?.servicePaymentConfirmedAt) ||
    parseValidDate(matchedSched?.createdAt) ||
    resolvePrimaryPaymentDate(order, parsedDoc)
  );
}

/**
 * Resolves the date the installation/labor payment proof was submitted.
 */
export function resolveInstallPaymentDate(
  order: {
    createdAt: Date | string;
    paymentProofUrl?: string | null;
    installationPaymentProofUrl?: string | null;
  },
  parsedDoc?: Record<string, any> | null
): Date {
  return (
    parseValidDate(parsedDoc?.installationPaymentProofSubmittedAt) ||
    extractTimestampFromProofUrl(order.installationPaymentProofUrl) ||
    extractTimestampFromProofUrl(parsedDoc?.installationPaymentProofUrl) ||
    extractTimestampFromProofUrl(parsedDoc?.receiptUrl) ||
    parseValidDate(parsedDoc?.installationPaymentConfirmedAt) ||
    resolvePrimaryPaymentDate(order, parsedDoc)
  );
}

/**
 * Converts any Date to Costa Rica local calendar parts (UTC-6 fixed, no DST).
 * Ensures payments sent in the evening CR time never shift to the next day on UTC servers.
 */
export function toCostaRicaDateParts(date: Date): {
  year: number;
  month: number; // 0-11
  day: number;   // 1-31
  hour: number;  // 0-23
  dateKey: string; // YYYY-MM-DD
} {
  const crMs = date.getTime() - 6 * 60 * 60 * 1000;
  const cr = new Date(crMs);
  const year = cr.getUTCFullYear();
  const month = cr.getUTCMonth();
  const day = cr.getUTCDate();
  const hour = cr.getUTCHours();
  const dateKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, hour, dateKey };
}
