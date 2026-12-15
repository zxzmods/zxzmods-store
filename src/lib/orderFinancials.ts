import {
  parseOrderDocs,
  extractLastPayment,
  computeLastPaymentAmounts,
  LastPaymentData,
  LastPaymentInitialMode,
} from "@/lib/splitPayment";
import { computeProductLivePricing } from "@/lib/productPricing";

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

export interface OrderFullDisassembly {
  haciendaRegistered: boolean;
  hasExplicitHaciendaFlag: boolean;
  grossClientTotalCRC: number;
  piecesCostCRC: number;
  piecesCostUSD: number;
  shippingCostCRC: number;
  shippingCostUSD: number;
  transportFeeClientCRC: number;
  installationPriceCRC: number;
  extraPayableInstallationCRC: number;
  includedInstallationValueCRC: number;
  estimatedInstallMinutes: number;
  estimatedInstallHours: number;
  formattedHoursEs: string;
  formattedHoursEn: string;
  includedIvaCRC: number;
  ivaPayableCRC: number;
  baseProfitCRC: number;
  effectiveProfitCRC: number;
  rentaProvisionCRC: number;
  netCashAfterTaxCRC: number;
  isCustomPartsCost: boolean;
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

/**
 * Computes the complete internal staff-only price disassembly for an order:
 * Pieces cost (P_price), Shipping cost (S_price), Installation price & hours,
 * Profit, IVA (13%), and Renta (30%) based on Hacienda registration status.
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
  }
): OrderFullDisassembly {
  const safeRate = Number.isFinite(sellRate) && sellRate > 300 ? sellRate : 455.21;
  const docs = parseOrderDocs(order);
  const hasExplicitHaciendaFlag = typeof docs?.haciendaRegistered === "boolean";
  const haciendaRegistered =
    overrides?.haciendaRegistered !== undefined
      ? overrides.haciendaRegistered
      : isOrderRegisteredWithHacienda(order);

  const prodMap = new Map<string, any>();
  for (const p of catalogProducts || []) {
    const kId = normalizeLookupKey(p?.id);
    const kSku = normalizeLookupKey(p?.sku);
    const kSlug = normalizeLookupKey(p?.slug);
    if (kId) prodMap.set(kId, p);
    if (kSku) prodMap.set(kSku, p);
    if (kSlug) prodMap.set(kSlug, p);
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
  let catalogProfitCRC = 0;

  for (const it of itemsList) {
    const qty = Math.max(1, Number(it?.quantity) || 1);
    const rawId = normalizeLookupKey(String(it?.id || "").split("__")[0]);
    const matched =
      (rawId ? prodMap.get(rawId) : undefined) ||
      (it?.sku ? prodMap.get(normalizeLookupKey(it.sku)) : undefined) ||
      (it?.slug ? prodMap.get(normalizeLookupKey(it.slug)) : undefined);
    const unitSaleCRC = Number(it?.priceCRC ?? it?.unitPriceCRC ?? matched?.priceCRC ?? 0);

    if (matched) {
      const live = computeProductLivePricing(matched, safeRate);
      const pCRC = Math.max(0, Math.round(live.livePPriceCRC));
      const sCRC = Math.max(0, Math.round(live.liveSPriceCRC));
      piecesCostCRC += pCRC * qty;
      piecesCostUSD += live.pPriceUSD * qty;
      shippingCostCRC += sCRC * qty;
      shippingCostUSD += live.sPriceUSD * qty;

      const unitBaseCost = pCRC + sCRC;
      const netSaleWithoutIva = Math.round(unitSaleCRC / 1.13);
      const itemInstallIncluded = matched.isInstallationIncluded
        ? Math.max(0, Number(matched.installationPriceCRC) || 0)
        : 0;
      const derivedProfit = Math.max(0, netSaleWithoutIva - unitBaseCost - itemInstallIncluded);
      catalogProfitCRC +=
        (matched.profitCRC > 0
          ? Math.min(derivedProfit || live.effectiveProfitCRC, live.effectiveProfitCRC)
          : derivedProfit) * qty;
    } else {
      const estNet = Math.round(unitSaleCRC / 1.13);
      const estPieces = Math.round(estNet * 0.62);
      const estShip = Math.round(estNet * 0.1);
      piecesCostCRC += estPieces * qty;
      piecesCostUSD += (estPieces / safeRate) * qty;
      shippingCostCRC += estShip * qty;
      shippingCostUSD += (estShip / safeRate) * qty;
      catalogProfitCRC += Math.max(0, estNet - estPieces - estShip) * qty;
    }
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

  const resolvedLp = resolveEffectiveLastPaymentAmounts(order, catalogProducts, catalogCombos, {
    items: itemsList,
    partsNetCRC: overrides?.totalCRC,
  });

  const grossClientTotalCRC = resolvedLp
    ? resolvedLp.grandTotalCRC
    : overrides?.totalCRC !== undefined
    ? Math.max(0, Math.round(overrides.totalCRC))
    : Math.max(0, Math.round(Number(order?.totalCRC) || 0));

  const includedIvaCRC = Math.max(0, Math.round(grossClientTotalCRC - grossClientTotalCRC / 1.13));
  const netRevenueWithoutIvaCRC = Math.max(0, grossClientTotalCRC - includedIvaCRC);
  const totalDirectCostCRC = piecesCostCRC + shippingCostCRC;

  // Base profit (assuming 13% IVA goes to Hacienda)
  const baseProfitCRC = Math.max(0, Math.round(netRevenueWithoutIvaCRC - totalDirectCostCRC));

  // Hacienda Rule:
  // - Registered with Hacienda: IVA 13% is payable tax, Renta 30% applies to net profit
  // - NOT registered with Hacienda: IVA 13% becomes FULL PROFIT, Renta = ₡0
  const ivaPayableCRC = haciendaRegistered ? includedIvaCRC : 0;
  const effectiveProfitCRC = haciendaRegistered
    ? baseProfitCRC
    : Math.max(0, baseProfitCRC + includedIvaCRC);
  const rentaProvisionCRC =
    haciendaRegistered && baseProfitCRC > 0 ? Math.round(baseProfitCRC * 0.3) : 0;
  const netCashAfterTaxCRC = Math.max(0, effectiveProfitCRC - rentaProvisionCRC);

  return {
    haciendaRegistered,
    hasExplicitHaciendaFlag,
    grossClientTotalCRC,
    piecesCostCRC,
    piecesCostUSD: Number(piecesCostUSD.toFixed(2)),
    shippingCostCRC,
    shippingCostUSD: Number(shippingCostUSD.toFixed(2)),
    transportFeeClientCRC,
    installationPriceCRC: installSummary.installationPriceCRC,
    extraPayableInstallationCRC: installSummary.extraPayableInstallationCRC,
    includedInstallationValueCRC: installSummary.includedInstallationValueCRC,
    estimatedInstallMinutes: installSummary.estimatedMinutes,
    estimatedInstallHours: installSummary.estimatedHours,
    formattedHoursEs: installSummary.formattedHoursEs,
    formattedHoursEn: installSummary.formattedHoursEn,
    includedIvaCRC,
    ivaPayableCRC,
    baseProfitCRC,
    effectiveProfitCRC,
    rentaProvisionCRC,
    netCashAfterTaxCRC,
    isCustomPartsCost,
  };
}
