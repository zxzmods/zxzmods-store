import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireStealthSession } from "@/lib/stealthAuth";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { getLiveExchangeRate } from "@/lib/exchangeRate";
import { computeProductLivePricing } from "@/lib/productPricing";
import { parseComboItemLine } from "@/lib/comboItems";
import { buildOrderItemKeys } from "@/lib/multiVehicle";
import { parseOrderDocs } from "@/lib/splitPayment";
import {
  detectProductVehicleBrands,
  isUniversalFit,
  sortVehicleBrands,
} from "@/lib/products";
import {
  ProcurementItemDTO,
  ProcurementStatus,
  getProcurementStageRank,
  parseProofUrls,
} from "@/lib/procurement";

export const dynamic = "force-dynamic";

function norm(val: unknown): string {
  return typeof val === "string" ? val.trim().toLowerCase() : "";
}

function resolveBrandName(product: any): string {
  if (product?.brandName && String(product.brandName).trim()) {
    return String(product.brandName).trim();
  }
  if (product?.brandJson) {
    try {
      const parsed = JSON.parse(product.brandJson);
      if (Array.isArray(parsed) && parsed[0]) return String(parsed[0]).trim();
    } catch {}
  }
  return "Sin Marca";
}

function resolveCategorySlug(product: any): string {
  if (product?.categoryJson) {
    try {
      const parsed = JSON.parse(product.categoryJson);
      if (Array.isArray(parsed) && parsed[0]) return String(parsed[0]).trim();
    } catch {}
  }
  return product?.category?.slug || "general";
}

