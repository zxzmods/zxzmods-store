import { prisma } from "@/lib/prisma";
import {
  computeOrderInstallationSummary,
  OrderInstallationSummary,
} from "@/lib/orderFinancials";

/**
 * Queries Prisma for the products and combos referenced in an order's items
 * and returns the canonical `OrderInstallationSummary` + raw DB records.
 */
export async function computeOrderInstallationSummaryFromDb(order: {
  items?: any[];
  itemsJson?: string | null;
  installationCostCRC?: number | null;
  laborSubtotalCRC?: number | null;
  serviceDocumentsJson?: string | Record<string, any> | null;
}): Promise<{
  summary: OrderInstallationSummary;
  dbProducts: any[];
  dbCombos: any[];
}> {
  let items: any[] = [];
  if (Array.isArray(order?.items)) {
    items = order.items;
  } else if (typeof order?.itemsJson === "string" && order.itemsJson.trim()) {
    try {
      const parsed = JSON.parse(order.itemsJson);
      if (Array.isArray(parsed)) items = parsed;
    } catch {}
  }

  const identifiers = Array.from(
    new Set(
      items
        .flatMap((i: any) => [
          typeof i?.id === "string" ? i.id.split("__")[0] : i?.id,
          i?.sku,
          i?.slug,
        ])
        .map((v: any) => (typeof v === "string" ? v.trim() : ""))
        .filter(Boolean)
    )
  );

  const [dbProducts, dbCombos] =
    identifiers.length > 0
      ? await Promise.all([
          prisma.product.findMany({
            where: {
              OR: [
                { id: { in: identifiers } },
                { sku: { in: identifiers } },
                { slug: { in: identifiers } },
              ],
            },
            select: {
              id: true,
              sku: true,
              slug: true,
              installationPriceCRC: true,
              installationDurationMinutes: true,
              installationAvailable: true,
              isInstallationIncluded: true,
            },
          }),
          prisma.combo.findMany({
            where: {
              OR: [
                { id: { in: identifiers } },
                { slug: { in: identifiers } },
              ],
            },
            select: {
              id: true,
              slug: true,
              installationPriceCRC: true,
              installationDurationMinutes: true,
              installationAvailable: true,
            },
          }),
        ])
      : [[], []];

  const summary = computeOrderInstallationSummary(
    { ...order, items },
    dbProducts,
    dbCombos
  );

  return { summary, dbProducts, dbCombos };
}
