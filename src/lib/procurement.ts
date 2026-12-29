export type ProcurementSourceType = "CUSTOMER_ORDER" | "STOCK_ORDER";

export type ProcurementStatus =
  | "NEED_TO_GET_ORDER"
  | "SHIPPING_IN_US"
  | "SHIPPING_TO_CR"
  | "IN_COSTA_RICA"
  | "IN_WAREHOUSE_CHECK"
  | "COMPLETED_TO_STOCK";

export interface ProcurementStageMeta {
  id: ProcurementStatus;
  order: number;
  labelEs: string;
  labelEn: string;
  shortEs: string;
  shortEn: string;
  badgeClass: string;
}

export const PROCUREMENT_STAGES: ProcurementStageMeta[] = [
  {
    id: "NEED_TO_GET_ORDER",
    order: 0,
    labelEs: "Por Ordenar (*un)",
    labelEn: "Need to get Order (*un)",
    shortEs: "Por Ordenar",
    shortEn: "To Order",
    badgeClass: "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
  },
  {
    id: "SHIPPING_IN_US",
    order: 1,
    labelEs: "En Tránsito en USA",
    labelEn: "Shipping in US",
    shortEs: "Tránsito USA",
    shortEn: "US Transit",
    badgeClass: "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]",
  },
  {
    id: "SHIPPING_TO_CR",
    order: 2,
    labelEs: "En Tránsito a Costa Rica",
    labelEn: "Shipping to Costa Rica",
    shortEs: "Tránsito CR",
    shortEn: "CR Transit",
    badgeClass: "bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]",
  },
  {
    id: "IN_COSTA_RICA",
    order: 3,
    labelEs: "En Costa Rica / Aduana",
    labelEn: "In Costa Rica / Customs",
    shortEs: "En CR",
    shortEn: "In CR",
    badgeClass: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
  },
  {
    id: "IN_WAREHOUSE_CHECK",
    order: 4,
    labelEs: "Revisión en Taller / Bodega",
    labelEn: "Warehouse Check",
    shortEs: "Revisión Bodega",
    shortEn: "Warehouse Check",
    badgeClass: "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]",
  },
  {
    id: "COMPLETED_TO_STOCK",
    order: 5,
    labelEs: "Ingresado a Stock CR",
    labelEn: "Added to CR Stock",
    shortEs: "En Stock CR",
    shortEn: "In CR Stock",
    badgeClass: "bg-[#0F172A] text-white border-[#0F172A]",
  },
];

export const ACTIVE_PROCUREMENT_STAGE_IDS: ProcurementStatus[] = [
  "NEED_TO_GET_ORDER",
  "SHIPPING_IN_US",
  "SHIPPING_TO_CR",
  "IN_COSTA_RICA",
  "IN_WAREHOUSE_CHECK",
];

export function getProcurementStageMeta(status?: string | null): ProcurementStageMeta {
  const upper = String(status || "NEED_TO_GET_ORDER").toUpperCase();
  return (
    PROCUREMENT_STAGES.find((s) => s.id === upper) || PROCUREMENT_STAGES[0]
  );
}

export function getProcurementStageRank(status?: string | null): number {
  return getProcurementStageMeta(status).order;
}

export function getNextProcurementStage(
  status: string,
  hasStockItems: boolean
): ProcurementStatus | null {
  const upper = String(status || "").toUpperCase();
  if (upper === "NEED_TO_GET_ORDER") return "SHIPPING_IN_US";
  if (upper === "SHIPPING_IN_US") return "SHIPPING_TO_CR";
  if (upper === "SHIPPING_TO_CR") return "IN_COSTA_RICA";
  if (upper === "IN_COSTA_RICA") return "IN_WAREHOUSE_CHECK";
  if (upper === "IN_WAREHOUSE_CHECK" && hasStockItems) return "COMPLETED_TO_STOCK";
  return null;
}

