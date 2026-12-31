import {
  parseOrderDocs,
  extractLastPayment,
  computeLastPaymentAmounts,
  LastPaymentData,
  LastPaymentInitialMode,
} from "@/lib/splitPayment";
import { computeProductLivePricing } from "@/lib/productPricing";
import { parseComboItemLine, normalizeComboQuantity } from "@/lib/comboItems";
import {
  resolveEffectiveStaffOrderTotalCRC,
  resolveTrancheHaciendaConfig,
  ResolvedTrancheHacienda,
  TrancheHaciendaFlags,
} from "@/lib/staffOrderControls";

export interface OrderInstallationSummary {
  /** Total installation value across ALL products & combos (or manual staff override) */
  installationPriceCRC: number;
  /** Additional installation charged to client (excludes combos / free-install items already in parts price) */
  extraPayableInstallationCRC: number;
  /** Portion of installation already included inside combo / free-install product prices */
  includedInstallationValueCRC: number;
  /** Pure auto-calculated sum from items (ignoring manual override) */
  autoTotalInstallationCRC: number;
  autoExtraPayableInstallationCRC: number;
  autoIncludedInstallationCRC: number;
  autoEstimatedMinutes: number;
  autoEstimatedHours: number;
  isManualOverride: boolean;
  estimatedMinutes: number;
  estimatedHours: number;
  formattedHoursEs: string;
  formattedHoursEn: string;
}

export interface ResolvedLastPaymentSummary {
  lp: LastPaymentData;
  installSummary: OrderInstallationSummary;
  totalPartsCRC: number;
  extraPayableInstallationCRC: number;
  totalInstallationValueCRC: number;
  includedInstallationValueCRC: number;
  serviceCostCRC: number;
  grandTotalCRC: number;
  initialAmountCRC: number;
  finalBalanceCRC: number;
}

export interface OrderDisassemblyItemLine {
  sku: string;
  nameEs: string;
  nameEn: string;
  quantity: number;
  isCombo: boolean;
  saleTotalCRC: number;
  piecesCostCRC: number;
  piecesCostUSD: number;
  shippingCostCRC: number;
  shippingCostUSD: number;
  installValueCRC: number;
  installLabourCostCRC: number;
  installExtraPartsCostCRC: number;
  estimatedProfitCRC: number;
  marginPercent: number;
}

export interface OrderFullDisassembly {
  haciendaRegistered: boolean;
  haciendaMode: "FULL" | "PARTIAL" | "NONE";
  trancheHacienda: ResolvedTrancheHacienda;
  hasExplicitHaciendaFlag: boolean;
  installationFullProfit: boolean;
  hasExplicitInstallProfitFlag: boolean;
  originalClientTotalCRC: number;
  finalPayoutOverrideCRC: number | null;
  hasFinalPayoutOverride: boolean;
  payoutAdjustmentDeltaCRC: number;
  finalPayoutNote: string | null;
  grossClientTotalCRC: number;
  grossClientTotalUSD: number;
  netRevenueWithoutIvaCRC: number;
  discountCRC: number;
  piecesCostCRC: number;
  piecesCostUSD: number;
  shippingCostCRC: number;
  shippingCostUSD: number;
  transportFeeClientCRC: number;
  installationPriceCRC: number;
  extraPayableInstallationCRC: number;
  includedInstallationValueCRC: number;
  installLabourCostTotalCRC: number;
  installExtraPartsCostTotalCRC: number;
  effectiveInstallLabourDeductedCRC: number;
  effectiveInstallExtraPartsCostCRC: number;
  estimatedInstallMinutes: number;
  estimatedInstallHours: number;
  formattedHoursEs: string;
  formattedHoursEn: string;
  totalDirectCostsCRC: number;
  includedIvaCRC: number;
  ivaPayableCRC: number;
  baseProfitCRC: number;
  effectiveProfitCRC: number;
  effectiveProfitUSD: number;
  rentaProvisionCRC: number;
  netCashAfterTaxCRC: number;
  netCashAfterTaxUSD: number;
  // Profit Origin Breakdown (sums cleanly to effectiveProfitCRC)
  productProfitContributionCRC: number;
  installationProfitContributionCRC: number;
  transportProfitContributionCRC: number;
  taxSavedProfitCRC: number;
  profitMarginPercent: number;
  netMarginPercent: number;
  installHourlyRateCRC: number;
  sellRateUsed: number;
  isCustomPartsCost: boolean;
  itemBreakdown: OrderDisassemblyItemLine[];
}

/**
 * Determines whether an order counts installation as 100% owner profit (default: true)
 * or deducts the registered workshop worker labour cost (`false`).
 */
export function isOrderInstallationFullProfit(order: {
  serviceDocumentsJson?: string | Record<string, any> | null;
} | null | undefined): boolean {
  if (!order) return true;
  const docs = parseOrderDocs(order);
  if (typeof docs?.installationFullProfit === "boolean") {
    return docs.installationFullProfit;
  }
  return true;
}

/**
 * Determines whether an order is registered with Hacienda (Costa Rica tax authority).
 * Default rule:
 * - If staff explicitly toggled `serviceDocumentsJson.haciendaRegistered` (boolean), respect that value.
 * - Otherwise, default to `true` ONLY when `requiresElectronicInvoice === true`, and `false` otherwise.
 */
