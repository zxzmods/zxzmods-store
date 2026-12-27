import { prisma } from "@/lib/prisma";
import { computeItemDiscountLine } from "@/lib/itemDiscount";
import { parseComboItemLine } from "@/lib/comboItems";
import { resolveDualParameterConnection } from "@/lib/products";
import {
  parseOrderDocs,
  extractSplitPayment,
  extractLastPayment,
  computeSplitPaymentAmounts,
  computeLastPaymentAmounts,
} from "@/lib/splitPayment";

function normalizeKey(val: unknown): string {
  if (typeof val !== "string") return "";
  return val
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizeNameLoose(val: unknown): string {
  const base = normalizeKey(val);
  if (!base) return "";
  // Strip trailing parameter annotations like "[2 Personas]" or "(Color: Rojo)"
  return base
    .replace(/\s*\[[^\]]*\]\s*$/g, "")
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripVariantSuffix(rawId: unknown): string {
  if (typeof rawId !== "string") return "";
  const trimmed = rawId.trim();
  const idx = trimmed.indexOf("::");
  const noColon = idx > 0 ? trimmed.slice(0, idx) : trimmed;
  const doubleUnder = noColon.indexOf("__");
  return doubleUnder > 0 ? noColon.slice(0, doubleUnder) : noColon;
}

/**
 * Strictly returns true ONLY when an order is in COTIZACION status AND has no confirmed payment.
 * Once an order is paid or moves out of COTIZACION (e.g. PAYMENT_CONFIRMATION, NEED_TO_GET_ORDER, etc.),
 * prices stay permanently locked.
 */
export function isUnpaidQuotationOrder(order: any): boolean {
  if (!order) return false;
  if (normalizeKey(order.status) !== "cotizacion") return false;

  const docs = parseOrderDocs(order);
  const split = extractSplitPayment(order);
  if (split && (split.initial70Confirmed || split.remaining30Confirmed)) {
    return false;
  }

  const lp = extractLastPayment(order);
  if (lp && (lp.initialConfirmed || lp.finalConfirmed)) {
    return false;
  }

  if (docs?.installationPaymentConfirmed) return false;

  return true;
}

interface CatalogProductRow {
  id: string;
  sku: string;
  slug: string;
  nameEs: string;
  nameEn: string;
  priceCRC: number;
  installationPriceCRC: number;
  isInstallationIncluded: boolean;
  parametersJson: string | null;
}

interface CatalogComboRow {
  id: string;
  slug: string;
  titleEs: string;
  titleEn: string;
  priceCRC: number;
  installationPriceCRC: number;
  parametersJson: string | null;
  itemsJson: string | null;
}

interface CatalogPriceMaps {
  productsById: Map<string, CatalogProductRow>;
  productsBySku: Map<string, CatalogProductRow>;
  productsBySlug: Map<string, CatalogProductRow>;
  productsByName: Map<string, CatalogProductRow>;
  combosById: Map<string, CatalogComboRow>;
  combosBySlug: Map<string, CatalogComboRow>;
  combosByTitle: Map<string, CatalogComboRow>;
  allProducts: CatalogProductRow[];
  allCombos: CatalogComboRow[];
}

/**
 * Loads all Product & Combo pricing records in one lightweight query and indexes them
 * case-insensitively (and accent-insensitively) in JS.
 */
async function loadAllCatalogPriceMaps(): Promise<CatalogPriceMaps> {
  const maps: CatalogPriceMaps = {
    productsById: new Map(),
    productsBySku: new Map(),
    productsBySlug: new Map(),
    productsByName: new Map(),
    combosById: new Map(),
    combosBySlug: new Map(),
    combosByTitle: new Map(),
    allProducts: [],
    allCombos: [],
  };

  const [products, combos] = await Promise.all([
    prisma.product.findMany({
      select: {
        id: true,
        sku: true,
        slug: true,
        nameEs: true,
        nameEn: true,
        priceCRC: true,
        installationPriceCRC: true,
        isInstallationIncluded: true,
        parametersJson: true,
      },
    }),
    prisma.combo.findMany({
      select: {
        id: true,
        slug: true,
        titleEs: true,
        titleEn: true,
        priceCRC: true,
        installationPriceCRC: true,
        parametersJson: true,
        itemsJson: true,
      },
    }),
  ]);

  maps.allProducts = products;
  maps.allCombos = combos;

  for (const p of products) {
    maps.productsById.set(normalizeKey(p.id), p);
    if (p.sku) maps.productsBySku.set(normalizeKey(p.sku), p);
    if (p.slug) maps.productsBySlug.set(normalizeKey(p.slug), p);
    if (p.nameEs) {
      maps.productsByName.set(normalizeKey(p.nameEs), p);
      const loose = normalizeNameLoose(p.nameEs);
      if (loose) maps.productsByName.set(loose, p);
    }
    if (p.nameEn) {
      maps.productsByName.set(normalizeKey(p.nameEn), p);
      const loose = normalizeNameLoose(p.nameEn);
      if (loose) maps.productsByName.set(loose, p);
    }
  }

  for (const c of combos) {
    maps.combosById.set(normalizeKey(c.id), c);
    if (c.slug) maps.combosBySlug.set(normalizeKey(c.slug), c);
    if (c.titleEs) {
      maps.combosByTitle.set(normalizeKey(c.titleEs), c);
      const loose = normalizeNameLoose(c.titleEs);
      if (loose) maps.combosByTitle.set(loose, c);
    }
    if (c.titleEn) {
      maps.combosByTitle.set(normalizeKey(c.titleEn), c);
      const loose = normalizeNameLoose(c.titleEn);
      if (loose) maps.combosByTitle.set(loose, c);
    }
  }

  return maps;
}

/**
 * Collects all searchable parameter definitions for a product or combo,
 * including nested `choiceProductParameters` and inherited parameters from combo included products.
 */
function collectLiveParametersForEntity(
  matched:
    | { kind: "PRODUCT"; entity: CatalogProductRow }
    | { kind: "COMBO"; entity: CatalogComboRow },
  maps: CatalogPriceMaps
): { topLevelParams: any[]; allSearchableParams: any[] } {
  const topLevelParams: any[] = [];
  const allSearchableParams: any[] = [];

  const pushParamWithNested = (param: any) => {
    if (!param || typeof param !== "object") return;
    allSearchableParams.push(param);
    if (Array.isArray(param.options)) {
      for (const opt of param.options) {
        if (Array.isArray(opt?.choiceProductParameters)) {
          for (const sub of opt.choiceProductParameters) {
            if (sub && typeof sub === "object") {
              allSearchableParams.push(sub);
            }
          }
        }
      }
    }
  };

  if (typeof matched.entity.parametersJson === "string" && matched.entity.parametersJson.trim()) {
    try {
      const parsed = JSON.parse(matched.entity.parametersJson);
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          topLevelParams.push(p);
          pushParamWithNested(p);
        }
      }
    } catch {}
  }

  // For combos, also include parameters from included catalog products in `itemsJson`
  if (matched.kind === "COMBO" && matched.entity.itemsJson) {
    try {
      const compList = JSON.parse(matched.entity.itemsJson);
      if (Array.isArray(compList)) {
        for (const comp of compList) {
          let cp: CatalogProductRow | undefined;
          if (typeof comp === "object" && comp !== null) {
            cp =
              maps.productsById.get(normalizeKey(comp.id)) ||
              maps.productsBySku.get(normalizeKey(comp.sku)) ||
              maps.productsBySlug.get(normalizeKey(comp.slug));
          } else if (typeof comp === "string") {
            const parsedLine = parseComboItemLine(comp);
            if (parsedLine.sku) {
              cp = maps.productsBySku.get(normalizeKey(parsedLine.sku));
            }
          }
          if (cp?.parametersJson) {
            try {
              const pParams = JSON.parse(cp.parametersJson);
              if (Array.isArray(pParams)) {
                for (const pp of pParams) pushParamWithNested(pp);
              }
            } catch {}
          }
        }
      }
    } catch {}
  }

  return { topLevelParams, allSearchableParams };
}