export interface ProcurementItemDTO {
  id: string;
  sourceType: ProcurementSourceType;
  orderId: string | null;
  orderNumber: string | null;
  customerName: string | null;
  orderItemKey: string | null;
  brandName: string;
  productId: string | null;
  productSku: string | null;
  productSlug: string | null;
  productNameEs: string;
  productNameEn: string;
  productImageUrl: string;
  parametersSummary: string | null;
  supplierUrl: string | null;
  quantity: number;
  unitPPriceUSD: number;
  unitSPriceUSD: number;
  unitCostCRC: number;
  status: ProcurementStatus;
  batchGroupId: string | null;
  purchaseProofUrls: string[];
  trackingNumber: string | null;
  notes: string | null;
  comboGroupId: string | null;
  sourceComboId: string | null;
  sourceComboSlug: string | null;
  sourceComboTitleEs: string | null;
  sourceComboTitleEn: string | null;
  sourceComboQuantity: number;
  stockCredited: boolean;
  orderedAt: string | null;
  completedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProcurementBrandBlock {
  blockKey: string;
  brandName: string;
  status: ProcurementStatus;
  batchGroupId: string | null;
  orderedAt: string | null;
  items: ProcurementItemDTO[];
  totalUnits: number;
  totalCostCRC: number;
  totalCostUSD: number;
  purchaseProofUrls: string[];
  trackingNumbers: string[];
  hasCustomerItems: boolean;
  hasStockItems: boolean;
  linkedOrderNumbers: string[];
}

export function parseProofUrls(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Array.from(
        new Set(
          parsed
            .filter((u) => typeof u === "string" && u.trim().length > 0)
            .map((u) => u.trim())
        )
      );
    }
  } catch {}
  return [];
}

/**
 * Groups procurement items into distinct brand blocks separated by:
 * 1) Brand name
 * 2) Current procurement state (NEED_TO_GET_ORDER, SHIPPING_IN_US, etc.)
 * 3) Batch shipment ID (so products from the same brand ordered at different times NEVER merge into the same block)
 */
export function groupProcurementItemsIntoBrandBlocks(
  items: ProcurementItemDTO[]
): ProcurementBrandBlock[] {
  const map = new Map<string, ProcurementBrandBlock>();

  for (const item of items) {
    const brand = (item.brandName || "Sin Marca").trim() || "Sin Marca";
    const status = (item.status || "NEED_TO_GET_ORDER") as ProcurementStatus;
    const batchId = item.batchGroupId || "pending";
    const blockKey = `${brand.toLowerCase()}::${status}::${batchId}`;

    let block = map.get(blockKey);
    if (!block) {
      block = {
        blockKey,
        brandName: brand,
        status,
        batchGroupId: item.batchGroupId || null,
        orderedAt: item.orderedAt || null,
        items: [],
        totalUnits: 0,
        totalCostCRC: 0,
        totalCostUSD: 0,
        purchaseProofUrls: [],
        trackingNumbers: [],
        hasCustomerItems: false,
        hasStockItems: false,
        linkedOrderNumbers: [],
      };
      map.set(blockKey, block);
    }

    block.items.push(item);
    const qty = Math.max(1, Number(item.quantity) || 1);
    block.totalUnits += qty;
    block.totalCostCRC += Math.max(0, Math.round(Number(item.unitCostCRC) || 0)) * qty;
    block.totalCostUSD +=
      ((Number(item.unitPPriceUSD) || 0) + (Number(item.unitSPriceUSD) || 0)) * qty;

    if (item.sourceType === "STOCK_ORDER") block.hasStockItems = true;
    else block.hasCustomerItems = true;

    if (item.orderNumber && !block.linkedOrderNumbers.includes(item.orderNumber)) {
      block.linkedOrderNumbers.push(item.orderNumber);
    }
    if (item.trackingNumber && !block.trackingNumbers.includes(item.trackingNumber)) {
      block.trackingNumbers.push(item.trackingNumber);
    }
    for (const url of item.purchaseProofUrls || []) {
      if (!block.purchaseProofUrls.includes(url)) {
        block.purchaseProofUrls.push(url);
      }
    }
    if (item.orderedAt && (!block.orderedAt || item.orderedAt > block.orderedAt)) {
      block.orderedAt = item.orderedAt;
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const rankDiff = getProcurementStageRank(a.status) - getProcurementStageRank(b.status);
    if (rankDiff !== 0) return rankDiff;
    const brandDiff = a.brandName.localeCompare(b.brandName);
    if (brandDiff !== 0) return brandDiff;
    return (b.orderedAt || "").localeCompare(a.orderedAt || "");
  });
}