export function isOrderRegisteredWithHacienda(order: {
  requiresElectronicInvoice?: boolean | null;
  serviceDocumentsJson?: string | Record<string, any> | null;
} | null | undefined): boolean {
  if (!order) return false;
  const docs = parseOrderDocs(order);
  if (typeof docs?.haciendaRegistered === "boolean") {
    return docs.haciendaRegistered;
  }
  return Boolean(order.requiresElectronicInvoice);
}

export function formatEstimatedHours(
  totalMinutes: number,
  lang: "es" | "en" = "es"
): string {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins <= 0) {
    return lang === "es" ? "Por definir" : "TBD";
  }
  const hours = Math.round((mins / 60) * 10) / 10;
  if (hours === 1) {
    return lang === "es" ? "1 hora" : "1 hour";
  }
  return lang === "es" ? `${hours} horas` : `${hours} hours`;
}

/**
 * Canonical resolver for order-level discount amount in CRC.
 * Works both when `discountCRC` is explicitly persisted AND for legacy edited
 * orders where only `discountType` ("PERCENTAGE" | "FIXED") and `discountValue`
 * were persisted while `discountCRC` remained 0.
 */
export function resolveOrderDiscountCRC(
  order:
    | {
        discountCRC?: number | null;
        discountType?: string | null;
        discountValue?: number | null;
        partsSubtotalCRC?: number | null;
        totalCRC?: number | null;
      }
    | null
    | undefined
): number {
  if (!order) return 0;
  const explicit = Math.max(0, Math.round(Number(order.discountCRC) || 0));
  if (explicit > 0) return explicit;

  const dType = String(order.discountType || "NONE").toUpperCase();
  const dVal = Math.max(0, Number(order.discountValue) || 0);
  if (dType === "NONE" || dVal <= 0) return 0;

  const partsSub = Math.max(0, Math.round(Number(order.partsSubtotalCRC) || 0));
  const total = Math.max(0, Math.round(Number(order.totalCRC) || 0));
  const grossBase = partsSub > 0 ? partsSub : total;

  if (dType === "PERCENTAGE") {
    if (grossBase <= 0) return 0;
    return Math.max(0, Math.round((grossBase * Math.min(100, dVal)) / 100));
  }
  if (dType === "FIXED") {
    return Math.max(0, Math.round(dVal));
  }
  return 0;
}

/**
 * Formats a concise bilingual label for the order-level discount row
 * (includes percentage and optional staff discount reason when present).
 */
export function formatOrderDiscountLabel(
  order:
    | {
        discountType?: string | null;
        discountValue?: number | null;
        discountReason?: string | null;
      }
    | null
    | undefined,
  lang: "es" | "en" = "es"
): string {
  const isEs = lang === "es";
  const dType = String(order?.discountType || "NONE").toUpperCase();
  const dVal = Math.max(0, Number(order?.discountValue) || 0);
  const reason = typeof order?.discountReason === "string" ? order.discountReason.trim() : "";

  const base =
    dType === "PERCENTAGE" && dVal > 0
      ? isEs
        ? `Descuento Aplicado (${dVal}%)`
        : `Discount Applied (${dVal}%)`
      : isEs
      ? "Descuento Aplicado"
      : "Discount Applied";

  return reason ? `${base} — ${reason}` : base;
}

function normalizeLookupKey(val: any): string {
  return typeof val === "string" ? val.trim().toLowerCase() : "";
}

/**
 * Single Source of Truth for installation price & estimated installation duration across:
 * - Backdoor Disassembly Card
 * - Backdoor Edit / Manage Last Payment Card
 * - Proforma PDF & Email
 * - Acuerdo Legal PDF & Email
 *
 * Sums installation price & duration across ALL products and combos listed in the order,
 * while tracking which portion is already included in product/combo prices (`includedInstallationValueCRC`)
 * vs. payable separately (`extraPayableInstallationCRC`) so clients are never double-charged.
 */