/**
 * Refreshes `priceDeltaCRC` on `selectedParameters` from the live catalog `parametersJson`
 * (supporting both Backdoor `parameterName`/`optionLabel` and storefront `name`/`value`,
 * nested combo product choices, and dual-parameter `connections`).
 */
function refreshSelectedParameters(
  selectedParameters: any[] | undefined,
  matched:
    | { kind: "PRODUCT"; entity: CatalogProductRow }
    | { kind: "COMBO"; entity: CatalogComboRow },
  maps: CatalogPriceMaps
): { nextSelectedParameters: any[] | undefined; deltaSum: number; paramsChanged: boolean } {
  if (!Array.isArray(selectedParameters) || selectedParameters.length === 0) {
    return { nextSelectedParameters: selectedParameters, deltaSum: 0, paramsChanged: false };
  }

  const { topLevelParams, allSearchableParams } = collectLiveParametersForEntity(matched, maps);

  let paramsChanged = false;
  let deltaSum = 0;
  const matchedSelectionMap: Record<string, string> = {};

  const nextSelected = selectedParameters.map((sp) => {
    const oldDelta = Number(sp?.priceDeltaCRC) || 0;
    let resolvedDelta = oldDelta;

    if (allSearchableParams.length > 0 && sp && typeof sp === "object") {
      const spParamId = normalizeKey(sp.parameterId);
      const spParamName = normalizeKey(sp.parameterName || sp.name);
      // Strip inherited product prefix like "Product Name — Param Name"
      const spParamNameTail = spParamName.includes("—")
        ? normalizeKey(spParamName.split("—").pop())
        : spParamName;
      const spOptId = normalizeKey(sp.optionId);
      const spOptLabel = normalizeKey(sp.optionLabel || sp.value);

      const matchedParam = allSearchableParams.find((lp) => {
        const lpId = normalizeKey(lp?.id);
        const lpEs = normalizeKey(lp?.nameEs);
        const lpEn = normalizeKey(lp?.nameEn);
        const lpName = normalizeKey(lp?.name);
        return (
          (spParamId && lpId === spParamId) ||
          (spParamName &&
            (lpEs === spParamName || lpEn === spParamName || lpName === spParamName)) ||
          (spParamNameTail &&
            (lpEs === spParamNameTail || lpEn === spParamNameTail || lpName === spParamNameTail))
        );
      });

      if (matchedParam && Array.isArray(matchedParam.options)) {
        const matchedOpt = matchedParam.options.find((opt: any) => {
          const oId = normalizeKey(opt?.id);
          const oEs = normalizeKey(opt?.labelEs);
          const oEn = normalizeKey(opt?.labelEn);
          const oLabel = normalizeKey(opt?.label);
          return (
            (spOptId && oId === spOptId) ||
            (spOptLabel && (oEs === spOptLabel || oEn === spOptLabel || oLabel === spOptLabel))
          );
        });
        if (matchedOpt) {
          resolvedDelta = Math.round(Number(matchedOpt.priceDeltaCRC) || 0);
          if (matchedParam.id && matchedOpt.id) {
            matchedSelectionMap[matchedParam.id] = matchedOpt.id;
          }
        }
      }
    }

    if (resolvedDelta !== oldDelta) {
      paramsChanged = true;
    }
    deltaSum += resolvedDelta;
    return resolvedDelta !== oldDelta ? { ...sp, priceDeltaCRC: resolvedDelta } : sp;
  });

  // Check dual-parameter connection pricing override if applicable
  if (topLevelParams.length >= 2 && Object.keys(matchedSelectionMap).length >= 2) {
    try {
      const dualRes = resolveDualParameterConnection(topLevelParams, matchedSelectionMap);
      if (dualRes.connection && typeof dualRes.effectivePriceDeltaCRC === "number") {
        const dualDelta = Math.round(dualRes.effectivePriceDeltaCRC);
        if (dualDelta !== deltaSum) {
          deltaSum = dualDelta;
          paramsChanged = true;
        }
      }
    } catch {}
  }

  return { nextSelectedParameters: nextSelected, deltaSum, paramsChanged };
}

