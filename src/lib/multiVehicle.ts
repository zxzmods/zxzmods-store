import {
  formatCompListWithYears,
  is2SeaterToken,
  is4SeaterToken,
  isPlatformOrVehicleMatch,
  isUniversalFit,
} from "@/lib/products";
import { parseOrderDocs } from "@/lib/splitPayment";
import { parseComboItemLine } from "@/lib/comboItems";

export type MultiVehicleType =
  | "SXS_UTV"
  | "ATV"
  | "DIRT_BIKE"
  | "PICKUP_4X4"
  | "OTHER";

export interface MultiVehicleEntry {
  id: string;
  name: string;
  vehicleType: MultiVehicleType;
  vehicleTypeLabel?: string;
  compatBrandId?: string | null;
  compatBrandName?: string | null;
  compatBrandSlug?: string | null;
  compatModelId?: string | null;
  compatModelName?: string | null;
  compatModelSlug?: string | null;
  compatImageUrl?: string | null;
  compatYear?: number | null;
  notes?: string;
  createdAt: string;
}

export interface MultiVehicleAssignment {
  vehicleId: string;
  quantity: number;
}

export interface MultiVehicleConfig {
  enabled: boolean;
  vehicles: MultiVehicleEntry[];
  /** Map from stable order item key -> array of { vehicleId, quantity } */
  assignments: Record<string, MultiVehicleAssignment[]>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface CompatibilityCheckResult {
  status: "NO_MODEL" | "UNIVERSAL" | "COMPATIBLE" | "WARNING";
  compatible: boolean;
  warningEs?: string;
  warningEn?: string;
  itemCompDisplay?: string;
}

export const MULTI_VEHICLE_TYPE_OPTIONS: Array<{
  value: MultiVehicleType;
  labelEs: string;
  labelEn: string;
}> = [
  { value: "SXS_UTV", labelEs: "SxS / UTV", labelEn: "SxS / UTV" },
  { value: "ATV", labelEs: "ATV / Cuadraciclo", labelEn: "ATV / Quad" },
  { value: "DIRT_BIKE", labelEs: "Moto / Dirt Bike", labelEn: "Dirt Bike / Moto" },
  { value: "PICKUP_4X4", labelEs: "Pick-Up / 4x4", labelEn: "Pick-Up / 4x4" },
  { value: "OTHER", labelEs: "Otro Vehículo", labelEn: "Other Vehicle" },
];

export function getMultiVehicleTypeLabel(
  type: MultiVehicleType | string | undefined,
  lang: "es" | "en",
  customLabel?: string
): string {
  if (type === "OTHER" && customLabel && customLabel.trim()) {
    return customLabel.trim();
  }
  const found = MULTI_VEHICLE_TYPE_OPTIONS.find((o) => o.value === type);
  if (found) return lang === "es" ? found.labelEs : found.labelEn;
  return lang === "es" ? "SxS / UTV" : "SxS / UTV";
}

export function createEmptyMultiVehicleConfig(): MultiVehicleConfig {
  return {
    enabled: false,
    vehicles: [],
    assignments: {},
  };
}

export function extractMultiVehicleConfig(orderOrDocs: any): MultiVehicleConfig | null {
  if (!orderOrDocs) return null;
  const docs = parseOrderDocs(orderOrDocs);
  const raw = docs?.multiVehicle;
  if (!raw || typeof raw !== "object") return null;

  const vehicles: MultiVehicleEntry[] = Array.isArray(raw.vehicles)
    ? raw.vehicles
        .filter((v: any) => v && typeof v === "object" && typeof v.id === "string" && v.id.trim())
        .map((v: any, idx: number) => ({
          id: String(v.id).trim(),
          name: String(v.name || `Vehículo #${idx + 1}`).trim(),
          vehicleType: (MULTI_VEHICLE_TYPE_OPTIONS.some((o) => o.value === v.vehicleType)
            ? v.vehicleType
            : "SXS_UTV") as MultiVehicleType,
          vehicleTypeLabel: typeof v.vehicleTypeLabel === "string" ? v.vehicleTypeLabel.trim() : undefined,
          compatBrandId: v.compatBrandId ? String(v.compatBrandId) : null,
          compatBrandName: v.compatBrandName ? String(v.compatBrandName) : null,
          compatBrandSlug: v.compatBrandSlug ? String(v.compatBrandSlug) : null,
          compatModelId: v.compatModelId ? String(v.compatModelId) : null,
          compatModelName: v.compatModelName ? String(v.compatModelName) : null,
          compatModelSlug: v.compatModelSlug ? String(v.compatModelSlug) : null,
          compatImageUrl: v.compatImageUrl ? String(v.compatImageUrl) : null,
          compatYear: Number.isFinite(Number(v.compatYear)) && Number(v.compatYear) > 1990 ? Math.round(Number(v.compatYear)) : null,
          notes: typeof v.notes === "string" ? v.notes : "",
          createdAt: typeof v.createdAt === "string" ? v.createdAt : new Date().toISOString(),
        }))
    : [];

  const validVehicleIds = new Set(vehicles.map((v) => v.id));
  const assignments: Record<string, MultiVehicleAssignment[]> = {};

  if (raw.assignments && typeof raw.assignments === "object") {
    for (const [itemKey, list] of Object.entries(raw.assignments)) {
      if (!itemKey || !Array.isArray(list)) continue;
      const cleaned = (list as any[])
        .filter(
          (a) =>
            a &&
            typeof a === "object" &&
            typeof a.vehicleId === "string" &&
            validVehicleIds.has(a.vehicleId) &&
            Math.floor(Number(a.quantity) || 0) > 0
        )
        .map((a) => ({
          vehicleId: String(a.vehicleId),
          quantity: Math.max(1, Math.floor(Number(a.quantity) || 1)),
        }));
      if (cleaned.length > 0) {
        assignments[itemKey] = cleaned;
      }
    }
  }

  return {
    enabled: Boolean(raw.enabled) || vehicles.length > 0,
    vehicles,
    assignments,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
    updatedBy: typeof raw.updatedBy === "string" ? raw.updatedBy : undefined,
  };
}

/**
 * Generates a stable key for each order item so newly added items are detected
 * without invalidating assignments of existing items.
 */
export function buildOrderItemKeys(items: any[]): string[] {
  const seenCounts = new Map<string, number>();
  return (Array.isArray(items) ? items : []).map((item, idx) => {
    const baseId = String(
      item?.id || item?.sku || item?.slug || item?.title || item?.name || `item-${idx}`
    )
      .trim()
      .toLowerCase();
    const paramSig = String(
      item?.parametersSummary ||
        (Array.isArray(item?.selectedParameters)
          ? item.selectedParameters
              .map(
                (p: any) =>
                  `${String(p?.parameterId || p?.parameterName || p?.name || "").trim()}:${String(
                    p?.optionId || p?.optionLabel || p?.value || ""
                  ).trim()}`
              )
              .join("|")
          : "")
    )
      .trim()
      .toLowerCase();

    const sig = paramSig ? `${baseId}::${paramSig}` : baseId;
    const count = seenCounts.get(sig) || 0;
    seenCounts.set(sig, count + 1);
    return count === 0 ? sig : `${sig}#${count}`;
  });
}

function normalizeLookup(val: unknown): string {
  return typeof val === "string" ? val.trim().toLowerCase() : "";
}

function parseCompArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((c) => String(c || "").trim()).filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((c) => String(c || "").trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
    }
  }
  return [];
}

