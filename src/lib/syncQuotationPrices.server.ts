import { prisma } from "@/lib/prisma";
import { computeItemDiscountLine } from "@/lib/itemDiscount";
import {
  parseOrderDocs,
  extractSplitPayment,
  extractLastPayment,
  computeSplitPaymentAmounts,
  computeLastPaymentAmounts,
} from "@/lib/splitPayment";

function normalizeKey(val: unknown): string {
  return typeof val === "string" ? val.trim().toLowerCase() : "";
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
 * Strictly returns true ONLY when an order is in COTIZACION status AND completely unpaid
 * (no payment proof uploaded, no confirmed initial/split/final payment).
 */
export function isUnpaidQuotationOrder(order: any): boolean {
  if (!order) return false;
  if (String(order.status || "").toUpperCase() !== "COTIZACION") return false;
  if (order.paymentProofUrl && String(order.paymentProofUrl).trim()) return false;
  if (order.installationPaymentProofUrl && String(order.installationPaymentProofUrl).trim()) {
    return false;
  }
  if (order.servicePaymentProofUrl && String(order.servicePaymentProofUrl).trim()) {
    return false;
  }

  const docs = parseOrderDocs(order);
  const split = extractSplitPayment(order);
  if (
    split &&
    (split.initial70Confirmed || split.remaining30Confirmed || Boolean(split.remaining30ProofUrl))
  ) {
    return false;
  }

  const lp = extractLastPayment(order);
  if (
    lp &&
    (lp.initialConfirmed || lp.finalConfirmed || Boolean(lp.finalProofUrl))
  ) {
    return false;
  }

  if (docs?.installationPaymentConfirmed) return false;

  return true;
}

interface CatalogPriceMaps {
  productsById: Map<string, { id: string; sku: string; slug: string; priceCRC: number; installationPriceCRC: number; isInstallationIncluded: boolean }>;
  productsBySku: Map<string, { id: string; sku: string; slug: string; priceCRC: number; installationPriceCRC: number; isInstallationIncluded: boolean }>;
  productsBySlug: Map<string, { id: string; sku: string; slug: string; priceCRC: number; installationPriceCRC: number; isInstallationIncluded: boolean }>;
  combosById: Map<string, { id: string; slug: string; priceCRC: number; installationPriceCRC: number }>;
  combosBySlug: Map<string, { id: string; slug: string; priceCRC: number; installationPriceCRC: number }>;
}

async function loadCatalogPriceMaps(itemsList: any[]): Promise<CatalogPriceMaps> {
  const maps: CatalogPriceMaps = {
    productsById: new Map(),
    productsBySku: new Map(),
    productsBySlug: new Map(),
    combosById: new Map(),
    combosBySlug: new Map(),
  };

  if (itemsList.length === 0) return maps;

  const prodIds = new Set<string>();
  const prodSkus = new Set<string>();
  const prodSlugs = new Set<string>();
  const comboIds = new Set<string>();
  const comboSlugs = new Set<string>();

  for (const it of itemsList) {
    if (!it || typeof it !== "object") continue;
    const typeUpper = String(it.type || "").toUpperCase();
    if (typeUpper === "CUSTOM") continue;

    const baseId = stripVariantSuffix(it.id);
    const prodId = stripVariantSuffix(it.productId);
    const cmbId = stripVariantSuffix(it.comboId);
    const sku = typeof it.sku === "string" ? it.sku.trim() : "";
    const slug = typeof it.slug === "string" ? it.slug.trim() : "";

    if (typeUpper === "COMBO" || typeUpper === "PACKAGE" || sku.toLowerCase().startsWith("combo-")) {
      const cleanComboId = baseId.replace(/^combo-/i, "");
      if (cmbId) comboIds.add(cmbId);
      if (cleanComboId) comboIds.add(cleanComboId);
      if (baseId) comboIds.add(baseId);
      if (slug) comboSlugs.add(slug);
      if (sku) comboSlugs.add(sku);
    } else {
      if (prodId) prodIds.add(prodId);
      if (baseId) prodIds.add(baseId);
      if (sku) prodSkus.add(sku);
      if (slug) prodSlugs.add(slug);
      if (baseId) comboIds.add(baseId.replace(/^combo-/i, ""));
      if (slug) comboSlugs.add(slug);
    }
  }

  const productOr: any[] = [];
  if (prodIds.size > 0) productOr.push({ id: { in: Array.from(prodIds) } });
  if (prodSkus.size > 0) productOr.push({ sku: { in: Array.from(prodSkus) } });
  if (prodSlugs.size > 0) productOr.push({ slug: { in: Array.from(prodSlugs) } });

  const comboOr: any[] = [];
  if (comboIds.size > 0) comboOr.push({ id: { in: Array.from(comboIds) } });
  if (comboSlugs.size > 0) comboOr.push({ slug: { in: Array.from(comboSlugs) } });

  const [products, combos] = await Promise.all([
    productOr.length > 0
      ? prisma.product.findMany({
          where: { OR: productOr },
          select: {
            id: true,
            sku: true,
            slug: true,
            priceCRC: true,
            installationPriceCRC: true,
            isInstallationIncluded: true,
          },
        })
      : Promise.resolve([]),
    comboOr.length > 0
      ? prisma.combo.findMany({
          where: { OR: comboOr },
          select: {
            id: true,
            slug: true,
            priceCRC: true,
            installationPriceCRC: true,
          },
        })
      : Promise.resolve([]),
  ]);

  for (const p of products) {
    maps.productsById.set(p.id, p);
    if (p.sku) maps.productsBySku.set(normalizeKey(p.sku), p);
    if (p.slug) maps.productsBySlug.set(normalizeKey(p.slug), p);
  }
  for (const c of combos) {
    maps.combosById.set(c.id, c);
    if (c.slug) maps.combosBySlug.set(normalizeKey(c.slug), c);
  }

  return maps;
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
    const typeUpper = String(it.type || "").toUpperCase();

    if (typeUpper === "CUSTOM") {
      const curUnit = Math.max(0, Math.round(Number(it.priceCRC ?? it.unitPriceCRC ?? 0) || 0));
      newPartsSubtotalCRC += curUnit * qty;
      return it;
    }

    const baseId = stripVariantSuffix(it.id);
    const prodId = stripVariantSuffix(it.productId);
    const cmbId = stripVariantSuffix(it.comboId);
    const skuKey = normalizeKey(it.sku);
    const slugKey = normalizeKey(it.slug);

    const isCombo =
      typeUpper === "COMBO" || typeUpper === "PACKAGE" || skuKey.startsWith("combo-");

    let liveCatalogBaseCRC: number | null = null;
    if (isCombo) {
      const cleanId = baseId.replace(/^combo-/i, "");
      const matchedCombo =
        (cmbId ? maps.combosById.get(cmbId) : undefined) ||
        (cleanId ? maps.combosById.get(cleanId) : undefined) ||
        (baseId ? maps.combosById.get(baseId) : undefined) ||
        (slugKey ? maps.combosBySlug.get(slugKey) : undefined) ||
        (skuKey ? maps.combosBySlug.get(skuKey) : undefined);
      if (matchedCombo && matchedCombo.priceCRC > 0) {
        liveCatalogBaseCRC = Math.round(matchedCombo.priceCRC);
      }
    } else {
      const matchedProd =
        (prodId ? maps.productsById.get(prodId) : undefined) ||
        (baseId ? maps.productsById.get(baseId) : undefined) ||
        (skuKey ? maps.productsBySku.get(skuKey) : undefined) ||
        (slugKey ? maps.productsBySlug.get(slugKey) : undefined);
      if (matchedProd && matchedProd.priceCRC > 0) {
        liveCatalogBaseCRC = Math.round(matchedProd.priceCRC);
      } else {
        const cleanId = baseId.replace(/^combo-/i, "");
        const fallbackCombo =
          (cleanId ? maps.combosById.get(cleanId) : undefined) ||
          (slugKey ? maps.combosBySlug.get(slugKey) : undefined);
        if (fallbackCombo && fallbackCombo.priceCRC > 0) {
          liveCatalogBaseCRC = Math.round(fallbackCombo.priceCRC);
        }
      }
    }

    if (liveCatalogBaseCRC === null) {
      const curUnit = Math.max(0, Math.round(Number(it.priceCRC ?? it.unitPriceCRC ?? 0) || 0));
      newPartsSubtotalCRC += curUnit * qty;
      return it;
    }

    // Preserve any selected parameter price deltas
    const paramDeltaSum = Array.isArray(it.selectedParameters)
      ? it.selectedParameters.reduce(
          (acc: number, p: any) => acc + (Number(p?.priceDeltaCRC) || 0),
          0
        )
      : 0;
    const nextBaseUnitCRC = Math.max(0, Math.round(liveCatalogBaseCRC + paramDeltaSum));

    // Preserve any per-item staff discount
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
      (it.basePriceCRC !== undefined && Math.round(Number(it.basePriceCRC) || 0) !== liveCatalogBaseCRC)
    ) {
      anyItemChanged = true;
    }

    newPartsSubtotalCRC += calc.lineSubtotalCRC;

    return {
      ...it,
      basePriceCRC: liveCatalogBaseCRC,
      originalUnitPriceCRC: calc.originalUnitPriceCRC,
      priceCRC: calc.effectiveUnitPriceCRC,
      unitPriceCRC: calc.effectiveUnitPriceCRC,
      discountType: calc.discountType,
      discountValue: calc.discountValue,
      itemDiscountCRC: calc.itemDiscountCRC,
    };
  });

  if (!anyItemChanged) {
    return { changed: false };
  }

  // Recompute order-level discount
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

  // Also synchronize Split 70/30 or Last Payment amounts inside serviceDocumentsJson if configured
  let nextDocsJson: string | undefined = undefined;
  const docs = parseOrderDocs(order);
  if (docs && typeof docs === "object" && Object.keys(docs).length > 0) {
    let docsMutated = false;
    const nextDocs = { ...docs };

    if (nextDocs.splitPayment && nextDocs.paymentPlan === "SPLIT_70_30") {
      const splitCalc = computeSplitPaymentAmounts(newTotalCRC);
      nextDocs.splitPayment = {
        ...nextDocs.splitPayment,
        totalOrderCRC: splitCalc.totalOrderCRC,
        initial70AmountCRC: splitCalc.initial70AmountCRC,
        remaining30AmountCRC: splitCalc.remaining30AmountCRC,
      };
      docsMutated = true;
    }

    if (nextDocs.lastPayment && nextDocs.paymentPlan === "LAST_PAYMENT") {
      const lp = nextDocs.lastPayment;
      const lpCalc = computeLastPaymentAmounts({
        partsNetCRC: netPartsCRC,
        installationCostCRC: Math.max(0, Math.round(Number(lp.installationCostCRC) || 0)),
        serviceCostCRC: Math.max(0, Math.round(Number(lp.serviceCostCRC) || shipCost + pickupCost)),
        initialMode: lp.initialMode || "AMOUNT",
        initialInputValue: Number(lp.initialInputValue) || 0,
      });
      nextDocs.lastPayment = {
        ...lp,
        ...lpCalc,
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
  const allItems: any[] = [];

  orders.forEach((order, idx) => {
    if (!isUnpaidQuotationOrder(order)) return;
    eligibleIndices.push(idx);
    if (Array.isArray(order.items)) {
      allItems.push(...order.items);
    } else if (typeof order.itemsJson === "string" && order.itemsJson.trim()) {
      try {
        const parsed = JSON.parse(order.itemsJson);
        if (Array.isArray(parsed)) allItems.push(...parsed);
      } catch {}
    }
  });

  if (eligibleIndices.length === 0 || allItems.length === 0) return orders;

  try {
    const maps = await loadCatalogPriceMaps(allItems);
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
              console.error(`[syncUnpaidQuotationPrices] DB update failed for order ${order.id}:`, err);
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
 * Write-time sync: Called whenever a Product or Combo price is updated in the Backdoor
 * (manual edit or price-increase/price-decrease approval).
 * Scans all unpaid COTIZACION orders in DB and updates any affected quotation immediately.
 */
export async function syncAllUnpaidQuotationsInDb(): Promise<number> {
  try {
    const quotations = await prisma.order.findMany({
      where: {
        status: "COTIZACION",
        paymentProofUrl: null,
      },
    });

    const unpaidQuotations = quotations.filter((q) => isUnpaidQuotationOrder(q));
    if (unpaidQuotations.length === 0) return 0;

    const allItems: any[] = [];
    for (const q of unpaidQuotations) {
      try {
        const parsed = JSON.parse(q.itemsJson || "[]");
        if (Array.isArray(parsed)) allItems.push(...parsed);
      } catch {}
    }
    if (allItems.length === 0) return 0;

    const maps = await loadCatalogPriceMaps(allItems);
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