function matchCatalogEntity(
  it: any,
  maps: CatalogPriceMaps
): { kind: "PRODUCT"; entity: CatalogProductRow } | { kind: "COMBO"; entity: CatalogComboRow } | null {
  const typeUpper = String(it.type || "").trim().toUpperCase();
  if (typeUpper === "CUSTOM") return null;

  const baseIdKey = normalizeKey(stripVariantSuffix(it.id));
  const prodIdKey = normalizeKey(stripVariantSuffix(it.productId));
  const cmbIdKey = normalizeKey(stripVariantSuffix(it.comboId));
  const rawSku = typeof it.sku === "string" ? it.sku.replace(/^#/, "") : "";
  const skuKey = normalizeKey(rawSku);
  const slugKey = normalizeKey(it.slug);
  const nameEsKey = normalizeKey(it.nameEs || it.titleEs);
  const nameEnKey = normalizeKey(it.nameEn || it.titleEn);
  const genericNameKey = normalizeKey(it.title || it.name);
  const looseNameKey = normalizeNameLoose(it.nameEs || it.titleEs || it.title || it.name);

  const isExplicitCombo =
    typeUpper === "COMBO" ||
    typeUpper === "PACKAGE" ||
    skuKey.startsWith("combo-") ||
    skuKey.startsWith("combo_") ||
    baseIdKey.startsWith("combo-") ||
    baseIdKey.startsWith("combo_");

  const findCombo = (): CatalogComboRow | undefined => {
    const cleanId = baseIdKey.replace(/^combo[-_]/, "");
    const cleanSku = skuKey.replace(/^combo[-_]/, "");
    const direct =
      (cmbIdKey ? maps.combosById.get(cmbIdKey) : undefined) ||
      (cleanId ? maps.combosById.get(cleanId) : undefined) ||
      (baseIdKey ? maps.combosById.get(baseIdKey) : undefined) ||
      (slugKey ? maps.combosBySlug.get(slugKey) : undefined) ||
      (cleanId ? maps.combosBySlug.get(cleanId) : undefined) ||
      (skuKey ? maps.combosBySlug.get(skuKey) : undefined) ||
      (cleanSku ? maps.combosBySlug.get(cleanSku) : undefined) ||
      (nameEsKey ? maps.combosByTitle.get(nameEsKey) : undefined) ||
      (nameEnKey ? maps.combosByTitle.get(nameEnKey) : undefined) ||
      (genericNameKey ? maps.combosByTitle.get(genericNameKey) : undefined) ||
      (looseNameKey ? maps.combosByTitle.get(looseNameKey) : undefined);

    if (direct) return direct;

    // Prefix fallback for cart combo IDs with appended uniqueProductSummary: "combo-<cuid>-<summary>"
    if (cleanId && cleanId.length >= 12) {
      const byPrefix = maps.allCombos.find((c) => {
        const cid = normalizeKey(c.id);
        const cslug = normalizeKey(c.slug);
        return (
          (cid.length >= 10 && cleanId.startsWith(`${cid}-`)) ||
          (cslug.length >= 4 && cleanId.startsWith(`${cslug}-`))
        );
      });
      if (byPrefix) return byPrefix;
    }

    return undefined;
  };

  const findProduct = (): CatalogProductRow | undefined => {
    const direct =
      (prodIdKey ? maps.productsById.get(prodIdKey) : undefined) ||
      (baseIdKey ? maps.productsById.get(baseIdKey) : undefined) ||
      (skuKey ? maps.productsBySku.get(skuKey) : undefined) ||
      (slugKey ? maps.productsBySlug.get(slugKey) : undefined) ||
      (baseIdKey ? maps.productsBySku.get(baseIdKey) : undefined) ||
      (baseIdKey ? maps.productsBySlug.get(baseIdKey) : undefined) ||
      (skuKey ? maps.productsBySlug.get(skuKey) : undefined) ||
      (nameEsKey ? maps.productsByName.get(nameEsKey) : undefined) ||
      (nameEnKey ? maps.productsByName.get(nameEnKey) : undefined) ||
      (genericNameKey ? maps.productsByName.get(genericNameKey) : undefined) ||
      (looseNameKey ? maps.productsByName.get(looseNameKey) : undefined);

    if (direct) return direct;

    // Prefix fallback for product IDs with appended variant suffix using "-"
    if (baseIdKey && baseIdKey.length >= 12) {
      const byPrefix = maps.allProducts.find((p) => {
        const pid = normalizeKey(p.id);
        return pid.length >= 10 && baseIdKey.startsWith(`${pid}-`);
      });
      if (byPrefix) return byPrefix;
    }

    return undefined;
  };

  if (isExplicitCombo) {
    const c = findCombo();
    if (c) return { kind: "COMBO", entity: c };
    const p = findProduct();
    if (p) return { kind: "PRODUCT", entity: p };
    return null;
  }

  const p = findProduct();
  if (p) return { kind: "PRODUCT", entity: p };
  const c = findCombo();
  if (c) return { kind: "COMBO", entity: c };
  return null;
}

function recomputeOrderIfChanged(order: any, maps: CatalogPriceMaps): {
  changed: boolean;
  updatePayload?: {
    itemsJson: string;
    partsSubtotalCRC: number;
    discountCRC: number;
    totalCRC: number;
    serviceDocumentsJson?: string;
  };
  updatedItems?: any[];
} {
  let rawItems: any[] = [];
  if (Array.isArray(order.items)) {
    rawItems = order.items;
  } else if (typeof order.itemsJson === "string" && order.itemsJson.trim()) {
    try {
      const parsed = JSON.parse(order.itemsJson);
      if (Array.isArray(parsed)) rawItems = parsed;
    } catch {}
  }

  if (rawItems.length === 0) return { changed: false };

  let anyItemChanged = false;
  let newPartsSubtotalCRC = 0;

  const updatedItems = rawItems.map((it) => {
    if (!it || typeof it !== "object") return it;
    const qty = Math.max(1, Math.round(Number(it.quantity) || 1));

    const matched = matchCatalogEntity(it, maps);
    if (!matched || matched.entity.priceCRC <= 0) {
      const curUnit = Math.max(0, Math.round(Number(it.priceCRC ?? it.unitPriceCRC ?? 0) || 0));
      newPartsSubtotalCRC += curUnit * qty;
      return it;
    }

    const liveCatalogBaseCRC = Math.round(matched.entity.priceCRC);

    // Refresh any selected parameter price deltas against live catalog parametersJson
    const { nextSelectedParameters, deltaSum, paramsChanged } = refreshSelectedParameters(
      it.selectedParameters,
      matched,
      maps
    );
    if (paramsChanged) {
      anyItemChanged = true;
    }

    const nextBaseUnitCRC = Math.max(0, Math.round(liveCatalogBaseCRC + deltaSum));

    // Preserve any per-item staff discount on top of the updated live price
    const calc = computeItemDiscountLine(
      nextBaseUnitCRC,
      qty,
      it.discountType || "NONE",
      Number(it.discountValue) || 0
    );

    const prevPrice = Math.round(Number(it.priceCRC ?? it.unitPriceCRC ?? 0) || 0);
    const prevOrig = Math.round(Number(it.originalUnitPriceCRC ?? prevPrice) || 0);

    if (
      prevPrice !== calc.effectiveUnitPriceCRC ||
      prevOrig !== calc.originalUnitPriceCRC ||
      (it.basePriceCRC !== undefined &&
        Math.round(Number(it.basePriceCRC) || 0) !== liveCatalogBaseCRC)
    ) {
      anyItemChanged = true;
    }

    newPartsSubtotalCRC += calc.lineSubtotalCRC;

    return {
      ...it,
      ...(nextSelectedParameters !== undefined
        ? { selectedParameters: nextSelectedParameters }
        : {}),
      basePriceCRC: liveCatalogBaseCRC,
      originalUnitPriceCRC: calc.originalUnitPriceCRC,
      priceCRC: calc.effectiveUnitPriceCRC,
      unitPriceCRC: calc.effectiveUnitPriceCRC,
      discountType: calc.discountType,
      discountValue: calc.discountValue,
      itemDiscountCRC: calc.itemDiscountCRC,
    };
  });

  // Also check if order-level partsSubtotalCRC / totalCRC is already out of sync
  const dType = String(order.discountType || "NONE").toUpperCase();
  const dVal = Math.max(0, Number(order.discountValue) || 0);
  let newDiscountCRC = 0;
  if (dType === "PERCENTAGE" && dVal > 0) {
    newDiscountCRC = Math.max(0, Math.round((newPartsSubtotalCRC * Math.min(100, dVal)) / 100));
  } else if (dType === "FIXED" && dVal > 0) {
    newDiscountCRC = Math.min(newPartsSubtotalCRC, Math.round(dVal));
  }

  const netPartsCRC = Math.max(0, newPartsSubtotalCRC - newDiscountCRC);
  const laborSub = Math.max(0, Math.round(Number(order.laborSubtotalCRC) || 0));
  const shipCost = Math.max(0, Math.round(Number(order.shippingCostCRC) || 0));
  const pickupCost = Math.max(0, Math.round(Number(order.pickupCostCRC) || 0));
  const newTotalCRC = Math.max(0, netPartsCRC + laborSub + shipCost + pickupCost);

  const prevTotalCRC = Math.round(Number(order.totalCRC) || 0);
  const prevPartsSubCRC = Math.round(Number(order.partsSubtotalCRC) || 0);

  // Self-heal any stale false payment-confirmed flags on unpaid COTIZACION orders (e.g. COT-877321)
  const docs = parseOrderDocs(order);
  const hasOrderProof = Boolean(order.paymentProofUrl && String(order.paymentProofUrl).trim().length > 0);
  const hasStaleQuotePaymentFlag = Boolean(
    !hasOrderProof &&
      (docs?.lastPayment?.initialConfirmed === true ||
        docs?.lastPayment?.finalConfirmed === true ||
        docs?.splitPayment?.initial70Confirmed === true ||
        docs?.splitPayment?.remaining30Confirmed === true ||
        docs?.installationPaymentConfirmed === true)
  );

  if (
    !anyItemChanged &&
    !hasStaleQuotePaymentFlag &&
    prevTotalCRC === newTotalCRC &&
    prevPartsSubCRC === newPartsSubtotalCRC
  ) {
    return { changed: false };
  }

  // Synchronize Split 70/30 or Last Payment amounts inside serviceDocumentsJson if configured
  let nextDocsJson: string | undefined = undefined;
  if (docs && typeof docs === "object" && Object.keys(docs).length > 0) {
    let docsMutated = false;
    const nextDocs = { ...docs };

    if (!hasOrderProof && nextDocs.installationPaymentConfirmed === true) {
      nextDocs.installationPaymentConfirmed = false;
      nextDocs.installationPaymentConfirmedAt = null;
      nextDocs.installationPaymentConfirmedBy = null;
      docsMutated = true;
    }

    if (nextDocs.splitPayment && nextDocs.paymentPlan === "SPLIT_70_30") {
      const splitCalc = computeSplitPaymentAmounts(newTotalCRC);
      nextDocs.splitPayment = {
        ...nextDocs.splitPayment,
        totalOrderCRC: splitCalc.totalOrderCRC,
        initial70AmountCRC: splitCalc.initial70AmountCRC,
        remaining30AmountCRC: splitCalc.remaining30AmountCRC,
        ...(!hasOrderProof
          ? {
              initial70Confirmed: false,
              initial70ConfirmedAt: null,
              initial70ConfirmedBy: null,
              remaining30Confirmed: false,
              remaining30ConfirmedAt: null,
              remaining30ConfirmedBy: null,
            }
          : {}),
      };
      docsMutated = true;
    }

    if (nextDocs.lastPayment && nextDocs.paymentPlan === "LAST_PAYMENT") {
      const lp = nextDocs.lastPayment;
      const lpCalc = computeLastPaymentAmounts({
        partsNetCRC: netPartsCRC,
        installationCostCRC: Math.max(0, Math.round(Number(lp.installationCostCRC) || 0)),
        serviceCostCRC: Math.max(
          0,
          Math.round(Number(lp.serviceCostCRC) || shipCost + pickupCost)
        ),
        initialMode: lp.initialMode || "AMOUNT",
        initialInputValue: Number(lp.initialInputValue) || 0,
      });
      nextDocs.lastPayment = {
        ...lp,
        ...lpCalc,
        ...(!hasOrderProof
          ? {
              initialConfirmed: false,
              initialConfirmedAt: null,
              initialConfirmedBy: null,
              finalConfirmed: false,
              finalConfirmedAt: null,
              finalConfirmedBy: null,
            }
          : {}),
      };
      docsMutated = true;
    }

    if (docsMutated) {
      nextDocsJson = JSON.stringify(nextDocs);
    }
  }

  return {
    changed: true,
    updatedItems,
    updatePayload: {
      itemsJson: JSON.stringify(updatedItems),
      partsSubtotalCRC: newPartsSubtotalCRC,
      discountCRC: newDiscountCRC,
      totalCRC: newTotalCRC,
      ...(nextDocsJson !== undefined ? { serviceDocumentsJson: nextDocsJson } : {}),
    },
  };
}

/**
 * Syncs prices for a given list of orders (read-time self-healing).
 * ONLY touches unpaid COTIZACION orders; paid or non-quotation orders are returned untouched.
 */
export async function syncUnpaidQuotationPricesForOrders<T extends Record<string, any>>(
  orders: T[]
): Promise<T[]> {
  if (!Array.isArray(orders) || orders.length === 0) return orders;

  const eligibleIndices: number[] = [];
  orders.forEach((order, idx) => {
    if (isUnpaidQuotationOrder(order)) {
      eligibleIndices.push(idx);
    }
  });

  if (eligibleIndices.length === 0) return orders;

  try {
    const maps = await loadAllCatalogPriceMaps();
    const result = [...orders];
    const dbUpdates: Promise<unknown>[] = [];

    for (const idx of eligibleIndices) {
      const order = orders[idx];
      const check = recomputeOrderIfChanged(order, maps);
      if (!check.changed || !check.updatePayload) continue;

      result[idx] = {
        ...order,
        partsSubtotalCRC: check.updatePayload.partsSubtotalCRC,
        discountCRC: check.updatePayload.discountCRC,
        totalCRC: check.updatePayload.totalCRC,
        ...(typeof order.itemsJson === "string"
          ? { itemsJson: check.updatePayload.itemsJson }
          : {}),
        ...(Array.isArray(order.items) && check.updatedItems
          ? { items: check.updatedItems }
          : {}),
        ...(check.updatePayload.serviceDocumentsJson !== undefined
          ? { serviceDocumentsJson: check.updatePayload.serviceDocumentsJson }
          : {}),
      };

      if (order.id) {
        dbUpdates.push(
          prisma.order
            .update({
              where: { id: order.id },
              data: check.updatePayload,
            })
            .catch((err) => {
              console.error(
                `[syncUnpaidQuotationPrices] DB update failed for order ${order.id}:`,
                err
              );
            })
        );
      }
    }

    if (dbUpdates.length > 0) {
      await Promise.all(dbUpdates);
    }

    return result;
  } catch (err) {
    console.error("[syncUnpaidQuotationPricesForOrders] Failed:", err);
    return orders;
  }
}

/**
 * Write-time sync: Called whenever a Product or Combo is updated in the Backdoor.
 * Scans all unpaid COTIZACION orders in DB and updates any affected quotation.
 */
export async function syncAllUnpaidQuotationsInDb(): Promise<number> {
  try {
    const quotations = await prisma.order.findMany({
      where: {
        status: {
          in: ["COTIZACION", "cotizacion", "Cotizacion", "COTIZACIÓN", "Cotización"],
        },
      },
    });

    const unpaidQuotations = quotations.filter((q) => isUnpaidQuotationOrder(q));
    if (unpaidQuotations.length === 0) return 0;

    const maps = await loadAllCatalogPriceMaps();
    let updatedCount = 0;

    await Promise.all(
      unpaidQuotations.map(async (q) => {
        const check = recomputeOrderIfChanged(q, maps);
        if (!check.changed || !check.updatePayload) return;
        await prisma.order.update({
          where: { id: q.id },
          data: check.updatePayload,
        });
        updatedCount += 1;
      })
    );

    return updatedCount;
  } catch (err) {
    console.error("[syncAllUnpaidQuotationsInDb] Failed:", err);
    return 0;
  }
}