/**
 * Resolves the `comp` compatibility array for an order item by checking:
 * 1. `item.comp` directly if present
 * 2. Matched catalog product (`comp` / `compJson`)
 * 3. Matched catalog combo (`comp` / `compJson`, or inherited from included products in `itemsJson`)
 */
export function resolveOrderItemCompTags(
  item: any,
  catalogProducts: any[] = [],
  catalogCombos: any[] = []
): string[] {
  const directComp = parseCompArray(item?.comp ?? item?.compJson);
  if (directComp.length > 0) return directComp;

  const rawId = normalizeLookup(String(item?.id || "").split("__")[0].split("::")[0]);
  const cleanComboId = rawId.replace(/^combo[-_]/, "");
  const skuKey = normalizeLookup(item?.sku);
  const slugKey = normalizeLookup(item?.slug);
  const titleKey = normalizeLookup(item?.title || item?.nameEs || item?.name);

  const matchedProd = catalogProducts.find((p) => {
    const pid = normalizeLookup(p?.id);
    const psku = normalizeLookup(p?.sku);
    const pslug = normalizeLookup(p?.slug);
    return (
      (rawId && (pid === rawId || psku === rawId || pslug === rawId)) ||
      (skuKey && (psku === skuKey || pslug === skuKey)) ||
      (slugKey && pslug === slugKey)
    );
  });

  if (matchedProd) {
    return parseCompArray(matchedProd.comp ?? matchedProd.compJson);
  }

  const matchedCombo = catalogCombos.find((c) => {
    const cid = normalizeLookup(c?.id);
    const cslug = normalizeLookup(c?.slug);
    const cTitleEs = normalizeLookup(c?.titleEs);
    return (
      (cleanComboId && (cid === cleanComboId || cslug === cleanComboId)) ||
      (slugKey && cslug === slugKey) ||
      (skuKey && cslug === skuKey) ||
      (titleKey && cTitleEs === titleKey)
    );
  });

  if (matchedCombo) {
    const comboComp = parseCompArray(matchedCombo.comp ?? matchedCombo.compJson);
    if (comboComp.length > 0) return comboComp;

    // Inherit from combo included products
    if (matchedCombo.itemsJson) {
      try {
        const compItems =
          typeof matchedCombo.itemsJson === "string"
            ? JSON.parse(matchedCombo.itemsJson)
            : matchedCombo.itemsJson;
        if (Array.isArray(compItems)) {
          const collected = new Set<string>();
          for (const ci of compItems) {
            let cp: any = null;
            if (typeof ci === "string") {
              const parsed = parseComboItemLine(ci);
              if (parsed.sku) {
                const k = normalizeLookup(parsed.sku);
                cp = catalogProducts.find((p) => normalizeLookup(p?.sku) === k);
              }
            } else if (ci && typeof ci === "object") {
              const k = normalizeLookup(ci.id || ci.sku);
              cp = catalogProducts.find(
                (p) => normalizeLookup(p?.id) === k || normalizeLookup(p?.sku) === k
              );
            }
            if (cp) {
              parseCompArray(cp.comp ?? cp.compJson).forEach((t) => collected.add(t));
            }
          }
          return Array.from(collected);
        }
      } catch {}
    }
  }

  return [];
}