function serializeProcurementRow(row: any): ProcurementItemDTO {
  return {
    id: row.id,
    sourceType: row.sourceType === "STOCK_ORDER" ? "STOCK_ORDER" : "CUSTOMER_ORDER",
    orderId: row.orderId || null,
    orderNumber: row.orderNumber || null,
    customerName: row.customerName || null,
    orderItemKey: row.orderItemKey || null,
    brandName: row.brandName || "Sin Marca",
    productId: row.productId || null,
    productSku: row.productSku || null,
    productSlug: row.productSlug || null,
    productNameEs: row.productNameEs || "Producto",
    productNameEn: row.productNameEn || row.productNameEs || "Product",
    productImageUrl: row.productImageUrl || "/images/logo.png",
    parametersSummary: row.parametersSummary || null,
    supplierUrl: row.supplierUrl || null,
    quantity: Math.max(1, Number(row.quantity) || 1),
    unitPPriceUSD: Number(row.unitPPriceUSD) || 0,
    unitSPriceUSD: Number(row.unitSPriceUSD) || 0,
    unitCostCRC: Math.max(0, Math.round(Number(row.unitCostCRC) || 0)),
    status: (row.status || "NEED_TO_GET_ORDER") as ProcurementStatus,
    batchGroupId: row.batchGroupId || null,
    purchaseProofUrls: parseProofUrls(row.purchaseProofUrlsJson),
    trackingNumber: row.trackingNumber || null,
    notes: row.notes || null,
    comboGroupId: row.comboGroupId || null,
    sourceComboId: row.sourceComboId || null,
    sourceComboSlug: row.sourceComboSlug || null,
    sourceComboTitleEs: row.sourceComboTitleEs || null,
    sourceComboTitleEn: row.sourceComboTitleEn || null,
    sourceComboQuantity: Number(row.sourceComboQuantity) || 0,
    stockCredited: Boolean(row.stockCredited),
    orderedAt: row.orderedAt ? new Date(row.orderedAt).toISOString() : null,
    completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
    createdBy: row.createdBy || null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

/**
 * Synchronizes customer orders currently in NEED_TO_GET_ORDER (or in-transit stages)
 * into ProcurementItem rows so every product to order appears in its brand block.
 */
async function syncCustomerOrdersIntoProcurement(
  products: any[],
  combos: any[],
  sellRate: number
) {
  const prodById = new Map<string, any>();
  const prodBySku = new Map<string, any>();
  const prodBySlug = new Map<string, any>();
  for (const p of products) {
    prodById.set(norm(p.id), p);
    if (p.sku) prodBySku.set(norm(p.sku), p);
    if (p.slug) prodBySlug.set(norm(p.slug), p);
  }

  const comboById = new Map<string, any>();
  const comboBySlug = new Map<string, any>();
  for (const c of combos) {
    comboById.set(norm(c.id), c);
    if (c.slug) comboBySlug.set(norm(c.slug), c);
  }

  const ordersToOrder = await prisma.order.findMany({
    where: {
      status: "NEED_TO_GET_ORDER",
      NOT: { orderNumber: { startsWith: "GAR-" } },
    },
    orderBy: { createdAt: "asc" },
  });

  const existingCustomerRows = await prisma.procurementItem.findMany({
    where: { sourceType: "CUSTOMER_ORDER" },
  });

  // Index existing by `${orderId}::${orderItemKey}`
  const existingKeySet = new Set<string>();
  const trackedOrderIds = new Set<string>();
  for (const r of existingCustomerRows) {
    if (r.orderId && r.orderItemKey) {
      existingKeySet.add(`${r.orderId}::${r.orderItemKey}`);
    }
    if (r.orderId) trackedOrderIds.add(r.orderId);
  }

  // Clean up any stale customer rows whose parent order was cancelled or already moved to COMPLETED
  if (trackedOrderIds.size > 0) {
    const parentOrders = await prisma.order.findMany({
      where: { id: { in: Array.from(trackedOrderIds) } },
      select: { id: true, status: true },
    });
    const parentMap = new Map(parentOrders.map((o) => [o.id, String(o.status || "").toUpperCase()]));
    const staleIdsToDelete: string[] = [];
    for (const r of existingCustomerRows) {
      if (!r.orderId) continue;
      const pStatus = parentMap.get(r.orderId);
      if (
        !pStatus ||
        pStatus === "CANCELLED" ||
        pStatus === "REJECTED" ||
        pStatus === "PAYMENT_REJECTED" ||
        pStatus === "COMPLETED"
      ) {
        staleIdsToDelete.push(r.id);
      }
    }
    if (staleIdsToDelete.length > 0) {
      await prisma.procurementItem.deleteMany({
        where: { id: { in: staleIdsToDelete } },
      });
    }
  }

  const rowsToCreate: any[] = [];

  for (const order of ordersToOrder) {
    let rawItems: any[] = [];
    try {
      const parsed = JSON.parse(order.itemsJson || "[]");
      if (Array.isArray(parsed)) rawItems = parsed;
    } catch {}

    const baseKeys = buildOrderItemKeys(rawItems);
    const docs = parseOrderDocs(order);
    const orderProofs: string[] = Array.isArray(docs?.purchaseProofUrls)
      ? docs.purchaseProofUrls.filter((u: any) => typeof u === "string" && u.trim())
      : [];

    rawItems.forEach((it, idx) => {
      const itemQty = Math.max(1, Math.floor(Number(it?.quantity) || 1));
      const baseKey = baseKeys[idx];
      const rawId = norm(String(it?.id || "").split("__")[0].split("::")[0]);
      const cleanComboId = rawId.replace(/^combo[-_]/, "");
      const skuKey = norm(it?.sku);
      const slugKey = norm(it?.slug);

      const isExplicitCombo =
        String(it?.type || "").toUpperCase() === "COMBO" ||
        rawId.startsWith("combo-");

      const matchedCombo =
        (isExplicitCombo
          ? comboById.get(cleanComboId) ||
            comboBySlug.get(cleanComboId) ||
            comboBySlug.get(slugKey) ||
            comboBySlug.get(skuKey)
          : comboById.get(cleanComboId) || comboBySlug.get(slugKey)) || null;

      if (matchedCombo && matchedCombo.itemsJson) {
        // Split combo into its component products so staff orders each brand's pieces
        let compLines: any[] = [];
        try {
          const parsed = JSON.parse(matchedCombo.itemsJson);
          if (Array.isArray(parsed)) compLines = parsed;
        } catch {}

        const validComponents: Array<{ prod: any; qty: number; rawLabel: string }> = [];
        for (const comp of compLines) {
          let cp: any = null;
          let cQty = 1;
          let rawLabel = "";
          if (typeof comp === "string") {
            const parsedLine = parseComboItemLine(comp);
            cQty = parsedLine.quantity;
            rawLabel = parsedLine.cleanText;
            if (parsedLine.sku) cp = prodBySku.get(norm(parsedLine.sku));
          } else if (comp && typeof comp === "object") {
            cQty = Math.max(1, Math.floor(Number(comp.comboQuantity ?? comp.quantity) || 1));
            rawLabel = String(comp.nameEs || comp.title || comp.sku || "Pieza");
            cp =
              prodById.get(norm(comp.id)) ||
              prodBySku.get(norm(comp.sku)) ||
              prodBySlug.get(norm(comp.slug));
          }
          if (cp) {
            validComponents.push({ prod: cp, qty: cQty * itemQty, rawLabel });
          }
        }

        if (validComponents.length > 0) {
          const comboGroupId = `cmbo_${order.id}_${idx}`;
          validComponents.forEach((vc, cIdx) => {
            const compKey = `${baseKey}::comp_${cIdx}_${vc.prod.sku || vc.prod.id}`;
            if (existingKeySet.has(`${order.id}::${compKey}`)) return;
            const live = computeProductLivePricing(vc.prod, sellRate);
            const unitCostCRC = Math.max(
              0,
              Math.round(live.livePPriceCRC + live.liveSPriceCRC)
            );
            rowsToCreate.push({
              sourceType: "CUSTOMER_ORDER",
              orderId: order.id,
              orderNumber: order.orderNumber,
              customerName: order.customerName || order.guestEmail || "Cliente ZxZ",
              orderItemKey: compKey,
              brandName: resolveBrandName(vc.prod),
              productId: vc.prod.id,
              productSku: vc.prod.sku || null,
              productSlug: vc.prod.slug || null,
              productNameEs: vc.prod.nameEs || vc.rawLabel,
              productNameEn: vc.prod.nameEn || vc.prod.nameEs || vc.rawLabel,
              productImageUrl: vc.prod.imageUrl || "/images/logo.png",
              parametersSummary: it?.parametersSummary || null,
              supplierUrl: vc.prod.supplierUrl || null,
              quantity: vc.qty,
              unitPPriceUSD: Number(live.pPriceUSD.toFixed(2)),
              unitSPriceUSD: Number(live.sPriceUSD.toFixed(2)),
              unitCostCRC,
              status: "NEED_TO_GET_ORDER",
              purchaseProofUrlsJson: JSON.stringify(orderProofs),
              comboGroupId,
              sourceComboId: matchedCombo.id,
              sourceComboSlug: matchedCombo.slug,
              sourceComboTitleEs: matchedCombo.titleEs,
              sourceComboTitleEn: matchedCombo.titleEn || matchedCombo.titleEs,
              sourceComboQuantity: itemQty,
            });
            existingKeySet.add(`${order.id}::${compKey}`);
          });
          return;
        }
      }

      if (existingKeySet.has(`${order.id}::${baseKey}`)) return;

      const matchedProd =
        prodById.get(rawId) ||
        prodBySku.get(skuKey) ||
        prodBySlug.get(slugKey) ||
        prodBySku.get(rawId) ||
        null;

      const live = matchedProd ? computeProductLivePricing(matchedProd, sellRate) : null;
      const unitPPriceUSD = live ? Number(live.pPriceUSD.toFixed(2)) : 0;
      const unitSPriceUSD = live ? Number(live.sPriceUSD.toFixed(2)) : 0;
      const unitCostCRC = live
        ? Math.max(0, Math.round(live.livePPriceCRC + live.liveSPriceCRC))
        : 0;

      // Prefer variant-specific supplierUrl if saved on the order item
      const resolvedSupplierUrl =
        (typeof it?.supplierUrl === "string" && it.supplierUrl.trim()
          ? it.supplierUrl.trim()
          : null) ||
        matchedProd?.supplierUrl ||
        null;

      rowsToCreate.push({
        sourceType: "CUSTOMER_ORDER",
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName || order.guestEmail || "Cliente ZxZ",
        orderItemKey: baseKey,
        brandName: matchedProd
          ? resolveBrandName(matchedProd)
          : (typeof it?.brand === "string" && it.brand.trim() ? it.brand.trim() : "Sin Marca"),
        productId: matchedProd?.id || null,
        productSku: matchedProd?.sku || it?.sku || null,
        productSlug: matchedProd?.slug || it?.slug || null,
        productNameEs:
          matchedProd?.nameEs || it?.nameEs || it?.titleEs || it?.title || it?.name || "Pieza",
        productNameEn:
          matchedProd?.nameEn ||
          it?.nameEn ||
          it?.titleEn ||
          it?.title ||
          it?.name ||
          "Part",
        productImageUrl: matchedProd?.imageUrl || it?.imageUrl || "/images/logo.png",
        parametersSummary: it?.parametersSummary || null,
        supplierUrl: resolvedSupplierUrl,
        quantity: itemQty,
        unitPPriceUSD,
        unitSPriceUSD,
        unitCostCRC,
        status: "NEED_TO_GET_ORDER",
        purchaseProofUrlsJson: JSON.stringify(orderProofs),
      });
      existingKeySet.add(`${order.id}::${baseKey}`);
    });
  }

  if (rowsToCreate.length > 0) {
    await prisma.procurementItem.createMany({ data: rowsToCreate });
  }
}

export async function GET(request: Request) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const includeCompleted = searchParams.get("includeCompleted") === "true";

    const [exchangeInfo, products, combos, dbVehicleBrands] = await Promise.all([
      getLiveExchangeRate(),
      prisma.product.findMany({
        where: { isArchived: false },
        include: { category: { select: { slug: true, nameEs: true, nameEn: true } } },
        orderBy: [{ brandName: "asc" }, { nameEs: "asc" }],
      }),
      prisma.combo.findMany({
        where: { isArchived: false },
        orderBy: { titleEs: "asc" },
      }),
      prisma.brand.findMany({
        select: { slug: true, name: true },
      }),
    ]);

    const sellRate =
      exchangeInfo?.rate && exchangeInfo.rate > 300 ? exchangeInfo.rate : 455.21;

    await syncCustomerOrdersIntoProcurement(products, combos, sellRate);

    const procurementRows = await prisma.procurementItem.findMany({
      where: includeCompleted
        ? {}
        : { status: { not: "COMPLETED_TO_STOCK" } },
      orderBy: [{ createdAt: "desc" }],
    });

    // Build cost-price catalog (P_price + S_price ONLY) for "To Stock Products" section
    const prodById = new Map<string, any>();
    const prodBySku = new Map<string, any>();
    const prodBySlug = new Map<string, any>();

    const safeJsonArr = (raw?: string | null): any[] => {
      if (!raw || !raw.trim()) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    };

    const prodVehicleBrandsMap = new Map<string, string[]>();

    const catalogProducts = products.map((p) => {
      prodById.set(norm(p.id), p);
      if (p.sku) prodBySku.set(norm(p.sku), p);
      if (p.slug) prodBySlug.set(norm(p.slug), p);

      const compArr = safeJsonArr(p.compJson).map((x) => String(x));
      const myComp = safeJsonArr(p.modelYearCompatibilityJson);
      const isUniversal = isUniversalFit(compArr);
      const detectedVBrands = detectProductVehicleBrands({
        comp: compArr,
        modelYearCompatibility: myComp,
        p_title: p.nameEs,
        nameEn: p.nameEn,
        slug: p.slug,
      }).map((s) => s.toLowerCase());
      prodVehicleBrandsMap.set(p.id, detectedVBrands);

      const live = computeProductLivePricing(p, sellRate);
      const costPPriceUSD = Number(live.pPriceUSD.toFixed(2));
      const costSPriceUSD = Number(live.sPriceUSD.toFixed(2));
      const costTotalUSD = Number((costPPriceUSD + costSPriceUSD).toFixed(2));
      const costPPriceCRC = Math.max(0, Math.round(live.livePPriceCRC));
      const costSPriceCRC = Math.max(0, Math.round(live.liveSPriceCRC));
      const costTotalCRC = costPPriceCRC + costSPriceCRC;

      return {
        id: p.id,
        sku: p.sku,
        slug: p.slug,
        nameEs: p.nameEs,
        nameEn: p.nameEn || p.nameEs,
        brandName: resolveBrandName(p),
        category: resolveCategorySlug(p),
        vehicleBrands: detectedVBrands,
        isUniversal,
        parametersJson: p.parametersJson || "[]",
        imageUrl: p.imageUrl || "/images/logo.png",
        supplierUrl: p.supplierUrl || null,
        stockStatus: p.stockStatus,
        localStockQuantity: Number(p.localStockQuantity) || 0,
        costPPriceUSD,
        costSPriceUSD,
        costTotalUSD,
        costPPriceCRC,
        costSPriceCRC,
        costTotalCRC,
      };
    });

    const catalogCombos = combos.map((c) => {
      let compLines: any[] = [];
      try {
        const parsed = JSON.parse(c.itemsJson || "[]");
        if (Array.isArray(parsed)) compLines = parsed;
      } catch {}

      let sumPUSD = 0;
      let sumSUSD = 0;
      let sumPCRC = 0;
      let sumSCRC = 0;
      const components: Array<{
        productId: string;
        sku: string;
        nameEs: string;
        nameEn: string;
        brandName: string;
        quantity: number;
        unitCostCRC: number;
        unitCostUSD: number;
        supplierUrl: string | null;
      }> = [];

      for (const comp of compLines) {
        let cp: any = null;
        let cQty = 1;
        if (typeof comp === "string") {
          const parsedLine = parseComboItemLine(comp);
          cQty = parsedLine.quantity;
          if (parsedLine.sku) cp = prodBySku.get(norm(parsedLine.sku));
        } else if (comp && typeof comp === "object") {
          cQty = Math.max(1, Math.floor(Number(comp.comboQuantity ?? comp.quantity) || 1));
          cp =
            prodById.get(norm(comp.id)) ||
            prodBySku.get(norm(comp.sku)) ||
            prodBySlug.get(norm(comp.slug));
        }
        if (cp) {
          const live = computeProductLivePricing(cp, sellRate);
          const pCRC = Math.max(0, Math.round(live.livePPriceCRC));
          const sCRC = Math.max(0, Math.round(live.liveSPriceCRC));
          const pUSD = Number(live.pPriceUSD.toFixed(2));
          const sUSD = Number(live.sPriceUSD.toFixed(2));
          sumPCRC += pCRC * cQty;
          sumSCRC += sCRC * cQty;
          sumPUSD += pUSD * cQty;
          sumSUSD += sUSD * cQty;

          components.push({
            productId: cp.id,
            sku: cp.sku,
            nameEs: cp.nameEs,
            nameEn: cp.nameEn || cp.nameEs,
            brandName: resolveBrandName(cp),
            quantity: cQty,
            unitCostCRC: pCRC + sCRC,
            unitCostUSD: Number((pUSD + sUSD).toFixed(2)),
            supplierUrl: cp.supplierUrl || null,
          });
        }
      }

      const brandSet = Array.from(new Set(components.map((x) => x.brandName)));
      const comboCompArr = safeJsonArr(c.compJson).map((x) => String(x));
      const comboVehicleBrandSet = new Set<string>(
        detectProductVehicleBrands({
          comp: comboCompArr,
          p_title: c.titleEs,
          nameEn: c.titleEn,
          slug: c.slug,
        }).map((s) => s.toLowerCase())
      );
      components.forEach((comp) => {
        (prodVehicleBrandsMap.get(comp.productId) || []).forEach((vb) =>
          comboVehicleBrandSet.add(vb)
        );
      });
      const comboIsUniversal = isUniversalFit(comboCompArr);

      return {
        id: c.id,
        sku: c.slug,
        slug: c.slug,
        titleEs: c.titleEs,
        titleEn: c.titleEn || c.titleEs,
        category: c.category || "combos",
        imageUrl: c.imageUrl || "/images/logo.png",
        localStockQuantity: Number(c.localStockQuantity) || 0,
        brands: brandSet,
        brandName: brandSet.length === 1 ? brandSet[0] : brandSet.length > 1 ? "Multi-Marca" : "ZxZ Mods",
        vehicleBrands: Array.from(comboVehicleBrandSet),
        isUniversal: comboIsUniversal,
        parametersJson: c.parametersJson || "[]",
        itemsJson: c.itemsJson || "[]",
        components,
        costPPriceUSD: Number(sumPUSD.toFixed(2)),
        costSPriceUSD: Number(sumSUSD.toFixed(2)),
        costTotalUSD: Number((sumPUSD + sumSUSD).toFixed(2)),
        costPPriceCRC: sumPCRC,
        costSPriceCRC: sumSCRC,
        costTotalCRC: sumPCRC + sumSCRC,
      };
    });

    const serializedItems = procurementRows.map(serializeProcurementRow);

    const brandSet = new Set<string>();
    serializedItems.forEach((it) => {
      if (it.brandName) brandSet.add(it.brandName);
    });
    catalogProducts.forEach((p) => {
      if (p.brandName) brandSet.add(p.brandName);
    });

    const vehicleBrandsList = sortVehicleBrands(dbVehicleBrands).map((b) => ({
      slug: b.slug.toLowerCase(),
      name: b.name,
    }));

    return NextResponse.json({
      success: true,
      sellRate,
      items: serializedItems,
      catalogProducts,
      catalogCombos,
      brands: Array.from(brandSet).sort((a, b) => a.localeCompare(b)),
      vehicleBrands: vehicleBrandsList,
    });
  } catch (error) {
    console.error("[SYS_PROCUREMENT_GET_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load procurement data" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (entries.length === 0) {
      return NextResponse.json(
        { success: false, error: "No items provided to add to stock ordering list" },
        { status: 400 }
      );
    }

    const [exchangeInfo, products, combos] = await Promise.all([
      getLiveExchangeRate(),
      prisma.product.findMany(),
      prisma.combo.findMany(),
    ]);
    const sellRate =
      exchangeInfo?.rate && exchangeInfo.rate > 300 ? exchangeInfo.rate : 455.21;

    const prodById = new Map(products.map((p) => [norm(p.id), p]));
    const prodBySku = new Map(products.filter((p) => p.sku).map((p) => [norm(p.sku), p]));
    const prodBySlug = new Map(products.filter((p) => p.slug).map((p) => [norm(p.slug), p]));
    const comboById = new Map(combos.map((c) => [norm(c.id), c]));

    const actorLabel = auth.session.email || auth.session.role || "STAFF";
    const rowsToCreate: any[] = [];

    for (const entry of entries) {
      const entryType = String(entry?.type || "PRODUCT").toUpperCase();
      const qty = Math.max(1, Math.floor(Number(entry?.quantity) || 1));
      const notes = typeof entry?.notes === "string" ? entry.notes.trim() : null;
      const parametersSummary =
        typeof entry?.parametersSummary === "string" && entry.parametersSummary.trim()
          ? entry.parametersSummary.trim()
          : null;
      const chosenSupplierUrl =
        typeof entry?.supplierUrl === "string" && entry.supplierUrl.trim()
          ? entry.supplierUrl.trim()
          : null;
      const chosenImageUrl =
        typeof entry?.imageUrl === "string" && entry.imageUrl.trim()
          ? entry.imageUrl.trim()
          : null;

      if (entryType === "COMBO") {
        const combo = comboById.get(norm(entry?.id));
        if (!combo) continue;

        let compLines: any[] = [];
        try {
          const parsed = JSON.parse(combo.itemsJson || "[]");
          if (Array.isArray(parsed)) compLines = parsed;
        } catch {}

        const comboGroupId = `cmbs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        let splitCount = 0;

        for (const comp of compLines) {
          let cp: any = null;
          let cQty = 1;
          if (typeof comp === "string") {
            const parsedLine = parseComboItemLine(comp);
            cQty = parsedLine.quantity;
            if (parsedLine.sku) cp = prodBySku.get(norm(parsedLine.sku));
          } else if (comp && typeof comp === "object") {
            cQty = Math.max(1, Math.floor(Number(comp.comboQuantity ?? comp.quantity) || 1));
            cp =
              prodById.get(norm(comp.id)) ||
              prodBySku.get(norm(comp.sku)) ||
              prodBySlug.get(norm(comp.slug));
          }
          if (!cp) continue;

          const live = computeProductLivePricing(cp, sellRate);
          const unitCostCRC = Math.max(0, Math.round(live.livePPriceCRC + live.liveSPriceCRC));
          rowsToCreate.push({
            sourceType: "STOCK_ORDER",
            brandName: resolveBrandName(cp),
            productId: cp.id,
            productSku: cp.sku || null,
            productSlug: cp.slug || null,
            productNameEs: cp.nameEs,
            productNameEn: cp.nameEn || cp.nameEs,
            productImageUrl: cp.imageUrl || "/images/logo.png",
            parametersSummary,
            supplierUrl: cp.supplierUrl || null,
            quantity: cQty * qty,
            unitPPriceUSD: Number(live.pPriceUSD.toFixed(2)),
            unitSPriceUSD: Number(live.sPriceUSD.toFixed(2)),
            unitCostCRC,
            status: "NEED_TO_GET_ORDER",
            notes,
            comboGroupId,
            sourceComboId: combo.id,
            sourceComboSlug: combo.slug,
            sourceComboTitleEs: combo.titleEs,
            sourceComboTitleEn: combo.titleEn || combo.titleEs,
            sourceComboQuantity: qty,
            createdBy: actorLabel,
          });
          splitCount += 1;
        }

        if (splitCount === 0) continue;
      } else {
        const prod = prodById.get(norm(entry?.id));
        if (!prod) continue;
        const live = computeProductLivePricing(prod, sellRate);
        const unitCostCRC = Math.max(0, Math.round(live.livePPriceCRC + live.liveSPriceCRC));

        rowsToCreate.push({
          sourceType: "STOCK_ORDER",
          brandName: resolveBrandName(prod),
          productId: prod.id,
          productSku: prod.sku || null,
          productSlug: prod.slug || null,
          productNameEs: prod.nameEs,
          productNameEn: prod.nameEn || prod.nameEs,
          productImageUrl: chosenImageUrl || prod.imageUrl || "/images/logo.png",
          parametersSummary,
          supplierUrl: chosenSupplierUrl || prod.supplierUrl || null,
          quantity: qty,
          unitPPriceUSD: Number(live.pPriceUSD.toFixed(2)),
          unitSPriceUSD: Number(live.sPriceUSD.toFixed(2)),
          unitCostCRC,
          status: "NEED_TO_GET_ORDER",
          notes,
          createdBy: actorLabel,
        });
      }
    }

    if (rowsToCreate.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "No valid catalog products or combo components could be queued for stock ordering.",
        },
        { status: 400 }
      );
    }

    await prisma.procurementItem.createMany({ data: rowsToCreate });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "UPDATE_PROCUREMENT_BATCH",
      entityType: "ORDER",
      entityId: "STOCK_ORDER_QUEUE",
      details: `Added ${rowsToCreate.length} stock procurement line(s) to Buy Products`,
    });

    return NextResponse.json({
      success: true,
      createdCount: rowsToCreate.length,
    });
  } catch (error) {
    console.error("[SYS_PROCUREMENT_POST_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to queue stock order items" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const itemIds: string[] = Array.isArray(body.itemIds)
      ? body.itemIds.filter((id: any) => typeof id === "string" && id.trim())
      : [];

    if (itemIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "itemIds array is required" },
        { status: 400 }
      );
    }

    const targetStatus =
      typeof body.targetStatus === "string" && body.targetStatus.trim()
        ? (body.targetStatus.trim().toUpperCase() as ProcurementStatus)
        : undefined;
    const addPurchaseProofUrl =
      typeof body.addPurchaseProofUrl === "string" && body.addPurchaseProofUrl.trim()
        ? body.addPurchaseProofUrl.trim()
        : undefined;
    const trackingNumber =
      typeof body.trackingNumber === "string" ? body.trackingNumber.trim() : undefined;
    const notes = typeof body.notes === "string" ? body.notes.trim() : undefined;

    const targetRows = await prisma.procurementItem.findMany({
      where: { id: { in: itemIds } },
    });
    if (targetRows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Procurement items not found" },
        { status: 404 }
      );
    }

    // Generate a distinct batchGroupId per brand when moving items out of NEED_TO_GET_ORDER
    // so products from the same brand ordered at different times NEVER share the same block!
    const batchIdByBrand = new Map<string, string>();
    const nowIso = new Date();
    const touchedOrderIds = new Set<string>();
    const touchedComboGroupIds = new Set<string>();
    const creditedProducts: Array<{ productId: string; name: string; addedQty: number }> = [];
    const reassembledCombos: Array<{ comboId: string; title: string; addedQty: number }> = [];

    for (const row of targetRows) {
      const existingProofs = parseProofUrls(row.purchaseProofUrlsJson);
      if (addPurchaseProofUrl && !existingProofs.includes(addPurchaseProofUrl)) {
        existingProofs.push(addPurchaseProofUrl);
      }

      const nextStatus = targetStatus || (row.status as ProcurementStatus);
      let nextBatchId = row.batchGroupId;

      if (
        !nextBatchId &&
        nextStatus !== "NEED_TO_GET_ORDER"
      ) {
        const brandKey = norm(row.brandName || "sin-marca");
        if (!batchIdByBrand.has(brandKey)) {
          batchIdByBrand.set(
            brandKey,
            `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
          );
        }
        nextBatchId = batchIdByBrand.get(brandKey)!;
      }

      const updateData: Record<string, any> = {
        purchaseProofUrlsJson: JSON.stringify(existingProofs),
      };
      if (targetStatus) {
        updateData.status = nextStatus;
        if (row.status === "NEED_TO_GET_ORDER" && nextStatus !== "NEED_TO_GET_ORDER" && !row.orderedAt) {
          updateData.orderedAt = nowIso;
        }
      }
      if (nextBatchId) updateData.batchGroupId = nextBatchId;
      if (trackingNumber !== undefined) updateData.trackingNumber = trackingNumber || null;
      if (notes !== undefined) updateData.notes = notes || null;

      // Credit standalone stock product immediately when completing Warehouse Check -> COMPLETED_TO_STOCK
      if (
        row.sourceType === "STOCK_ORDER" &&
        !row.comboGroupId &&
        nextStatus === "COMPLETED_TO_STOCK" &&
        !row.stockCredited
      ) {
        if (row.productId) {
          const prod = await prisma.product.findUnique({ where: { id: row.productId } });
          if (prod) {
            const nextLocalQty = Math.max(0, Number(prod.localStockQuantity) || 0) + Math.max(1, row.quantity);
            await prisma.product.update({
              where: { id: prod.id },
              data: {
                localStockQuantity: nextLocalQty,
                stockStatus: "IN_STOCK_CR",
              },
            });
            creditedProducts.push({
              productId: prod.id,
              name: prod.nameEs,
              addedQty: row.quantity,
            });
          }
        }
        updateData.stockCredited = true;
        updateData.completedAt = nowIso;
      }

      await prisma.procurementItem.update({
        where: { id: row.id },
        data: updateData,
      });

      if (row.orderId) touchedOrderIds.add(row.orderId);
      if (row.sourceType === "STOCK_ORDER" && row.comboGroupId) {
        touchedComboGroupIds.add(row.comboGroupId);
      }
    }

    // 1. Check Combo Stock Reassembly: if ALL components of a comboGroupId have completed Warehouse Check,
    //    automatically reassemble & credit Combo.localStockQuantity!
    for (const cgId of Array.from(touchedComboGroupIds)) {
      const siblings = await prisma.procurementItem.findMany({
        where: { comboGroupId: cgId, sourceType: "STOCK_ORDER" },
      });
      if (siblings.length === 0) continue;

      const allReadyForStock = siblings.every(
        (s) => s.status === "COMPLETED_TO_STOCK" || s.status === "IN_WAREHOUSE_CHECK"
      );
      const anyMarkedComplete = siblings.some((s) => s.status === "COMPLETED_TO_STOCK");
      const alreadyCredited = siblings.every((s) => s.stockCredited);

      if (allReadyForStock && anyMarkedComplete && !alreadyCredited) {
        const first = siblings[0];
        const comboQtyToAdd = Math.max(1, Number(first.sourceComboQuantity) || 1);
        if (first.sourceComboId) {
          const combo = await prisma.combo.findUnique({
            where: { id: first.sourceComboId },
          });
          if (combo) {
            await prisma.combo.update({
              where: { id: combo.id },
              data: {
                localStockQuantity:
                  Math.max(0, Number(combo.localStockQuantity) || 0) + comboQtyToAdd,
              },
            });
            reassembledCombos.push({
              comboId: combo.id,
              title: combo.titleEs,
              addedQty: comboQtyToAdd,
            });
          }
        }
        await prisma.procurementItem.updateMany({
          where: { comboGroupId: cgId },
          data: {
            status: "COMPLETED_TO_STOCK",
            stockCredited: true,
            completedAt: nowIso,
          },
        });
      }
    }

    // 2. Sync Supplier Purchase Proof & Automatic Order Advancement to linked customer orders (Answer A1)
    const syncedOrders: Array<{ orderNumber: string; newStatus: string }> = [];
    for (const ordId of Array.from(touchedOrderIds)) {
      const order = await prisma.order.findUnique({ where: { id: ordId } });
      if (!order) continue;

      const orderProcItems = await prisma.procurementItem.findMany({
        where: { orderId: ordId, sourceType: "CUSTOMER_ORDER" },
      });
      if (orderProcItems.length === 0) continue;

      const currentDocs = parseOrderDocs(order);
      let docsChanged = false;
      if (addPurchaseProofUrl) {
        const existingOrderProofs: string[] = Array.isArray(currentDocs.purchaseProofUrls)
          ? currentDocs.purchaseProofUrls
          : [];
        if (!existingOrderProofs.includes(addPurchaseProofUrl)) {
          currentDocs.purchaseProofUrls = [...existingOrderProofs, addPurchaseProofUrl];
          currentDocs.purchaseProofsCount = currentDocs.purchaseProofUrls.length;
          currentDocs.purchaseProofsUpdatedAt = nowIso.toISOString();
          currentDocs.purchaseProofsUpdatedBy = auth.session.email || auth.session.role;
          docsChanged = true;
        }
      }

      // Compute minimum procurement stage across all items of this customer order
      const stageOrder: ProcurementStatus[] = [
        "NEED_TO_GET_ORDER",
        "SHIPPING_IN_US",
        "SHIPPING_TO_CR",
        "IN_COSTA_RICA",
        "IN_WAREHOUSE_CHECK",
      ];
      let minRank = 4;
      for (const pi of orderProcItems) {
        const r = Math.min(4, getProcurementStageRank(pi.status));
        if (r < minRank) minRank = r;
      }

      const currentOrderStatusUpper = String(order.status || "").toUpperCase();
      const currentOrderRank = stageOrder.indexOf(currentOrderStatusUpper as ProcurementStatus);
      const orderUpdateData: Record<string, any> = {};

      if (docsChanged) {
        orderUpdateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      }
      if (currentOrderRank >= 0 && minRank > currentOrderRank) {
        const nextOrderStage = stageOrder[minRank];
        orderUpdateData.status = nextOrderStage;
        syncedOrders.push({ orderNumber: order.orderNumber, newStatus: nextOrderStage });
      }

      if (Object.keys(orderUpdateData).length > 0) {
        await prisma.order.update({
          where: { id: order.id },
          data: orderUpdateData,
        });
      }
    }

    if (creditedProducts.length > 0 || reassembledCombos.length > 0) {
      try {
        revalidatePath("/productos");
        revalidatePath("/combos");
        revalidatePath("/");
        revalidatePath("/api/products");
        revalidatePath("/api/combos");
      } catch {}
    }

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "UPDATE_PROCUREMENT_BATCH",
      entityType: "ORDER",
      entityId: itemIds[0],
      details: `Updated ${targetRows.length} procurement item(s)${
        targetStatus ? ` -> ${targetStatus}` : ""
      }${creditedProducts.length > 0 ? ` | Stock +${creditedProducts.length} prod` : ""}${
        reassembledCombos.length > 0 ? ` | Combos +${reassembledCombos.length}` : ""
      }`,
    });

    return NextResponse.json({
      success: true,
      updatedCount: targetRows.length,
      creditedProducts,
      reassembledCombos,
      syncedOrders,
    });
  } catch (error) {
    console.error("[SYS_PROCUREMENT_PATCH_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update procurement items" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const comboGroupId = searchParams.get("comboGroupId");

    if (!id && !comboGroupId) {
      return NextResponse.json(
        { success: false, error: "id or comboGroupId is required" },
        { status: 400 }
      );
    }

    if (comboGroupId) {
      await prisma.procurementItem.deleteMany({
        where: { comboGroupId, sourceType: "STOCK_ORDER", stockCredited: false },
      });
    } else if (id) {
      await prisma.procurementItem.deleteMany({
        where: { id, sourceType: "STOCK_ORDER", stockCredited: false },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[SYS_PROCUREMENT_DELETE_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to remove stock procurement item" },
      { status: 500 }
    );
  }
}
