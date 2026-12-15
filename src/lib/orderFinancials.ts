import { parseOrderDocs, extractLastPayment } from "@/lib/splitPayment";
import { computeProductLivePricing } from "@/lib/productPricing";

export interface OrderInstallationSummary {
  installationPriceCRC: number;
  estimatedMinutes: number;
  estimatedHours: number;
  formattedHoursEs: string;
  formattedHoursEn: string;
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
 * Computes total installation price and estimated installation hours for an order,
 * checking explicit staff overrides (Last Payment / serviceDocumentsJson) first,
 * then falling back to order fields + item/catalog metadata.
 */
export function computeOrderInstallationSummary(
  order: any,
  catalogProducts: any[] = [],
  catalogCombos: any[] = []
): OrderInstallationSummary {
  const docs = parseOrderDocs(order);
  const lp = extractLastPayment(order);

  const prodMap = new Map<string, any>();
  for (const p of catalogProducts || []) {
    if (p?.id) prodMap.set(String(p.id), p);
    if (p?.sku) prodMap.set(String(p.sku), p);
    if (p?.slug) prodMap.set(String(p.slug), p);
  }
  const comboMap = new Map<string, any>();
  for (const c of catalogCombos || []) {
    if (c?.id) comboMap.set(String(c.id), c);
    if (c?.slug) comboMap.set(String(c.slug), c);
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

  let itemsInstallCRC = 0;
  let itemsDurationMinutes = 0;

  for (const it of itemsList) {
    const qty = Math.max(1, Number(it?.quantity) || 1);
    const rawId = String(it?.id || "").split("__")[0];
    const matchedProd =
      prodMap.get(rawId) ||
      (it?.sku ? prodMap.get(String(it.sku)) : undefined) ||
      (it?.slug ? prodMap.get(String(it.slug)) : undefined);
    const matchedCombo =
      comboMap.get(rawId) ||
      (it?.slug ? comboMap.get(String(it.slug)) : undefined);

    const unitInstall =
      Number(it?.installationPriceCRC) > 0
        ? Number(it.installationPriceCRC)
        : Number(matchedProd?.installationPriceCRC) > 0
        ? Number(matchedProd.installationPriceCRC)
        : Number(matchedCombo?.installationPriceCRC) > 0
        ? Number(matchedCombo.installationPriceCRC)
        : 0;
    itemsInstallCRC += unitInstall * qty;

    const unitDuration =
      Number(it?.installationDurationMinutes) > 0
        ? Number(it.installationDurationMinutes)
        : Number(matchedProd?.installationDurationMinutes) > 0
        ? Number(matchedProd.installationDurationMinutes)
        : Number(matchedCombo?.installationDurationMinutes) > 0
        ? Number(matchedCombo.installationDurationMinutes)
        : unitInstall > 0
        ? 60
        : 0;
    itemsDurationMinutes += unitDuration * qty;
  }

  const orderInstallCRC = Math.max(
    0,
    Math.round(
      (Number(order?.installationCostCRC) || 0) +
        (Number(order?.laborSubtotalCRC) || 0)
    )
  );
  const lpInstallCRC = lp && Number(lp.installationCostCRC) > 0 ? Math.round(lp.installationCostCRC) : 0;

  const installationPriceCRC = Math.max(lpInstallCRC, orderInstallCRC, itemsInstallCRC);

  const explicitLpHours =
    lp && typeof lp.estimatedInstallHours === "number" && lp.estimatedInstallHours > 0
      ? lp.estimatedInstallHours
      : null;
  const explicitDocsMins =
    typeof docs?.installationDurationMinutes === "number" && docs.installationDurationMinutes > 0
      ? Math.round(docs.installationDurationMinutes)
      : null;

  const estimatedMinutes =
    explicitLpHours !== null
      ? Math.round(explicitLpHours * 60)
      : explicitDocsMins !== null
      ? explicitDocsMins
      : itemsDurationMinutes;

  const estimatedHours = Math.round((estimatedMinutes / 60) * 10) / 10;

  return {
    installationPriceCRC,
    estimatedMinutes,
    estimatedHours,
    formattedHoursEs: formatEstimatedHours(estimatedMinutes, "es"),
    formattedHoursEn: formatEstimatedHours(estimatedMinutes, "en"),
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
    if (p?.id) prodMap.set(String(p.id), p);
    if (p?.sku) prodMap.set(String(p.sku), p);
    if (p?.slug) prodMap.set(String(p.slug), p);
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
    const rawId = String(it?.id || "").split("__")[0];
    const matched =
      prodMap.get(rawId) ||
      (it?.sku ? prodMap.get(String(it.sku)) : undefined) ||
      (it?.slug ? prodMap.get(String(it.slug)) : undefined);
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
      const itemInstallIncluded = matched.isInstallationIncluded ? Math.max(0, Number(matched.installationPriceCRC) || 0) : 0;
      const derivedProfit = Math.max(0, netSaleWithoutIva - unitBaseCost - itemInstallIncluded);
      catalogProfitCRC += (matched.profitCRC > 0 ? Math.min(derivedProfit || live.effectiveProfitCRC, live.effectiveProfitCRC) : derivedProfit) * qty;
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

  const lp = extractLastPayment(order);
  const grossClientTotalCRC =
    overrides?.totalCRC !== undefined
      ? Math.max(0, Math.round(overrides.totalCRC))
      : lp
      ? lp.grandTotalCRC
      : Math.max(0, Math.round(Number(order?.totalCRC) || 0));

  const includedIvaCRC = Math.max(0, Math.round(grossClientTotalCRC - grossClientTotalCRC / 1.13));
  const netRevenueWithoutIvaCRC = Math.max(0, grossClientTotalCRC - includedIvaCRC);
  const totalDirectCostCRC = piecesCostCRC + shippingCostCRC;

  // Base profit (assuming 13% IVA goes to Hacienda)
  const baseProfitCRC = Math.max(
    0,
    Math.round(netRevenueWithoutIvaCRC - totalDirectCostCRC)
  );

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
