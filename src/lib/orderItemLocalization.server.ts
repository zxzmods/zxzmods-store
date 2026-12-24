import { prisma } from "@/lib/prisma";

interface RawOrderItem {
  id?: string | null;
  productId?: string | null;
  comboId?: string | null;
  sku?: string | null;
  slug?: string | null;
  type?: string | null;
  name?: string | null;
  title?: string | null;
  nameEs?: string | null;
  nameEn?: string | null;
  titleEs?: string | null;
  titleEn?: string | null;
  [key: string]: unknown;
}

interface LookupMaps {
  productsById: Map<string, { nameEs: string; nameEn: string; sku: string; slug: string }>;
  productsBySku: Map<string, { nameEs: string; nameEn: string; sku: string; slug: string }>;
  productsBySlug: Map<string, { nameEs: string; nameEn: string; sku: string; slug: string }>;
  combosById: Map<string, { titleEs: string; titleEn: string; slug: string }>;
  combosBySlug: Map<string, { titleEs: string; titleEn: string; slug: string }>;
}

function normalizeKey(val?: string | null): string {
  return typeof val === "string" ? val.trim().toLowerCase() : "";
}

function stripVariantSuffix(rawId?: string | null): string {
  if (typeof rawId !== "string") return "";
  const trimmed = rawId.trim();
  // Cart/order IDs sometimes append "::variant" or "__param" suffixes
  const idx = trimmed.indexOf("::");
  return idx > 0 ? trimmed.slice(0, idx) : trimmed;
}

function collectCandidateRefs(items: RawOrderItem[]) {
  const productIds = new Set<string>();
  const productSkus = new Set<string>();
  const productSlugs = new Set<string>();
  const comboIds = new Set<string>();
  const comboSlugs = new Set<string>();

  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const hasBothNames =
      Boolean((item.nameEs || item.titleEs)?.toString().trim()) &&
      Boolean((item.nameEn || item.titleEn)?.toString().trim());
    if (hasBothNames) continue;

    const itemType = String(item.type || "").toUpperCase();
    const baseId = stripVariantSuffix(item.id);
    const prodId = stripVariantSuffix(item.productId);
    const cmbId = stripVariantSuffix(item.comboId);
    const sku = typeof item.sku === "string" ? item.sku.trim() : "";
    const slug = typeof item.slug === "string" ? item.slug.trim() : "";

    if (itemType === "COMBO" || itemType === "PACKAGE" || sku.toLowerCase().startsWith("combo-")) {
      if (cmbId) comboIds.add(cmbId);
      if (baseId) comboIds.add(baseId);
      if (slug) comboSlugs.add(slug);
      if (sku) comboSlugs.add(sku);
    } else {
      if (prodId) productIds.add(prodId);
      if (baseId) productIds.add(baseId);
      if (sku) productSkus.add(sku);
      if (slug) productSlugs.add(slug);
      // Fallback: some items omit `type: "COMBO"` so also allow combo lookup by id/slug
      if (baseId) comboIds.add(baseId);
      if (slug) comboSlugs.add(slug);
    }
  }

  return {
    productIds: Array.from(productIds),
    productSkus: Array.from(productSkus),
    productSlugs: Array.from(productSlugs),
    comboIds: Array.from(comboIds),
    comboSlugs: Array.from(comboSlugs),
  };
}

async function fetchLookupMaps(allItems: RawOrderItem[]): Promise<LookupMaps> {
  const maps: LookupMaps = {
    productsById: new Map(),
    productsBySku: new Map(),
    productsBySlug: new Map(),
    combosById: new Map(),
    combosBySlug: new Map(),
  };

  if (allItems.length === 0) return maps;

  const refs = collectCandidateRefs(allItems);
  const productOrClauses: Array<Record<string, unknown>> = [];
  if (refs.productIds.length > 0) productOrClauses.push({ id: { in: refs.productIds } });
  if (refs.productSkus.length > 0) productOrClauses.push({ sku: { in: refs.productSkus } });
  if (refs.productSlugs.length > 0) productOrClauses.push({ slug: { in: refs.productSlugs } });

  const comboOrClauses: Array<Record<string, unknown>> = [];
  if (refs.comboIds.length > 0) comboOrClauses.push({ id: { in: refs.comboIds } });
  if (refs.comboSlugs.length > 0) comboOrClauses.push({ slug: { in: refs.comboSlugs } });

  const [products, combos] = await Promise.all([
    productOrClauses.length > 0
      ? prisma.product.findMany({
          where: { OR: productOrClauses },
          select: { id: true, sku: true, slug: true, nameEs: true, nameEn: true },
        })
      : Promise.resolve([]),
    comboOrClauses.length > 0
      ? prisma.combo.findMany({
          where: { OR: comboOrClauses },
          select: { id: true, slug: true, titleEs: true, titleEn: true },
        })
      : Promise.resolve([]),
  ]);

  for (const p of products) {
    const entry = { nameEs: p.nameEs, nameEn: p.nameEn, sku: p.sku, slug: p.slug };
    maps.productsById.set(p.id, entry);
    if (p.sku) maps.productsBySku.set(normalizeKey(p.sku), entry);
    if (p.slug) maps.productsBySlug.set(normalizeKey(p.slug), entry);
  }

  for (const c of combos) {
    const entry = { titleEs: c.titleEs, titleEn: c.titleEn, slug: c.slug };
    maps.combosById.set(c.id, entry);
    if (c.slug) maps.combosBySlug.set(normalizeKey(c.slug), entry);
  }

  return maps;
}