/**
 * Checks whether an order item is compatible with a given MultiVehicleEntry.
 * NEVER blocks assignment — returns a non-blocking warning when incompatible.
 */
export function checkItemVehicleCompatibility(
  item: any,
  vehicle: MultiVehicleEntry,
  catalogProducts: any[] = [],
  catalogCombos: any[] = [],
  preResolvedCompTags?: string[]
): CompatibilityCheckResult {
  if (!vehicle.compatModelSlug && !vehicle.compatModelName) {
    return { status: "NO_MODEL", compatible: true };
  }

  const compTags =
    preResolvedCompTags !== undefined
      ? preResolvedCompTags
      : resolveOrderItemCompTags(item, catalogProducts, catalogCombos);

  if (compTags.length === 0 || isUniversalFit(compTags)) {
    return { status: "UNIVERSAL", compatible: true };
  }

  const vName = (vehicle.compatModelName || "").trim();
  const vSlug = (vehicle.compatModelSlug || "").trim();
  const vFull = `${vehicle.compatBrandName || ""} ${vName}`.trim();
  const itemCompDisplay = formatCompListWithYears(compTags) || compTags.join(", ");

  const vToken = vSlug || vName;
  const matched = compTags.some((tag) => {
    const tagLower = tag.toLowerCase();
    // Respect 2-seater vs 4-seater distinction
    if (
      (is4SeaterToken(vToken) && is2SeaterToken(tagLower) && !is4SeaterToken(tagLower)) ||
      (is2SeaterToken(vToken) && is4SeaterToken(tagLower) && !is2SeaterToken(tagLower))
    ) {
      return false;
    }
    return (
      (vName && isPlatformOrVehicleMatch(tag, vName)) ||
      (vSlug && isPlatformOrVehicleMatch(tag, vSlug)) ||
      (vFull && isPlatformOrVehicleMatch(tag, vFull))
    );
  });

  if (matched) {
    return {
      status: "COMPATIBLE",
      compatible: true,
      itemCompDisplay,
    };
  }

  const targetLabel = vFull || vName || vSlug;
  return {
    status: "WARNING",
    compatible: false,
    itemCompDisplay,
    warningEs: `Advertencia de compatibilidad: esta pieza indica compatibilidad con "${itemCompDisplay}", lo cual podría no coincidir con ${targetLabel}. Puedes asignarla igualmente.`,
    warningEn: `Compatibility warning: this part lists fitment for "${itemCompDisplay}", which may not match ${targetLabel}. You can still assign it.`,
  };
}

export function getItemAssignedTotal(
  config: MultiVehicleConfig | null | undefined,
  itemKey: string
): number {
  if (!config?.assignments) return 0;
  const list = config.assignments[itemKey];
  if (!Array.isArray(list)) return 0;
  return list.reduce((sum, a) => sum + Math.max(0, Math.floor(Number(a.quantity) || 0)), 0);
}

export function computeMultiVehicleStats(
  items: any[],
  config: MultiVehicleConfig | null | undefined
): {
  totalItems: number;
  totalOrderUnits: number;
  assignedUnits: number;
  unassignedItemKeys: string[];
  unassignedItemsCount: number;
  unassignedUnitsCount: number;
} {
  const keys = buildOrderItemKeys(items);
  let totalOrderUnits = 0;
  let assignedUnits = 0;
  let unassignedUnitsCount = 0;
  const unassignedItemKeys: string[] = [];

  items.forEach((it, idx) => {
    const qty = Math.max(1, Math.floor(Number(it?.quantity) || 1));
    const key = keys[idx];
    const assigned = getItemAssignedTotal(config, key);
    totalOrderUnits += qty;
    assignedUnits += assigned;
    if (assigned < qty) {
      unassignedItemKeys.push(key);
      unassignedUnitsCount += qty - assigned;
    }
  });

  return {
    totalItems: items.length,
    totalOrderUnits,
    assignedUnits,
    unassignedItemKeys,
    unassignedItemsCount: unassignedItemKeys.length,
    unassignedUnitsCount,
  };
}