export function computeOrderInstallationSummary(
  order: any,
  catalogProducts: any[] = [],
  catalogCombos: any[] = []
): OrderInstallationSummary {
  const lp = extractLastPayment(order);

  // If the server (/api/orders/[id]) already pre-computed installationSummary with DB catalog data
  // and the caller did not pass catalog arrays or custom live items, reuse the exact auto numbers.
  const hasCatalogPassed =
    (Array.isArray(catalogProducts) && catalogProducts.length > 0) ||
    (Array.isArray(catalogCombos) && catalogCombos.length > 0);
  const precomputed =
    !hasCatalogPassed &&
    order?.installationSummary &&
    typeof order.installationSummary === "object" &&
    typeof order.installationSummary.autoTotalInstallationCRC === "number"
      ? (order.installationSummary as OrderInstallationSummary)
      : null;

  let autoTotalInstallationCRC = 0;
  let autoExtraPayableInstallationCRC = 0;
  let autoEstimatedMinutes = 0;

  if (precomputed) {
    autoTotalInstallationCRC = Math.max(0, Math.round(precomputed.autoTotalInstallationCRC));
    autoExtraPayableInstallationCRC = Math.max(
      0,
      Math.round(precomputed.autoExtraPayableInstallationCRC)
    );
    autoEstimatedMinutes = Math.max(0, Math.round(precomputed.autoEstimatedMinutes));
  } else {
    const prodMap = new Map<string, any>();
    for (const p of catalogProducts || []) {
      const kId = normalizeLookupKey(p?.id);
      const kSku = normalizeLookupKey(p?.sku);
      const kSlug = normalizeLookupKey(p?.slug);
      if (kId) prodMap.set(kId, p);
      if (kSku) prodMap.set(kSku, p);
      if (kSlug) prodMap.set(kSlug, p);
    }
    const comboMap = new Map<string, any>();
    for (const c of catalogCombos || []) {
      const kId = normalizeLookupKey(c?.id);
      const kSlug = normalizeLookupKey(c?.slug);
      if (kId) comboMap.set(kId, c);
      if (kSlug) comboMap.set(kSlug, c);
    }

    let itemsList: any[] = [];
    if (Array.isArray(order?.items)) {
      itemsList = order.items;
    } else if (order?.itemsJson) {
      try {
        const parsed =
          typeof order.itemsJson === "string"
            ? JSON.parse(order.itemsJson)
            : order.itemsJson;
        if (Array.isArray(parsed)) itemsList = parsed;
      } catch {}
    }

    for (const it of itemsList) {
      const qty = Math.max(1, Number(it?.quantity) || 1);
      const rawId = normalizeLookupKey(String(it?.id || "").split("__")[0]);
      const skuKey = normalizeLookupKey(it?.sku);
      const slugKey = normalizeLookupKey(it?.slug);

      const matchedCombo =
        (rawId ? comboMap.get(rawId) : undefined) ||
        (slugKey ? comboMap.get(slugKey) : undefined) ||
        (skuKey ? comboMap.get(skuKey) : undefined);

      const matchedProd = !matchedCombo
        ? (rawId ? prodMap.get(rawId) : undefined) ||
          (skuKey ? prodMap.get(skuKey) : undefined) ||
          (slugKey ? prodMap.get(slugKey) : undefined)
        : undefined;

      const isDeliveryOnly =
        it?.installationAvailable === false ||
        matchedProd?.installationAvailable === false ||
        matchedCombo?.installationAvailable === false;

      if (isDeliveryOnly) continue;

      const isComboItem =
        Boolean(matchedCombo) ||
        String(it?.type || "").toUpperCase() === "COMBO" ||
        skuKey.startsWith("combo-");

      // Total catalog installation value for this unit (even if included in product/combo T_price)
      const catalogUnitInstall =
        Number(matchedCombo?.installationPriceCRC) > 0
          ? Math.round(Number(matchedCombo.installationPriceCRC))
          : Number(matchedProd?.installationPriceCRC) > 0
          ? Math.round(Number(matchedProd.installationPriceCRC))
          : Number(it?.catalogInstallationPriceCRC) > 0
          ? Math.round(Number(it.catalogInstallationPriceCRC))
          : Number(it?.installationPriceCRC) > 0
          ? Math.round(Number(it.installationPriceCRC))
          : 0;

      // Whether installation is ALREADY included inside the product or combo sale price
      const isIncludedInItemPrice = Boolean(
        isComboItem ||
          it?.freeInstallation ||
          it?.isFreeInstall ||
          it?.isInstallationIncluded ||
          matchedProd?.isInstallationIncluded
      );

      const payableUnitInstall = isIncludedInItemPrice ? 0 : catalogUnitInstall;

      autoTotalInstallationCRC += catalogUnitInstall * qty;
      autoExtraPayableInstallationCRC += payableUnitInstall * qty;

      const unitDuration =
        Number(matchedCombo?.installationDurationMinutes) > 0
          ? Math.round(Number(matchedCombo.installationDurationMinutes))
          : Number(matchedProd?.installationDurationMinutes) > 0
          ? Math.round(Number(matchedProd.installationDurationMinutes))
          : Number(it?.installationDurationMinutes) > 0
          ? Math.round(Number(it.installationDurationMinutes))
          : catalogUnitInstall > 0
          ? 60
          : 0;

      autoEstimatedMinutes += unitDuration * qty;
    }
  }

  const autoIncludedInstallationCRC = Math.max(
    0,
    autoTotalInstallationCRC - autoExtraPayableInstallationCRC
  );
  const autoEstimatedHours = Math.round((autoEstimatedMinutes / 60) * 10) / 10;

  // Respect explicit staff manual override ONLY when staff intentionally edited the override fields
  const isManualOverride = Boolean(lp?.manualInstallOverride === true);

  let installationPriceCRC = autoTotalInstallationCRC;
  let extraPayableInstallationCRC = autoExtraPayableInstallationCRC;
  let includedInstallationValueCRC = autoIncludedInstallationCRC;
  let estimatedMinutes = autoEstimatedMinutes;

  if (isManualOverride && lp) {
    const manualTotal =
      typeof lp.totalInstallationValueCRC === "number" && lp.totalInstallationValueCRC >= 0
        ? Math.round(lp.totalInstallationValueCRC)
        : Math.max(0, Math.round(Number(lp.installationCostCRC) || 0));

    installationPriceCRC = manualTotal;

    if (typeof lp.includedInstallationValueCRC === "number" && lp.includedInstallationValueCRC >= 0) {
      includedInstallationValueCRC = Math.min(
        manualTotal,
        Math.round(lp.includedInstallationValueCRC)
      );
      extraPayableInstallationCRC = Math.max(0, manualTotal - includedInstallationValueCRC);
    } else if (typeof lp.installationCostCRC === "number" && lp.installationCostCRC >= 0) {
      extraPayableInstallationCRC = Math.min(manualTotal, Math.round(lp.installationCostCRC));
      includedInstallationValueCRC = Math.max(0, manualTotal - extraPayableInstallationCRC);
    } else {
      includedInstallationValueCRC = Math.min(manualTotal, autoIncludedInstallationCRC);
      extraPayableInstallationCRC = Math.max(0, manualTotal - includedInstallationValueCRC);
    }

    if (typeof lp.estimatedInstallHours === "number" && lp.estimatedInstallHours > 0) {
      estimatedMinutes = Math.round(lp.estimatedInstallHours * 60);
    }
  } else if (autoTotalInstallationCRC === 0) {
    // Fallback only for purely custom orders with zero catalog items
    const fallbackOrderInstall = Math.max(
      0,
      Math.round((Number(order?.installationCostCRC) || 0) + (Number(order?.laborSubtotalCRC) || 0))
    );
    if (fallbackOrderInstall > 0) {
      installationPriceCRC = fallbackOrderInstall;
      extraPayableInstallationCRC = fallbackOrderInstall;
      includedInstallationValueCRC = 0;
    }
  }

  const estimatedHours = Math.round((estimatedMinutes / 60) * 10) / 10;

  return {
    installationPriceCRC,
    extraPayableInstallationCRC,
    includedInstallationValueCRC,
    autoTotalInstallationCRC,
    autoExtraPayableInstallationCRC,
    autoIncludedInstallationCRC,
    autoEstimatedMinutes,
    autoEstimatedHours,
    isManualOverride,
    estimatedMinutes,
    estimatedHours,
    formattedHoursEs: formatEstimatedHours(estimatedMinutes, "es"),
    formattedHoursEn: formatEstimatedHours(estimatedMinutes, "en"),
  };
}