function applyLocalizationToItem(item: RawOrderItem, maps: LookupMaps): RawOrderItem {
  if (!item || typeof item !== "object") return item;

  const existingEs = (item.nameEs || item.titleEs || "").toString().trim();
  const existingEn = (item.nameEn || item.titleEn || "").toString().trim();
  if (existingEs && existingEn) {
    return {
      ...item,
      nameEs: existingEs,
      nameEn: existingEn,
      titleEs: existingEs,
      titleEn: existingEn,
    };
  }

  const itemType = String(item.type || "").toUpperCase();
  const baseId = stripVariantSuffix(item.id);
  const prodId = stripVariantSuffix(item.productId);
  const cmbId = stripVariantSuffix(item.comboId);
  const skuKey = normalizeKey(item.sku);
  const slugKey = normalizeKey(item.slug);

  let matchedEs = existingEs;
  let matchedEn = existingEn;

  if (itemType === "COMBO" || itemType === "PACKAGE" || skuKey.startsWith("combo-")) {
    const combo =
      (cmbId ? maps.combosById.get(cmbId) : undefined) ||
      (baseId ? maps.combosById.get(baseId) : undefined) ||
      (slugKey ? maps.combosBySlug.get(slugKey) : undefined) ||
      (skuKey ? maps.combosBySlug.get(skuKey) : undefined);
    if (combo) {
      if (!matchedEs) matchedEs = combo.titleEs;
      if (!matchedEn) matchedEn = combo.titleEn;
    }
  } else {
    const prod =
      (prodId ? maps.productsById.get(prodId) : undefined) ||
      (baseId ? maps.productsById.get(baseId) : undefined) ||
      (skuKey ? maps.productsBySku.get(skuKey) : undefined) ||
      (slugKey ? maps.productsBySlug.get(slugKey) : undefined);
    if (prod) {
      if (!matchedEs) matchedEs = prod.nameEs;
      if (!matchedEn) matchedEn = prod.nameEn;
    } else {
      const combo =
        (baseId ? maps.combosById.get(baseId) : undefined) ||
        (slugKey ? maps.combosBySlug.get(slugKey) : undefined);
      if (combo) {
        if (!matchedEs) matchedEs = combo.titleEs;
        if (!matchedEn) matchedEn = combo.titleEn;
      }
    }
  }

  if (!matchedEs && !matchedEn) return item;

  const fallback = (item.title || item.name || "").toString().trim();
  const finalEs = matchedEs || fallback || matchedEn;
  const finalEn = matchedEn || fallback || matchedEs;

  return {
    ...item,
    nameEs: finalEs,
    nameEn: finalEn,
    titleEs: finalEs,
    titleEn: finalEn,
  };
}

/**
 * Batch-hydrates `nameEs`/`nameEn`/`titleEs`/`titleEn` on an array of order/cart items.
 */
export async function hydrateItemsWithLocalization<T extends RawOrderItem>(items: T[]): Promise<T[]> {
  if (!Array.isArray(items) || items.length === 0) return items;
  try {
    const maps = await fetchLookupMaps(items);
    return items.map((item) => applyLocalizationToItem(item, maps) as T);
  } catch (err) {
    console.error("[hydrateItemsWithLocalization] Failed:", err);
    return items;
  }
}

/**
 * Batch-hydrates `itemsJson` (and `items` if present) on a list of orders in ONE DB round-trip.
 */
export async function hydrateOrdersListLocalization<
  T extends { itemsJson?: string | null; items?: unknown[] }
>(orders: T[]): Promise<T[]> {
  if (!Array.isArray(orders) || orders.length === 0) return orders;

  const parsedPerOrder: Array<{ raw: RawOrderItem[] | null; fromJson: boolean }> = orders.map(
    (order) => {
      if (Array.isArray(order.items)) {
        return { raw: order.items as RawOrderItem[], fromJson: false };
      }
      if (typeof order.itemsJson === "string" && order.itemsJson.trim()) {
        try {
          const parsed = JSON.parse(order.itemsJson);
          if (Array.isArray(parsed)) {
            return { raw: parsed as RawOrderItem[], fromJson: true };
          }
        } catch {}
      }
      return { raw: null, fromJson: false };
    }
  );

  const allItems: RawOrderItem[] = [];
  for (const entry of parsedPerOrder) {
    if (entry.raw) allItems.push(...entry.raw);
  }

  if (allItems.length === 0) return orders;

  try {
    const maps = await fetchLookupMaps(allItems);
    return orders.map((order, idx) => {
      const entry = parsedPerOrder[idx];
      if (!entry.raw) return order;
      const hydrated = entry.raw.map((item) => applyLocalizationToItem(item, maps));
      return {
        ...order,
        ...(typeof order.itemsJson === "string" ? { itemsJson: JSON.stringify(hydrated) } : {}),
        ...(Array.isArray(order.items) ? { items: hydrated } : {}),
      };
    });
  } catch (err) {
    console.error("[hydrateOrdersListLocalization] Failed:", err);
    return orders;
  }
}

export async function hydrateSingleOrderLocalization<
  T extends { itemsJson?: string | null; items?: unknown[] }
>(order: T): Promise<T> {
  const [hydrated] = await hydrateOrdersListLocalization([order]);
  return hydrated;
}