/**
 * Resolves consistent Last Payment consolidated amounts using `computeOrderInstallationSummary`.
 * Ensures Backdoor Edit/Gestionar, Proforma PDF/Email, and Acuerdo Legal PDF/Email
 * NEVER disagree on installation price, hours, consolidated total, or final balance.
 */
export function resolveEffectiveLastPaymentAmounts(
  order: any,
  catalogProducts: any[] = [],
  catalogCombos: any[] = [],
  overrides?: {
    items?: any[];
    partsNetCRC?: number;
    serviceCostCRC?: number;
    initialMode?: LastPaymentInitialMode;
    initialInputValue?: number;
  }
): ResolvedLastPaymentSummary | null {
  const lp = extractLastPayment(order);
  if (!lp) return null;

  const orderForInstall = overrides?.items ? { ...order, items: overrides.items } : order;
  const installSummary = computeOrderInstallationSummary(
    orderForInstall,
    catalogProducts,
    catalogCombos
  );

  const totalPartsCRC =
    overrides?.partsNetCRC !== undefined
      ? Math.max(0, Math.round(overrides.partsNetCRC))
      : (() => {
          const pSub = Number(order?.partsSubtotalCRC) || 0;
          const disc = resolveOrderDiscountCRC(order);
          const tot = Number(order?.totalCRC) || 0;
          if (pSub > 0) return Math.max(0, Math.round(pSub - disc));
          if (tot > 0) return Math.max(0, Math.round(tot));
          return Math.max(0, Math.round(lp.totalPartsCRC || 0));
        })();

  const serviceCostCRC =
    overrides?.serviceCostCRC !== undefined
      ? Math.max(0, Math.round(overrides.serviceCostCRC))
      : Math.max(
          0,
          Math.round(
            (Number(order?.shippingCostCRC) || 0) + (Number(order?.pickupCostCRC) || 0)
          ) || Math.round(lp.serviceCostCRC || 0)
        );

  const extraPayableInstallationCRC = installSummary.extraPayableInstallationCRC;

  const calc = computeLastPaymentAmounts({
    partsNetCRC: totalPartsCRC,
    installationCostCRC: extraPayableInstallationCRC,
    serviceCostCRC,
    initialMode: overrides?.initialMode ?? lp.initialMode,
    initialInputValue:
      overrides?.initialInputValue !== undefined
        ? overrides.initialInputValue
        : lp.initialInputValue,
  });

  return {
    lp: {
      ...lp,
      ...calc,
      totalInstallationValueCRC: installSummary.installationPriceCRC,
      includedInstallationValueCRC: installSummary.includedInstallationValueCRC,
      estimatedInstallHours: installSummary.estimatedHours,
    },
    installSummary,
    totalPartsCRC: calc.totalPartsCRC,
    extraPayableInstallationCRC: calc.installationCostCRC,
    totalInstallationValueCRC: installSummary.installationPriceCRC,
    includedInstallationValueCRC: installSummary.includedInstallationValueCRC,
    serviceCostCRC: calc.serviceCostCRC,
    grandTotalCRC: calc.grandTotalCRC,
    initialAmountCRC: calc.initialAmountCRC,
    finalBalanceCRC: calc.finalBalanceCRC,
  };
}

function sumInstallExtraPartsCRC(entity: any): number {
  if (!entity) return 0;
  let arr: any[] = [];
  if (Array.isArray(entity.installExtraParts)) {
    arr = entity.installExtraParts;
  } else if (typeof entity.installExtraPartsJson === "string" && entity.installExtraPartsJson.trim()) {
    try {
      const parsed = JSON.parse(entity.installExtraPartsJson);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {}
  }
  return arr.reduce((sum, part) => sum + Math.max(0, Number(part?.priceCRC) || 0), 0);
}

/**
 * Computes the complete internal staff-only price disassembly for an order:
 * Pieces cost (P_price), Shipping cost (S_price), Installation price, labour & extra parts,
 * Profit origin breakdown, per-item profit lines, IVA (13%), and Renta (30%).
 */
export function computeOrderFullDisassembly(
  order: any,
  catalogProducts: any[] = [],
  catalogCombos: any[] = [],
  sellRate: number = 455.21,
  overrides?: {
    items?: any[];
    totalCRC?: number;
    discountCRC?: number;
    customPartsCostCRC?: number | null;
    haciendaRegistered?: boolean;
    trancheHacienda?: TrancheHaciendaFlags;
    finalPayoutOverrideCRC?: number | null;
    installationFullProfit?: boolean;
  }
): OrderFullDisassembly {
  const safeRate = Number.isFinite(sellRate) && sellRate > 300 ? sellRate : 455.21;
  const docs = parseOrderDocs(order);
  const hasExplicitHaciendaFlag = typeof docs?.haciendaRegistered === "boolean";
  const haciendaRegistered =
    overrides?.haciendaRegistered !== undefined
      ? overrides.haciendaRegistered
      : isOrderRegisteredWithHacienda(order);

  const hasExplicitInstallProfitFlag = typeof docs?.installationFullProfit === "boolean";
  const installationFullProfit =
    overrides?.installationFullProfit !== undefined
      ? overrides.installationFullProfit
      : isOrderInstallationFullProfit(order);

  const prodMap = new Map<string, any>();
  for (const p of catalogProducts || []) {
    const kId = normalizeLookupKey(p?.id);
    const kSku = normalizeLookupKey(p?.sku);
    const kSlug = normalizeLookupKey(p?.slug);
    if (kId) prodMap.set(kId, p);
    if (kSku) prodMap.set(kSku, p);
    if (kSlug) prodMap.set(kSlug, p);
  }

  const comboMap = new Map<string, any>();
  for (const c of catalogCombos || []) {
    const kId = normalizeLookupKey(c?.id);
    const kSlug = normalizeLookupKey(c?.slug);
    if (kId) comboMap.set(kId, c);
    if (kSlug) comboMap.set(kSlug, c);
  }

  let itemsList: any[] = [];
  if (Array.isArray(overrides?.items)) {
    itemsList = overrides.items;
  } else if (Array.isArray(order?.items)) {
    itemsList = order.items;
  } else if (order?.itemsJson) {
    try {
      const parsed =
        typeof order.itemsJson === "string"
          ? JSON.parse(order.itemsJson)
          : order.itemsJson;
      if (Array.isArray(parsed)) itemsList = parsed;
    } catch {}
  }

  const installSummary = computeOrderInstallationSummary(
    { ...order, items: itemsList },
    catalogProducts,
    catalogCombos
  );

  let piecesCostCRC = 0;
  let piecesCostUSD = 0;
  let shippingCostCRC = 0;
  let shippingCostUSD = 0;
  let installLabourCostTotalCRC = 0;
  let installExtraPartsCostTotalCRC = 0;
  const itemBreakdown: OrderDisassemblyItemLine[] = [];

  for (const it of itemsList) {
    const qty = Math.max(1, Number(it?.quantity) || 1);
    const rawId = normalizeLookupKey(String(it?.id || "").split("__")[0]);
    const skuKey = normalizeLookupKey(it?.sku);
    const slugKey = normalizeLookupKey(it?.slug);

    const matchedCombo =
      (rawId ? comboMap.get(rawId) : undefined) ||
      (slugKey ? comboMap.get(slugKey) : undefined) ||
      (skuKey ? comboMap.get(skuKey) : undefined);

    const matchedProd = !matchedCombo
      ? (rawId ? prodMap.get(rawId) : undefined) ||
        (skuKey ? prodMap.get(skuKey) : undefined) ||
        (slugKey ? prodMap.get(slugKey) : undefined)
      : undefined;

    const unitSaleCRC = Number(it?.priceCRC ?? it?.unitPriceCRC ?? matchedProd?.priceCRC ?? matchedCombo?.priceCRC ?? 0);
    const lineSaleCRC = Math.max(0, Math.round(unitSaleCRC * qty));

    let linePiecesCRC = 0;
    let linePiecesUSD = 0;
    let lineShippingCRC = 0;
    let lineShippingUSD = 0;
    let lineInstallValueCRC = 0;
    let lineInstallLabourCRC = 0;
    let lineInstallExtraCRC = 0;

    if (matchedProd) {
      const live = computeProductLivePricing(matchedProd, safeRate);
      linePiecesCRC = Math.max(0, Math.round(live.livePPriceCRC)) * qty;
      linePiecesUSD = live.pPriceUSD * qty;
      lineShippingCRC = Math.max(0, Math.round(live.liveSPriceCRC)) * qty;
      lineShippingUSD = live.sPriceUSD * qty;

      const isDeliveryOnly =
        it?.installationAvailable === false || matchedProd.installationAvailable === false;
      if (!isDeliveryOnly) {
        lineInstallValueCRC = Math.max(0, Math.round(Number(matchedProd.installationPriceCRC) || 0)) * qty;
        lineInstallLabourCRC = Math.max(0, Math.round(Number(matchedProd.installLabourCostCRC) || 0)) * qty;
        lineInstallExtraCRC = Math.round(sumInstallExtraPartsCRC(matchedProd)) * qty;
      }
    } else if (matchedCombo) {
      // Sum component P_price & S_price from combo itemsJson when available
      let compPiecesCRC = 0;
      let compPiecesUSD = 0;
      let compShipCRC = 0;
      let compShipUSD = 0;
      if (matchedCombo.itemsJson) {
        try {
          const compList =
            typeof matchedCombo.itemsJson === "string"
              ? JSON.parse(matchedCombo.itemsJson)
              : matchedCombo.itemsJson;
          if (Array.isArray(compList)) {
            for (const comp of compList) {
              let cp: any = null;
              let compQty = 1;
              if (typeof comp === "object" && comp !== null) {
                compQty = normalizeComboQuantity(comp.comboQuantity ?? comp.quantity ?? 1);
                cp =
                  prodMap.get(normalizeLookupKey(comp.id)) ||
                  prodMap.get(normalizeLookupKey(comp.sku)) ||
                  prodMap.get(normalizeLookupKey(comp.slug));
              } else if (typeof comp === "string") {
                const parsed = parseComboItemLine(comp);
                compQty = parsed.quantity;
                if (parsed.sku) cp = prodMap.get(normalizeLookupKey(parsed.sku));
              }
              if (cp) {
                const cLive = computeProductLivePricing(cp, safeRate);
                compPiecesCRC += Math.max(0, Math.round(cLive.livePPriceCRC)) * compQty;
                compPiecesUSD += cLive.pPriceUSD * compQty;
                compShipCRC += Math.max(0, Math.round(cLive.liveSPriceCRC)) * compQty;
                compShipUSD += cLive.sPriceUSD * compQty;
              }
            }
          }
        } catch {}
      }
      if (compPiecesCRC > 0) {
        linePiecesCRC = compPiecesCRC * qty;
        linePiecesUSD = compPiecesUSD * qty;
        lineShippingCRC = compShipCRC * qty;
        lineShippingUSD = compShipUSD * qty;
      } else {
        const estNet = Math.round(unitSaleCRC / 1.13);
        const estPieces = Math.round(estNet * 0.62);
        const estShip = Math.round(estNet * 0.1);
        linePiecesCRC = estPieces * qty;
        linePiecesUSD = (estPieces / safeRate) * qty;
        lineShippingCRC = estShip * qty;
        lineShippingUSD = (estShip / safeRate) * qty;
      }

      const isDeliveryOnly =
        it?.installationAvailable === false || matchedCombo.installationAvailable === false;
      if (!isDeliveryOnly) {
        lineInstallValueCRC = Math.max(0, Math.round(Number(matchedCombo.installationPriceCRC) || 0)) * qty;
        lineInstallLabourCRC = Math.max(0, Math.round(Number(matchedCombo.installLabourCostCRC) || 0)) * qty;
        lineInstallExtraCRC = Math.round(sumInstallExtraPartsCRC(matchedCombo)) * qty;
      }
    } else {
      const estNet = Math.round(unitSaleCRC / 1.13);
      const estPieces = Math.round(estNet * 0.62);
      const estShip = Math.round(estNet * 0.1);
      linePiecesCRC = estPieces * qty;
      linePiecesUSD = (estPieces / safeRate) * qty;
      lineShippingCRC = estShip * qty;
      lineShippingUSD = (estShip / safeRate) * qty;
      lineInstallValueCRC = Math.max(0, Math.round(Number(it?.installationPriceCRC) || 0)) * qty;
    }

    piecesCostCRC += linePiecesCRC;
    piecesCostUSD += linePiecesUSD;
    shippingCostCRC += lineShippingCRC;
    shippingCostUSD += lineShippingUSD;
    installLabourCostTotalCRC += lineInstallLabourCRC;
    installExtraPartsCostTotalCRC += lineInstallExtraCRC;

    const lineEffectiveLabour = installationFullProfit ? 0 : lineInstallLabourCRC;
    const lineDirectCost =
      linePiecesCRC + lineShippingCRC + lineEffectiveLabour + lineInstallExtraCRC;
    const lineNetRevenue = haciendaRegistered
      ? Math.round(lineSaleCRC / 1.13)
      : lineSaleCRC;
    const lineEstProfit = Math.max(0, lineNetRevenue - lineDirectCost);
    const lineMarginPct =
      lineSaleCRC > 0 ? Math.round((lineEstProfit / lineSaleCRC) * 1000) / 10 : 0;

    itemBreakdown.push({
      sku: String(it?.sku || matchedProd?.sku || matchedCombo?.slug || "N/A"),
      nameEs: String(
        it?.nameEs ||
          it?.titleEs ||
          matchedProd?.nameEs ||
          matchedCombo?.titleEs ||
          it?.title ||
          it?.name ||
          "Artículo"
      ),
      nameEn: String(
        it?.nameEn ||
          it?.titleEn ||
          matchedProd?.nameEn ||
          matchedCombo?.titleEn ||
          it?.title ||
          it?.name ||
          "Item"
      ),
      quantity: qty,
      isCombo: Boolean(matchedCombo) || String(it?.type || "").toUpperCase() === "COMBO",
      saleTotalCRC: lineSaleCRC,
      piecesCostCRC: linePiecesCRC,
      piecesCostUSD: Number(linePiecesUSD.toFixed(2)),
      shippingCostCRC: lineShippingCRC,
      shippingCostUSD: Number(lineShippingUSD.toFixed(2)),
      installValueCRC: lineInstallValueCRC,
      installLabourCostCRC: lineInstallLabourCRC,
      installExtraPartsCostCRC: lineInstallExtraCRC,
      estimatedProfitCRC: lineEstProfit,
      marginPercent: lineMarginPct,
    });
  }

  const customParts =
    overrides?.customPartsCostCRC !== undefined && overrides.customPartsCostCRC !== null
      ? Math.max(0, Math.round(overrides.customPartsCostCRC))
      : typeof docs?.orderPartsCostCRC === "number" && docs.orderPartsCostCRC >= 0
      ? Math.round(docs.orderPartsCostCRC)
      : null;

  const isCustomPartsCost = customParts !== null;
  if (isCustomPartsCost && customParts !== null) {
    piecesCostCRC = customParts;
    piecesCostUSD = Number((customParts / safeRate).toFixed(2));
  }

  const transportFeeClientCRC = Math.max(
    0,
    Math.round((Number(order?.shippingCostCRC) || 0) + (Number(order?.pickupCostCRC) || 0))
  );
  const discountCRC =
    overrides?.discountCRC !== undefined
      ? Math.max(0, Math.round(overrides.discountCRC))
      : resolveOrderDiscountCRC(order);

  const resolvedLp = resolveEffectiveLastPaymentAmounts(order, catalogProducts, catalogCombos, {
    items: itemsList,
    partsNetCRC: overrides?.totalCRC,
  });

  const originalClientTotalCRC = resolvedLp
    ? resolvedLp.grandTotalCRC
    : overrides?.totalCRC !== undefined
    ? Math.max(0, Math.round(overrides.totalCRC))
    : Math.max(0, Math.round(Number(order?.totalCRC) || 0));

  const staffTotalResolution = resolveEffectiveStaffOrderTotalCRC(order, originalClientTotalCRC);
  const effectiveOverrideCRC =
    overrides?.finalPayoutOverrideCRC !== undefined
      ? overrides.finalPayoutOverrideCRC
      : staffTotalResolution.hasOverride
      ? staffTotalResolution.effectiveTotalCRC
      : null;

  const hasFinalPayoutOverride =
    typeof effectiveOverrideCRC === "number" && Number.isFinite(effectiveOverrideCRC) && effectiveOverrideCRC >= 0;
  const grossClientTotalCRC = hasFinalPayoutOverride
    ? Math.round(effectiveOverrideCRC as number)
    : originalClientTotalCRC;
  const payoutAdjustmentDeltaCRC = hasFinalPayoutOverride
    ? grossClientTotalCRC - originalClientTotalCRC
    : 0;

  const trancheHacienda = resolveTrancheHaciendaConfig(order, {
    lastPaymentData: resolvedLp?.lp || undefined,
    grossTotalCRC: grossClientTotalCRC,
    haciendaOverride: overrides?.haciendaRegistered,
    trancheOverrides: overrides?.trancheHacienda,
  });

  const includedIvaCRC = Math.max(0, Math.round(grossClientTotalCRC - grossClientTotalCRC / 1.13));
  const netRevenueWithoutIvaCRC = Math.max(0, grossClientTotalCRC - includedIvaCRC);

  // Installation Profit Switch Rule:
  // - installationFullProfit === true (default): Owner does installation, ₡0 worker labour deducted
  // - installationFullProfit === false: Registered workshop labour cost is deducted from profit
  const effectiveInstallLabourDeductedCRC = installationFullProfit ? 0 : installLabourCostTotalCRC;
  const effectiveInstallExtraPartsCostCRC = installExtraPartsCostTotalCRC;

  const totalDirectCostsCRC =
    piecesCostCRC +
    shippingCostCRC +
    effectiveInstallLabourDeductedCRC +
    effectiveInstallExtraPartsCostCRC;

  // Base profit (net of 13% IVA and all direct costs)
  const baseProfitCRC = Math.max(0, Math.round(netRevenueWithoutIvaCRC - totalDirectCostsCRC));

  // Per-Tranche Hacienda Rule:
  // - Portions marked with Factura Electrónica (haciendaGrossCRC): IVA 13% is payable tax, Renta 30% applies proportionally
  // - Portions NOT marked with Factura Electrónica (nonHaciendaGrossCRC): IVA 13% converts 100% into profit & ₡0 Renta
  const ivaPayableCRC = Math.max(
    0,
    Math.round(trancheHacienda.haciendaGrossCRC - trancheHacienda.haciendaGrossCRC / 1.13)
  );
  const taxSavedProfitCRC = Math.max(0, includedIvaCRC - ivaPayableCRC);
  const effectiveProfitCRC = Math.max(0, baseProfitCRC + taxSavedProfitCRC);
  const haciendaBaseProfitShare = Math.round(baseProfitCRC * trancheHacienda.haciendaShareRatio);
  const rentaProvisionCRC =
    trancheHacienda.haciendaShareRatio > 0 && haciendaBaseProfitShare > 0
      ? Math.round(haciendaBaseProfitShare * 0.3)
      : 0;
  const netCashAfterTaxCRC = Math.max(0, effectiveProfitCRC - rentaProvisionCRC);
  const effectiveHaciendaRegistered = trancheHacienda.mode !== "NONE";

  // Profit Origin Breakdown (reconciles cleanly: product + installation + transport + taxSaved === effectiveProfitCRC)
  const rawInstallProfit = Math.max(
    0,
    installSummary.installationPriceCRC -
      effectiveInstallLabourDeductedCRC -
      effectiveInstallExtraPartsCostCRC
  );
  const installationProfitContributionCRC = Math.min(baseProfitCRC, rawInstallProfit);
  const remainingAfterInstall = Math.max(0, baseProfitCRC - installationProfitContributionCRC);
  const rawTransportNet = Math.max(0, Math.round(transportFeeClientCRC / 1.13));
  const transportProfitContributionCRC = Math.min(remainingAfterInstall, rawTransportNet);
  const productProfitContributionCRC = Math.max(
    0,
    baseProfitCRC - installationProfitContributionCRC - transportProfitContributionCRC
  );

  const profitMarginPercent =
    grossClientTotalCRC > 0
      ? Math.round((effectiveProfitCRC / grossClientTotalCRC) * 1000) / 10
      : 0;
  const netMarginPercent =
    grossClientTotalCRC > 0
      ? Math.round((netCashAfterTaxCRC / grossClientTotalCRC) * 1000) / 10
      : 0;
  const installHourlyRateCRC =
    installSummary.estimatedHours > 0
      ? Math.round(installationProfitContributionCRC / installSummary.estimatedHours)
      : 0;

  return {
    haciendaRegistered: effectiveHaciendaRegistered,
    haciendaMode: trancheHacienda.mode,
    trancheHacienda,
    hasExplicitHaciendaFlag,
    installationFullProfit,
    hasExplicitInstallProfitFlag,
    originalClientTotalCRC,
    finalPayoutOverrideCRC: hasFinalPayoutOverride ? Math.round(effectiveOverrideCRC as number) : null,
    hasFinalPayoutOverride,
    payoutAdjustmentDeltaCRC,
    finalPayoutNote: staffTotalResolution.note,
    grossClientTotalCRC,
    grossClientTotalUSD: Number((grossClientTotalCRC / safeRate).toFixed(2)),
    netRevenueWithoutIvaCRC,
    discountCRC,
    piecesCostCRC,
    piecesCostUSD: Number(piecesCostUSD.toFixed(2)),
    shippingCostCRC,
    shippingCostUSD: Number(shippingCostUSD.toFixed(2)),
    transportFeeClientCRC,
    installationPriceCRC: installSummary.installationPriceCRC,
    extraPayableInstallationCRC: installSummary.extraPayableInstallationCRC,
    includedInstallationValueCRC: installSummary.includedInstallationValueCRC,
    installLabourCostTotalCRC,
    installExtraPartsCostTotalCRC,
    effectiveInstallLabourDeductedCRC,
    effectiveInstallExtraPartsCostCRC,
    estimatedInstallMinutes: installSummary.estimatedMinutes,
    estimatedInstallHours: installSummary.estimatedHours,
    formattedHoursEs: installSummary.formattedHoursEs,
    formattedHoursEn: installSummary.formattedHoursEn,
    totalDirectCostsCRC,
    includedIvaCRC,
    ivaPayableCRC,
    baseProfitCRC,
    effectiveProfitCRC,
    effectiveProfitUSD: Number((effectiveProfitCRC / safeRate).toFixed(2)),
    rentaProvisionCRC,
    netCashAfterTaxCRC,
    netCashAfterTaxUSD: Number((netCashAfterTaxCRC / safeRate).toFixed(2)),
    productProfitContributionCRC,
    installationProfitContributionCRC,
    transportProfitContributionCRC,
    taxSavedProfitCRC,
    profitMarginPercent,
    netMarginPercent,
    installHourlyRateCRC,
    sellRateUsed: safeRate,
    isCustomPartsCost,
    itemBreakdown,
  };
}
