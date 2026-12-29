import rawProductsData from "@/data/products.json";
import {
  SXS_BRANDS,
  SXS_BRAND_PLATFORMS,
  getBrandLogo,
  sortVehicleBrands,
  sortVehicleModels,
  getModelFamilyName,
  groupVehicleModelsByBrandAndFamily,
  BRAND_DISPLAY_PRIORITY,
  FAMILY_DISPLAY_PRIORITY,
} from "@/lib/sxsBrands";
import { isVehicleBrand } from "@/lib/dealerBrands";

export {
  sortVehicleBrands,
  sortVehicleModels,
  getModelFamilyName,
  groupVehicleModelsByBrandAndFamily,
  BRAND_DISPLAY_PRIORITY,
  FAMILY_DISPLAY_PRIORITY,
};
import { evaluateProductSearch } from "@/lib/search";

export interface ProductPrice {
  P_price_D: number; // processing-price in dollars
  P_price: number;   // processing-price in colones
  S_price: number;   // shipping price in colones
  I_price: {
    includes: boolean; // if total price includes installation
    I_price: number;   // installation price in colones
  };
  profit: number;    // profit on product in colones
  iva?: {
    rate: number;    // IVA percentage rate (default 13%)
    amount: number;  // calculated IVA amount in CRC included in T_price
  };
  T_price: number;   // total price in colones (with IVA included)
  T_price_D?: number | string; // total price in dollars
}

export interface DescriptionSection {
  title: string;
  content: string;
  bullets?: string[];
}

export type ProductDescription =
  | string
  | DescriptionSection[]
  | { es: DescriptionSection[]; en: DescriptionSection[] };

export interface ModelYearFitment {
  make?: string;
  model: string;
  years: string;
  yearFrom?: number;
  yearTo?: number;
  trim?: string;
  fitmentType?: string;
  notes?: string;
}

export interface ProductItem {
  id: string;
  slug: string;
  sku?: string;
  comp: string[];       // compatibility array: ["z10", "z10-4"] or ["all"]
  category: string[];   // categories array: ["performance", "exhaust"]
  brand: string[];      // brands array: normalized brand names
  price: ProductPrice;
  priceCRC?: number;    // Convenience top-level accessor for price.T_price
  discountPercent?: number; // Optional percentage discount (e.g. 15 for 15% OFF)
  originalPriceCRC?: number; // Original base price before discount
  ivaPercent?: number; // IVA percentage (default 13%)
  ivaCRC?: number; // Calculated IVA amount in CRC included in price
  imgs: string[];       // images array
  imageUrl?: string;    // primary image URL
  vids: string[];       // videos array
  audios: string[];     // audio samples array
  p_title: string;      // product title
  nameEs?: string;      // explicit Spanish name
  nameEn?: string;      // explicit English name
  description: ProductDescription; // structured description
  requirements?: string | null;// requirements reminder
  reviews?: {
    stars: number;
    count?: number;
  } | null;
  homeInstallation?: boolean; // qualifies for home installation
  installationAvailable?: boolean; // false = no installation / delivery only
  dealerDiscountPercent?: number;
  modelYearCompatibility?: ModelYearFitment[]; // Dedicated model & year compatibility list
  supplierUrl?: string | null;
  supplierPlatform?: string | null;
  stockStatus?: string;
  localStockQuantity?: number;
  inStockCR?: boolean;
  supplierStockStatus?: string; // IN_STOCK, PRE_ORDER, LOW_STOCK, OUT_OF_STOCK, UNAVAILABLE
  supplierStockCount?: number | null;
  supplierStockMessageEs?: string | null;
  supplierStockMessageEn?: string | null;
  supplierStockCheckedAt?: string | null;
  supplierLeadDaysMin?: number;
  supplierLeadDaysMax?: number;
  supplierLastPriceUSD?: number | null;
  parameters?: ConfigurableParameter[];
  voidsWarranty?: boolean;
  installationDurationMinutes?: number;
  relatedProductIds?: string[];
  relatedProducts?: ProductItem[];
  requiredProductIds?: string[];
  requiredProducts?: ProductItem[];
  suggestedProductIds?: string[];
  suggestedComboIds?: string[];
  suggestedProducts?: ProductItem[];
  suggestedCombos?: any[];
  isCombo?: boolean;
  comboBadgeEs?: string;
  comboBadgeEn?: string;
  comboItemsCount?: number;
}

export interface ParameterOptionConnection {
  secondOptionId: string;       // ID of 2nd parameter option (e.g. opt-cover-red)
  secondOptionLabelEs?: string; // Automatically replicated from 2nd parameter
  secondOptionLabelEn?: string;
  secondOptionColorHex?: string;
  supplierUrl?: string;         // Unique supplierUrl for this (Param1 x Param2) combo
  images?: string[];            // Unique images gallery for this combo
  imageUrl?: string;            // Primary image for this combo
  priceDeltaUSD?: number;       // Specific price override for this combo (if differs from sum)
  priceDeltaCRC?: number;
  supplierStockStatus?: string;
  manualStockOverride?: boolean;
  stockStatus?: string;
  supplierStockCount?: number | null;
  supplierPlatform?: string | null;
  supplierStockMessageEs?: string | null;
  supplierStockMessageEn?: string | null;
  supplierStockCheckedAt?: string | null;
  supplierLeadDaysMin?: number;
  supplierLeadDaysMax?: number;
  supplierLastPriceUSD?: number | null;
}

export interface ParameterOption {
  id: string;
  labelEs: string;
  labelEn?: string;
  priceDeltaCRC: number; // Price difference in CRC (e.g. 0, 5000, -2000)
  priceDeltaUSD?: number; // Price difference in USD (e.g. 0, 10, 20)
  colorHex?: string;     // Color hex code (e.g. "#EA580C" for orange, "#18181B" for black, "#2563EB" for blue)
  imageUrl?: string;     // Dedicated image URL for this specific option/variant to visualize
  images?: string[];     // Multiple dedicated image URLs for this specific option/variant
  supplierUrl?: string;  // Dedicated supplier URL for this specific variant option (User Requirement 1)
  linkedProductId?: string; // ID, SKU or slug of the linked product for product linking (User Requirement 3)
  addonProductId?: string;  // ID, SKU or slug of the registered product to add to cart together (DRT style cart add-on)
  addonProductSlug?: string;
  addonProductSku?: string;
  addonProduct?: ProductItem; // Enriched full registered ProductItem for cart add-on
  choiceProductId?: string; // Combo-exclusive product choice option: ID of registered product
  choiceProductSlug?: string;
  choiceProductSku?: string;
  liveProductPriceCRC?: number; // Live DB price of the referenced choice product before combo discount
  originalPriceDeltaCRC?: number; // Regular (pre-discount) price delta added to combo originalPriceCRC
  isOutOfStock?: boolean; // Live out-of-stock status of the referenced choice product
  choiceProductParameters?: ConfigurableParameter[]; // Selectable parameters inherited from the chosen product in a combo_product_choice option
  isDefault?: boolean;
  isCurrentProduct?: boolean;
  connections?: ParameterOptionConnection[]; // Matrix connections to 2nd parameter options (expansion)
  supplierStockStatus?: string;
  manualStockOverride?: boolean;
  stockStatus?: string;
  supplierStockCount?: number | null;
  supplierPlatform?: string | null;
  supplierStockMessageEs?: string | null;
  supplierStockMessageEn?: string | null;
  supplierStockCheckedAt?: string | null;
  supplierLeadDaysMin?: number;
  supplierLeadDaysMax?: number;
  supplierLastPriceUSD?: number | null;
}

export interface ComboUniqueProductField {
  id: string;
  nameEs: string;
  nameEn?: string;
  type: "text" | "number" | "select";
  options?: string[];
  required: boolean;
  placeholderEs?: string;
  placeholderEn?: string;
}

export interface ComboUniqueProduct {
  enabled: boolean;
  titleEs: string;
  titleEn?: string;
  badgeEs?: string;
  badgeEn?: string;
  descriptionEs?: string;
  descriptionEn?: string;
  priceCRC?: number;
  imageUrl?: string;
  fields: ComboUniqueProductField[];
}

export const SUSPENSION_ADJUST_UNIQUE_PRODUCT_TEMPLATE: ComboUniqueProduct = {
  enabled: true,
  titleEs: "Ajuste y Valvulado Completo de Suspensión Personalizado",
  titleEn: "Full Custom Suspension Valving & Tuning",
  badgeEs: "SERVICIO EXCLUSIVO DE AJUSTE",
  badgeEn: "EXCLUSIVE TUNING SERVICE",
  descriptionEs: "Calibración técnica de compresión, rebote y precarga de resortes calculada a medida según tu estilo de manejo, peso del piloto y accesorios instalados.",
  descriptionEn: "Technical calibration of compression, rebound and spring preload tailored to your ride style, rider weight and installed accessories.",
  priceCRC: 0,
  imageUrl: "/images/sxs/z10_front.png",
  fields: [
    {
      id: "ride_style",
      nameEs: "Estilo de Manejo / Terreno Principal",
      nameEn: "Riding Style / Main Terrain",
      type: "select",
      options: ["Paseo Familiar / Trail", "Dunas / Arena", "Rocas / Crawling", "Barro / Mud Extremo", "Carreras / Alta Velocidad", "Mixto / All-Around"],
      required: true,
    },
    {
      id: "rider_weight",
      nameEs: "Peso Total (Piloto + Pasajeros)",
      nameEn: "Total Weight (Rider + Passengers)",
      type: "text",
      placeholderEs: "ej: 85 kg piloto + 60 kg copiloto",
      placeholderEn: "e.g.: 185 lbs rider + 140 lbs passenger",
      required: true,
    },
    {
      id: "accessories",
      nameEs: "Accesorios Instalados (Carga Extra)",
      nameEn: "Installed Accessories (Extra Load)",
      type: "text",
      placeholderEs: "ej: Winch 4500lbs, jaula antivuelco, hielera, llanta de repuesto",
      placeholderEn: "e.g.: 4500lbs winch, roll cage, cooler, spare tire",
      required: false,
    },
    {
      id: "feel_notes",
      nameEs: "Sensación Deseada o Notas de Ajuste",
      nameEn: "Desired Feel or Tuning Notes",
      type: "text",
      placeholderEs: "ej: Mayor suavidad en baches pequeños sin fondear en saltos",
      placeholderEn: "e.g.: Plush on small bumps without bottoming out on jumps",
      required: false,
    },
  ],
};

export interface ConfigurableParameter {
  id: string;
  nameEs: string;
  nameEn?: string;
  type?: "color" | "button" | "select" | "product_linking" | "product_link" | "cart_addon" | "text_input" | "combo_product_choice";
  supplierUrl?: string;
  placeholderEs?: string;
  placeholderEn?: string;
  required?: boolean;
  options: ParameterOption[];
  // Metadata when a parameter is inherited from a product included in a combo
  inheritedFromProduct?: boolean;
  sourceProductId?: string;
  sourceProductSku?: string;
  sourceProductNameEs?: string;
  sourceProductNameEn?: string;
  sourceChoiceParamId?: string;
  sourceChoiceOptionId?: string;
}

export interface SelectedParameterItem {
  parameterId: string;
  parameterName: string;
  optionId: string;
  optionLabel: string;
  priceDeltaCRC: number;
  priceDeltaUSD?: number;
  colorHex?: string;
  imageUrl?: string;
  images?: string[];
  supplierUrl?: string;
  linkedProductId?: string;
}

/**
 * Automatically maps common color names in Spanish and English to hex codes
 * when explicit colorHex is not provided.
 */
export function resolveOptionColorHex(label: string, explicitColorHex?: string): string | null {
  if (explicitColorHex && explicitColorHex.trim()) {
    return explicitColorHex.trim();
  }
  if (!label) return null;
  const l = label.toLowerCase();
  if (l.includes("naranj") || l.includes("orang")) return "#EA580C"; // Orange
  if (l.includes("negr") || l.includes("black")) return "#18181B"; // Black
  if (l.includes("azul") || l.includes("blue")) return "#2563EB"; // Blue
  if (l.includes("roj") || l.includes("red")) return "#DC2626"; // Red
  if (l.includes("blanc") || l.includes("white")) return "#F8FAFC"; // White
  if (l.includes("gris") || l.includes("grey") || l.includes("gray") || l.includes("titani") || l.includes("plata") || l.includes("silver")) return "#94A3B8"; // Titanium / Silver
  if (l.includes("amarill") || l.includes("yellow") || l.includes("oro") || l.includes("gold")) return "#EAB308"; // Yellow / Gold
  if (l.includes("verd") || l.includes("green")) return "#16A34A"; // Green
  if (l.includes("morad") || l.includes("purpl")) return "#9333EA"; // Purple
  if (l.includes("rosad") || l.includes("pink")) return "#EC4899"; // Pink
  if (l.includes("bronce") || l.includes("bronze") || l.includes("café") || l.includes("brown")) return "#78350F"; // Bronze
  return null;
}

/**
 * Automatically replicates 2nd parameter options into all 1st parameter options' connections.
 * Preserves any already-configured supplierUrls, images, and price deltas.
 */
export function synchronizeDualParameterConnections(
  param1Options: ParameterOption[],
  param2Options: ParameterOption[]
): ParameterOption[] {
  if (!Array.isArray(param1Options)) return [];
  if (!Array.isArray(param2Options) || param2Options.length === 0) {
    return param1Options.map((opt1) => ({ ...opt1, connections: [] }));
  }

  return param1Options.map((opt1) => {
    const existingConnections = Array.isArray(opt1.connections) ? opt1.connections : [];
    const connectionMap = new Map(existingConnections.map((c) => [c.secondOptionId, c]));

    const nextConnections: ParameterOptionConnection[] = param2Options.map((opt2) => {
      const existing = connectionMap.get(opt2.id);
      return {
        secondOptionId: opt2.id,
        secondOptionLabelEs: opt2.labelEs,
        secondOptionLabelEn: opt2.labelEn || opt2.labelEs,
        secondOptionColorHex: opt2.colorHex,
        supplierUrl: existing?.supplierUrl || "",
        images: existing?.images || (existing?.imageUrl ? [existing.imageUrl] : []),
        imageUrl: existing?.imageUrl || existing?.images?.[0] || "",
        priceDeltaCRC: existing?.priceDeltaCRC,
        priceDeltaUSD: existing?.priceDeltaUSD,
      };
    });

    return {
      ...opt1,
      connections: nextConnections,
    };
  });
}

/**
 * Helper to check if a parameter is a local variant parameter (not cart_addon and not product_linking)
 */
export function isLocalVariantParameter(param?: ConfigurableParameter | null): boolean {
  if (!param) return false;
  if (
    param.type === "cart_addon" ||
    param.type === "text_input" ||
    param.type === "combo_product_choice" ||
    param.type === "product_linking" ||
    param.type === "product_link" ||
    param.options?.some((o) => Boolean(o.linkedProductId))
  ) {
    return false;
  }
  return true;
}

/**
 * Extracts customer-selectable parameters from a single catalog product so they can be
 * reflected and chosen inside a combo (colors, buttons, selects, text inputs — excluding
 * cart_addon, product_linking, and combo_product_choice).
 */
export function extractSelectableProductParameters(
  prod: any,
  scopePrefix: string,
  extraMeta?: Partial<ConfigurableParameter>
): ConfigurableParameter[] {
  if (!prod) return [];

  let rawParams: any[] = [];
  if (Array.isArray(prod.parameters)) {
    rawParams = prod.parameters;
  } else if (typeof prod.parametersJson === "string" && prod.parametersJson.trim()) {
    try {
      const parsed = JSON.parse(prod.parametersJson);
      if (Array.isArray(parsed)) rawParams = parsed;
    } catch {}
  }

  if (rawParams.length === 0) return [];

  const prodId = String(prod.id || prod.sku || prod.slug || "");
  const prodSku = String(prod.sku || "");
  const prodNameEs = String(prod.nameEs || prod.p_title || prod.sku || "Producto").trim();
  const prodNameEn = String(prod.nameEn || prod.nameEs || prod.p_title || prod.sku || "Product").trim();

  const result: ConfigurableParameter[] = [];

  for (let idx = 0; idx < rawParams.length; idx++) {
    const param = rawParams[idx];
    if (!param || typeof param !== "object") continue;

    const pType = param.type;
    if (
      pType === "cart_addon" ||
      pType === "product_linking" ||
      pType === "product_link" ||
      pType === "combo_product_choice"
    ) {
      continue;
    }

    const rawOpts: any[] = Array.isArray(param.options) ? param.options : [];
    if (pType !== "text_input") {
      if (rawOpts.length === 0) continue;
      // Skip parameters that act as product-linking navigators to different catalog products
      if (rawOpts.some((o) => Boolean(o?.linkedProductId))) continue;
    }

    const baseParamId = String(param.id || `p${idx}`);
    result.push({
      ...param,
      id: `${scopePrefix}__${baseParamId}`,
      nameEs: param.nameEs || param.nameEn || "Opción",
      nameEn: param.nameEn || param.nameEs || "Option",
      options: rawOpts,
      inheritedFromProduct: true,
      sourceProductId: prodId,
      sourceProductSku: prodSku || undefined,
      sourceProductNameEs: prodNameEs,
      sourceProductNameEn: prodNameEn,
      ...(extraMeta || {}),
    });
  }

  return result;
}

/**
 * Hydrates combo-exclusive `combo_product_choice` parameters with live DB product pricing
 * (at full product price — without applying the combo discount), live stock availability,
 * and each choice product's own selectable parameters (`choiceProductParameters`).
 */
export function hydrateComboChoiceParameters(
  rawParameters: any[],
  catalogProducts: any[],
  _comboDiscountPercent: number = 0
): {
  parameters: ConfigurableParameter[];
  minChoiceDeltaCRC: number;
  minChoiceOriginalDeltaCRC: number;
  hasChoiceParams: boolean;
  allChoicesOutOfStock: boolean;
} {
  const safeParams: any[] = Array.isArray(rawParameters) ? rawParameters : [];

  // Fast lookup map for catalog products by id, sku, slug (case-insensitive)
  const prodMap = new Map<string, any>();
  for (const p of catalogProducts || []) {
    if (!p) continue;
    if (p.id) prodMap.set(String(p.id).toLowerCase(), p);
    if (p.sku) prodMap.set(String(p.sku).toLowerCase(), p);
    if (p.slug) prodMap.set(String(p.slug).toLowerCase(), p);
  }

  let minChoiceDeltaCRC = 0;
  let minChoiceOriginalDeltaCRC = 0;
  let hasChoiceParams = false;
  let allChoicesOutOfStock = false;

  const parameters: ConfigurableParameter[] = safeParams.map((param) => {
    if (param?.type !== "combo_product_choice") return param;

    hasChoiceParams = true;
    const rawOpts: any[] = Array.isArray(param.options) ? param.options : [];
    const hydratedOpts: ParameterOption[] = rawOpts.map((opt, optIdx) => {
      const refCandidates = [
        opt?.choiceProductId,
        opt?.choiceProductSku,
        opt?.choiceProductSlug,
        opt?.linkedProductId,
        opt?.addonProductId,
      ]
        .map((v) => (v ? String(v).trim().toLowerCase() : ""))
        .filter(Boolean);

      let matchedProd: any = null;
      for (const ref of refCandidates) {
        if (prodMap.has(ref)) {
          matchedProd = prodMap.get(ref);
          break;
        }
      }

      const livePrice = matchedProd
        ? Math.max(0, Math.round(Number(matchedProd.priceCRC ?? matchedProd.price?.T_price ?? 0) || 0))
        : Math.max(0, Math.round(Number(opt?.liveProductPriceCRC ?? opt?.originalPriceDeltaCRC ?? opt?.priceDeltaCRC ?? 0) || 0));

      const supStatus = String(
        matchedProd?.supplierStockStatus ?? opt?.supplierStockStatus ?? "IN_STOCK"
      ).toUpperCase();
      const rawStockStatus = String(
        matchedProd?.stockStatus ?? opt?.stockStatus ?? ""
      ).toLowerCase();
      const isOutOfStock =
        Boolean(matchedProd?.isArchived) ||
        supStatus === "OUT_OF_STOCK" ||
        supStatus === "UNAVAILABLE" ||
        rawStockStatus === "agotado" ||
        rawStockStatus === "out_of_stock";

      const resolvedImg =
        (opt?.imageUrl && String(opt.imageUrl).trim()) ||
        (matchedProd?.imageUrl && String(matchedProd.imageUrl).trim()) ||
        (Array.isArray(matchedProd?.imgs) && matchedProd.imgs[0] ? String(matchedProd.imgs[0]).trim() : "") ||
        "/images/logo.png";

      const optId = String(opt?.id || `choice_opt_${optIdx}`);
      const choiceProductParameters = matchedProd
        ? extractSelectableProductParameters(
            matchedProd,
            `choiceprod__${param.id}__${optId}`,
            {
              sourceChoiceParamId: param.id,
              sourceChoiceOptionId: optId,
            }
          )
        : [];

      return {
        ...opt,
        id: optId,
        labelEs: opt?.labelEs || matchedProd?.nameEs || matchedProd?.p_title || "Producto",
        labelEn: opt?.labelEn || matchedProd?.nameEn || opt?.labelEs || matchedProd?.nameEs || "Product",
        choiceProductId: matchedProd?.id || opt?.choiceProductId,
        choiceProductSlug: matchedProd?.slug || opt?.choiceProductSlug,
        choiceProductSku: matchedProd?.sku || opt?.choiceProductSku,
        linkedProductId: matchedProd?.id || opt?.linkedProductId || opt?.choiceProductId,
        liveProductPriceCRC: livePrice,
        originalPriceDeltaCRC: livePrice,
        priceDeltaCRC: livePrice,
        imageUrl: resolvedImg,
        images: Array.isArray(opt?.images) && opt.images.length > 0 ? opt.images : resolvedImg ? [resolvedImg] : [],
        supplierStockStatus: isOutOfStock ? "OUT_OF_STOCK" : supStatus,
        stockStatus: isOutOfStock ? "OUT_OF_STOCK" : (matchedProd?.stockStatus || opt?.stockStatus || "IN_STOCK_US"),
        isOutOfStock,
        choiceProductParameters,
      };
    });

    if (hydratedOpts.length > 0) {
      const inStockOpts = hydratedOpts.filter((o) => !o.isOutOfStock);
      if (inStockOpts.length === 0) {
        allChoicesOutOfStock = true;
      }
      const pool = inStockOpts.length > 0 ? inStockOpts : hydratedOpts;
      const lowestOpt = pool.reduce((min, cur) =>
        (cur.priceDeltaCRC || 0) < (min.priceDeltaCRC || 0) ? cur : min
      );
      minChoiceDeltaCRC += lowestOpt.priceDeltaCRC || 0;
      minChoiceOriginalDeltaCRC += lowestOpt.originalPriceDeltaCRC || lowestOpt.liveProductPriceCRC || 0;
    }

    return {
      ...param,
      options: hydratedOpts,
    };
  });

  return {
    parameters,
    minChoiceDeltaCRC,
    minChoiceOriginalDeltaCRC,
    hasChoiceParams,
    allChoicesOutOfStock,
  };
}

/**
 * Extracts selectable parameters from all fixed products included in a combo (`items` / `itemsJson`)
 * so customers can configure each product's options (colors, finishes, sizes, text inputs, etc.)
 * directly inside the combo and have any option price delta added to the combo's total price.
 */
export function extractInheritedComboProductParameters(
  combo: { itemsJson?: string | null; items?: any[] | null },
  catalogProducts: any[]
): {
  inheritedParameters: ConfigurableParameter[];
  minInheritedDeltaCRC: number;
} {
  if (!combo || !Array.isArray(catalogProducts) || catalogProducts.length === 0) {
    return { inheritedParameters: [], minInheritedDeltaCRC: 0 };
  }

  let items: any[] = [];
  if (Array.isArray(combo.items)) {
    items = combo.items;
  } else if (typeof combo.itemsJson === "string" && combo.itemsJson.trim()) {
    try {
      const parsed = JSON.parse(combo.itemsJson);
      if (Array.isArray(parsed)) items = parsed;
    } catch {}
  }

  if (items.length === 0) {
    return { inheritedParameters: [], minInheritedDeltaCRC: 0 };
  }

  const seenProdIds = new Set<string>();
  const inheritedParameters: ConfigurableParameter[] = [];
  let minInheritedDeltaCRC = 0;

  for (const item of items) {
    let matched: any = null;

    if (typeof item === "object" && item !== null) {
      const refId = String(item.id || "").toLowerCase().trim();
      const refSku = String(item.sku || "").toLowerCase().trim();
      const refSlug = String(item.slug || "").toLowerCase().trim();
      matched = catalogProducts.find(
        (p) =>
          (refId && String(p.id || "").toLowerCase().trim() === refId) ||
          (refSku && String(p.sku || "").toLowerCase().trim() === refSku) ||
          (refSlug && String(p.slug || "").toLowerCase().trim() === refSlug)
      );
    } else if (typeof item === "string") {
      const trimmed = item.trim();
      if (!trimmed) continue;
      const rawLower = trimmed.toLowerCase();
      const bracketMatch = trimmed.match(/\[([A-Za-z0-9\-_]+)\]/);
      const extractedSku = bracketMatch ? bracketMatch[1].toLowerCase().trim() : null;
      const titleWithoutSku = trimmed.replace(/\s*\[[A-Za-z0-9\-_]+\]\s*$/, "").trim().toLowerCase();

      matched = catalogProducts.find((p) => {
        const pSku = String(p.sku || "").toLowerCase().trim();
        const pSlug = String(p.slug || "").toLowerCase().trim();
        const pId = String(p.id || "").toLowerCase().trim();
        if (extractedSku && (pSku === extractedSku || pSlug === extractedSku || pId === extractedSku)) {
          return true;
        }
        if (pSku === rawLower || pSlug === rawLower || pId === rawLower) {
          return true;
        }
        const pNameEs = String(p.nameEs || p.p_title || "").toLowerCase().trim();
        const pNameEn = String(p.nameEn || "").toLowerCase().trim();
        if (titleWithoutSku && titleWithoutSku.length > 4) {
          if (pNameEs === titleWithoutSku || pNameEn === titleWithoutSku) return true;
        }
        return false;
      });
    }

    if (!matched) continue;
    const key = String(matched.id || matched.sku || matched.slug || "").toLowerCase();
    if (!key || seenProdIds.has(key)) continue;
    seenProdIds.add(key);

    const prodParams = extractSelectableProductParameters(
      matched,
      `comboitem__${matched.id || matched.sku || key}`
    );

    if (prodParams.length === 0) continue;

    for (const pp of prodParams) {
      inheritedParameters.push(pp);
      if (pp.type !== "text_input" && Array.isArray(pp.options) && pp.options.length > 0) {
        const minOptDelta = Math.min(
          ...pp.options.map((o) => Number(o?.priceDeltaCRC || 0))
        );
        if (minOptDelta > 0) {
          minInheritedDeltaCRC += minOptDelta;
        }
      }
    }
  }

  return { inheritedParameters, minInheritedDeltaCRC };
}

/**
 * Resolves the active connection/matrix data for a dual-parameter selection
 */
export function resolveDualParameterConnection(
  parameters: ConfigurableParameter[] | undefined,
  selectedOptions: Record<string, string>
): {
  connection: ParameterOptionConnection | null;
  opt1: ParameterOption | null;
  opt2: ParameterOption | null;
  effectiveSupplierUrl?: string;
  effectiveImages?: string[];
  effectivePriceDeltaCRC: number;
  effectivePriceDeltaUSD: number;
  effectiveStockStatus?: string;
} {
  const localParams = (parameters || []).filter(isLocalVariantParameter);
  if (localParams.length < 2) {
    return {
      connection: null,
      opt1: null,
      opt2: null,
      effectivePriceDeltaCRC: 0,
      effectivePriceDeltaUSD: 0,
    };
  }

  const param1 = localParams[0];
  const param2 = localParams[1];
  const opt1Id = selectedOptions[param1.id] || param1.options?.[0]?.id;
  const opt2Id = selectedOptions[param2.id] || param2.options?.[0]?.id;

  const opt1 = param1.options?.find((o) => o.id === opt1Id) || null;
  const opt2 = param2.options?.find((o) => o.id === opt2Id) || null;

  const connection =
    opt1?.connections?.find((c) => c.secondOptionId === opt2Id) || null;

  // Supplier URL resolution: connection URL > opt1 URL (primary variant) > opt2 URL
  const effectiveSupplierUrl =
    connection?.supplierUrl?.trim() ||
    opt1?.supplierUrl?.trim() ||
    opt2?.supplierUrl?.trim() ||
    undefined;

  // Images resolution: connection images > opt2 images > opt1 images
  const connImgs = Array.isArray(connection?.images) && connection.images.length > 0
    ? connection.images
    : connection?.imageUrl ? [connection.imageUrl] : [];
  const opt2Imgs = Array.isArray(opt2?.images) && opt2.images.length > 0
    ? opt2.images
    : opt2?.imageUrl ? [opt2.imageUrl] : [];
  const opt1Imgs = Array.isArray(opt1?.images) && opt1.images.length > 0
    ? opt1.images
    : opt1?.imageUrl ? [opt1.imageUrl] : [];

  const effectiveImages = connImgs.length > 0 ? connImgs : (opt2Imgs.length > 0 ? opt2Imgs : opt1Imgs);

  // Price Delta: connection override if specified, otherwise sum of opt1 + opt2
  const hasConnCrc = connection?.priceDeltaCRC !== undefined && connection.priceDeltaCRC !== null;
  const hasConnUsd = connection?.priceDeltaUSD !== undefined && connection.priceDeltaUSD !== null;

  const sumCrc = (opt1?.priceDeltaCRC || 0) + (opt2?.priceDeltaCRC || 0);
  const sumUsd = (opt1?.priceDeltaUSD || 0) + (opt2?.priceDeltaUSD || 0);

  const effectivePriceDeltaCRC = hasConnCrc ? connection!.priceDeltaCRC! : sumCrc;
  const effectivePriceDeltaUSD = hasConnUsd ? connection!.priceDeltaUSD! : sumUsd;

  const effectiveStockStatus =
    connection?.supplierStockStatus ||
    (opt1?.supplierStockStatus === "OUT_OF_STOCK" || opt2?.supplierStockStatus === "OUT_OF_STOCK"
      ? "OUT_OF_STOCK"
      : opt1?.supplierStockStatus || opt2?.supplierStockStatus || undefined);

  return {
    connection,
    opt1,
    opt2,
    effectiveSupplierUrl,
    effectiveImages,
    effectivePriceDeltaCRC,
    effectivePriceDeltaUSD,
    effectiveStockStatus,
  };
}


export function normalizeBrandName(brandName: string): string {
  const lower = brandName.toLowerCase().trim();
  if (lower === "bikeman" || lower === "bikeman performance") {
    return "Bikeman Performance";
  }
  return brandName;
}

export function normalizeBrandList(brands: string[]): string[] {
  const normalized = brands.map(normalizeBrandName);
  return Array.from(new Set(normalized));
}

export function extractDescriptionText(desc: any): string {
  if (!desc) return "";
  if (typeof desc === "string") return desc;
  if (Array.isArray(desc)) {
    return desc
      .map((d) => `${d.title || ""} ${d.content || ""} ${(d.bullets || []).join(" ")}`)
      .join(" ");
  }
  if (typeof desc === "object") {
    return `${extractDescriptionText(desc.es)} ${extractDescriptionText(desc.en)}`;
  }
  return "";
}

/**
 * Strips repetitive leading titles (e.g. "Descripción", "Description", markdown titles)
 * and eliminates duplicate consecutive or repeated paragraph blocks.
 */
export function cleanDescriptionText(raw: any): string {
  if (!raw || typeof raw !== "string") return "";

  let text = raw.trim();

  // 1. Remove leading repeated "Descripción", "Description", "Descripción:", markdown headers, etc.
  const leadingDescRegex = /^(?:(?:\*{1,2}|#{1,6}\s*)?(?:descripci[oó]n|description)\s*[:\-–—]?\s*(?:\*{1,2})?[\r\n\s]*)+/i;
  while (leadingDescRegex.test(text)) {
    const next = text.replace(leadingDescRegex, "").trim();
    if (next === text) break;
    text = next;
  }

  // 2. Normalize newlines
  text = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n");

  // 3. Deduplicate duplicate paragraphs/blocks
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const seenParagraphs = new Set<string>();
  const dedupedParagraphs: string[] = [];

  for (const p of paragraphs) {
    const normKey = p.toLowerCase().replace(/\s+/g, " ");
    if (!seenParagraphs.has(normKey)) {
      seenParagraphs.add(normKey);
      dedupedParagraphs.push(p);
    }
  }

  let result = dedupedParagraphs.join("\n\n").trim();
  result = result.replace(leadingDescRegex, "").trim();
  return result;
}

/**
 * Extracts and cleans a human-editable description string from various input structures:
 * structured DescriptionSection[], language object { es, en }, string, or fallback string.
 * Ensures no duplicate "Descripción" prefix is injected and no duplicate sections exist.
 */
export function extractAndCleanDescription(
  desc: any,
  lang: "es" | "en",
  fallbackStr?: string
): string {
  let rawText = "";

  if (typeof desc === "object" && desc !== null) {
    const sections: any[] | null = Array.isArray(desc)
      ? desc
      : Array.isArray(desc[lang])
      ? desc[lang]
      : Array.isArray(desc.es) && lang === "es"
      ? desc.es
      : Array.isArray(desc.en) && lang === "en"
      ? desc.en
      : null;

    if (sections && Array.isArray(sections)) {
      rawText = sections
        .map((sec) => {
          const title = (sec.title || "").trim();
          const content = (sec.content || "").trim();
          const isGenericTitle = !title || /^(descripci[oó]n|description)$/i.test(title);
          const contentStartsWithTitle = Boolean(title && content.toLowerCase().startsWith(title.toLowerCase()));

          const header = !isGenericTitle && !contentStartsWithTitle ? `${title}\n` : "";
          const bullets = Array.isArray(sec.bullets)
            ? sec.bullets
                .filter((b: string) => b && !content.includes(b))
                .map((b: string) => (b.startsWith("-") ? b : `- ${b}`))
                .join("\n")
            : "";

          return `${header}${content}${bullets ? `\n${bullets}` : ""}`.trim();
        })
        .filter(Boolean)
        .join("\n\n");
    } else if (typeof desc === "string") {
      rawText = desc;
    }
  } else if (typeof desc === "string") {
    rawText = desc;
  }

  if (!rawText.trim() && fallbackStr) {
    rawText = fallbackStr;
  }

  return cleanDescriptionText(rawText);
}

/**
 * Evaluates whether a product's compatibility list represents universal fit (fits all makes and models).
 * Returns true ONLY if it contains an explicit universal token AND has no vehicle-specific model/platform tokens.
 */
export function isUniversalFit(comp?: string[] | null): boolean {
  if (!comp || comp.length === 0) return false;
  const isUnivToken = (raw: string): boolean => {
    const cl = raw.toLowerCase().trim();
    return (
      cl === "all" ||
      cl === "all sxs" ||
      cl === "universal" ||
      cl.includes("universal") ||
      cl === "todos" ||
      cl === "todas" ||
      cl === "ajuste directo / universal"
    );
  };
  const cleaned = comp.map((c) => String(c || "").trim()).filter(Boolean);
  if (cleaned.length === 0) return false;
  const hasUniversal = cleaned.some(isUnivToken);
  if (!hasUniversal) return false;
  const hasSpecific = cleaned.some((c) => !isUnivToken(c));
  return !hasSpecific;
}

/**
 * Evaluates whether a vehicle or compatibility token denotes a 4-seater / MAX / multi-passenger chassis.
 * Covers Can-Am MAX, Polaris 4/Crew, CFMOTO -4, Kawasaki KRX4/Teryx4, Honda Talon-4, etc.
 */
export function is4SeaterToken(token: string): boolean {
  if (!token) return false;
  const t = token.toLowerCase().trim();
  if (t === "all" || t.includes("universal") || t === "todas" || t === "todos") return false;

  // 1. Explicit MAX (Can-Am)
  if (/\bmax\b/i.test(t) || t.includes("-max-") || t.endsWith("-max") || t.startsWith("max-") || t.includes(" max ")) {
    return true;
  }

  // 2. Explicit 4-seater / 4-passenger tokens
  if (
    /\b(4[-_\s]?seater|4[-_\s]?plazas|4[-_\s]?pasajeros|4p)\b/i.test(t) ||
    /\b(crew|xl)\b/i.test(t)
  ) {
    return true;
  }

  // 3. CFMOTO 4-seater models (Z10-4, 950-4, etc.)
  if (
    /\bz10[-_\s]?4\b/i.test(t) ||
    t.includes("z10-4") ||
    t.includes("zforce-z10-4") ||
    /\b950[-_\s]?(sport[-_\s]?)?4\b/i.test(t) ||
    t.includes("sport-4") ||
    t.includes("sport 4")
  ) {
    return true;
  }

  // 4. Polaris 4-seater models (Pro R 4, Pro XP 4, Turbo R 4, RZR 4, XP 4)
  if (
    /\b(pro[-_\s]?r|pro[-_\s]?xp|turbo[-_\s]?r|rzr|xp)[-_\s]?4\b/i.test(t) ||
    t.includes("pro-r-4") ||
    t.includes("pro-xp-4") ||
    t.includes("turbo-r-4")
  ) {
    return true;
  }

  // 5. Kawasaki / Honda 4-seaters (KRX4, Teryx4, Talon-4)
  if (
    /\bkrx[-_\s]?4\b/i.test(t) ||
    /\bteryx[-_\s]?4\b/i.test(t) ||
    /\btalon[-_\s]?(1000[a-z0-9]*)?[-_\s]?4\b/i.test(t)
  ) {
    return true;
  }

  // 6. Generic trailing -4 or " 4" when preceded by model name
  if (/[-_\s]4($|[-_\s])/i.test(t) && !t.includes("4x4") && !t.includes("4wd") && !t.includes("stage-4") && !t.includes("stage 4")) {
    return true;
  }

  return false;
}

/**
 * Evaluates whether a vehicle or compatibility token denotes a 2-seater chassis.
 * Covers 2-seater models belonging to platforms that also have 4-seater variants.
 */
export function is2SeaterToken(token: string): boolean {
  if (!token) return false;
  const t = token.toLowerCase().trim();
  if (t === "all" || t.includes("universal") || t === "todas" || t === "todos") return false;

  // If it's a 4-seater token, it cannot be a 2-seater token
  if (is4SeaterToken(t)) return false;

  // Explicit 2-seater / 2-passenger tokens
  if (/\b(2[-_\s]?seater|2[-_\s]?plazas|2[-_\s]?pasajeros|2p)\b/i.test(t)) {
    return true;
  }

  // Models that belong to platforms that have both 2-seater and 4-seater variants:
  // Can-Am Maverick R (non-MAX): maverick-r, maverick-r-x, maverick-r-x-rs, etc.
  if (/\bmaverick[-_\s]?r\b/i.test(t) || t.includes("maverick-r") || t.includes("maverick r")) {
    return true;
  }

  // Can-Am Maverick X3 (non-MAX): maverick-x3, x3, etc.
  if (
    t === "x3" ||
    t === "can-amx3" ||
    t === "maverick-x3" ||
    t === "maverick x3" ||
    t.startsWith("maverick-x3-") ||
    t.startsWith("x3-") ||
    /\b(can-am\s+)?(maverick[-_\s]?)?x3\b/i.test(t)
  ) {
    return true;
  }

  // CFMOTO Z10 (non-4): zforce-z10, z10, cfmoto z10
  if (
    t === "z10" ||
    t === "zforce-z10" ||
    t === "zforce z10" ||
    t === "cfmoto z10" ||
    /\b(zforce\s+)?z10\b/i.test(t)
  ) {
    return true;
  }

  // CFMOTO Z950 (non-4): zforce-950-sport, z950
  if (
    t === "z950" ||
    t === "zforce-950-sport" ||
    t === "zforce 950" ||
    t === "zforce 950 sport" ||
    /\bz950\b/i.test(t)
  ) {
    return true;
  }

  // Polaris Pro R, Pro XP, Turbo R (non-4):
  if (
    t === "pro-r" || t === "rzr-pro-r" || /\bpro\s*r\b/i.test(t) ||
    t === "pro-xp" || t === "rzr-pro-xp" || /\bpro\s*xp\b/i.test(t) ||
    t === "turbo-r" || t === "rzr-turbo-r" || /\bturbo\s*r\b/i.test(t)
  ) {
    return true;
  }

  // Kawasaki KRX 1000 (non-4):
  if (t === "krx" || t === "krx-1000" || t === "krx 1000" || /\bkrx(\s*1000)?\b/i.test(t)) {
    return true;
  }

  // Honda Talon (non-4):
  if (t === "talon" || t === "talon-1000" || t === "talon 1000" || /\btalon(\s*1000)?\b/i.test(t)) {
    return true;
  }

  return false;
}

/**
 * Detects the canonical vehicle platform family from a vehicle name, code, or compatibility token.
 * Strictly separates CFMOTO Z10 (2026+ Turbo) from ZForce 1000 Sport R (z1000), ZForce 950 (z950), and Can-Am X3.
 * Strictly separates 2-seater and 4-seater (MAX) platforms.
 */
export function detectVehiclePlatform(token: string): string | null {
  const t = token.toLowerCase().trim();
  if (!t || t === "all" || t.includes("universal")) return null;

  // 1. Z1000 / ZForce 1000 Sport R (Check 1000 first so "1000" is never mistaken for "10"!)
  if (
    t === "z1000" ||
    t === "zforce-1000" ||
    t === "zforce 1000" ||
    t === "zforce 1000 sport r" ||
    t.includes("1000 sport r") ||
    t.includes("zforce 1000") ||
    /\bz1000\b/i.test(t)
  ) {
    return "z1000";
  }

  // 2a. Z950-4 / ZForce 950 Sport-4 (4-seater)
  if (
    t === "zforce-950-sport-4" ||
    t === "z950-4" ||
    t === "zforce 950 4" ||
    t.includes("950-4") ||
    t.includes("950 sport-4") ||
    t.includes("950 sport 4")
  ) {
    return "z950-4";
  }

  // 2b. Z950 / ZForce 950 Sport (2-seater)
  if (
    t === "z950" ||
    t === "zforce-950-sport" ||
    t === "zforce 950" ||
    t === "zforce 950 sport" ||
    t.includes("zforce 950") ||
    /\bz950\b/i.test(t)
  ) {
    return "z950";
  }

  // 3. Z10-4 / ZForce Z10-4 (4-seater)
  // Must check Z10-4 before Z10 so 4-seater is never merged into 2-seater platform!
  if (
    t === "z10-4" ||
    t === "z10 4" ||
    t === "zforce-z10-4" ||
    t === "zforce z10-4" ||
    t === "zforce z10 4" ||
    t === "cfmoto z10-4" ||
    t === "cfmoto z10 4" ||
    t.includes("zforce-z10-4") ||
    t.includes("zforce z10-4") ||
    t.includes("zforce z10 4") ||
    t.includes("z10-4") ||
    /\b(zforce\s+)?z10[-_\s]?4\b/i.test(t) ||
    /\bcfmoto\s+z10[-_\s]?4\b/i.test(t)
  ) {
    return "z10-4";
  }

  // 4. Z10 / ZForce Z10 (2-seater)
  if (
    (t === "z10" ||
      t === "zforce-z10" ||
      t === "zforce z10" ||
      t === "cfmoto z10" ||
      t.includes("zforce-z10") ||
      t.includes("zforce z10") ||
      /\b(zforce\s+)?z10\b/i.test(t) ||
      /\bcfmoto\s+z10\b/i.test(t)) &&
    !t.includes("-4") &&
    !t.includes(" 4") &&
    !/\bz10[-_\s]?4\b/i.test(t)
  ) {
    return "z10";
  }

  // 4a. Can-Am Maverick R MAX (4-seater 2024+)
  // Must check MAX before 2-seater Maverick R!
  if (
    (t.includes("maverick-r") || t.includes("maverick r") || /\bmaverick[-_\s]?r\b/i.test(t)) &&
    (/\bmax\b/i.test(t) || t.includes("-max-") || t.endsWith("-max") || t.startsWith("max-") || t.includes(" max ") || t.includes("max"))
  ) {
    return "maverick-r-max";
  }

  // 4b. Can-Am Maverick R (2-seater 2024+)
  if (
    t === "maverick-r" ||
    t === "maverick r" ||
    t === "maverickr" ||
    t === "can-am-maverick-r" ||
    t === "canam-maverick-r" ||
    t.startsWith("maverick-r-") ||
    t.startsWith("maverick r ") ||
    t.includes("maverick-r") ||
    t.includes("maverick r") ||
    /\bmaverick[-_\s]?r\b/i.test(t)
  ) {
    return "maverick-r";
  }

  // 4c. Can-Am Maverick X3 MAX (4-seater)
  // Must check MAX before 2-seater X3!
  if (
    !t.includes("maverick-r") &&
    !t.includes("maverick r") &&
    !/\bmaverick[-_\s]?r\b/i.test(t) &&
    (/\bmax\b/i.test(t) || t.includes("-max-") || t.endsWith("-max") || t.includes("max")) &&
    (
      t.includes("x3") ||
      t.includes("maverick-x3") ||
      t.includes("maverick x3") ||
      /\b(can-am\s+)?(maverick[-_\s]?)?x3\b/i.test(t)
    )
  ) {
    return "x3-max";
  }

  // 4d. Can-Am Maverick X3 (2-seater)
  if (
    !t.includes("maverick-r") &&
    !t.includes("maverick r") &&
    !/\bmaverick[-_\s]?r\b/i.test(t) &&
    (
      t === "can-amx3" ||
      t === "x3" ||
      t === "maverick x3" ||
      t === "maverick-x3" ||
      t.includes("maverick x3") ||
      t.includes("maverick-x3") ||
      t.startsWith("maverick-x3") ||
      t.startsWith("x3-") ||
      t.includes("x3ds") ||
      t.includes("x3rs") ||
      t.includes("x3m") ||
      /\b(can-am\s+)?(maverick[-_\s]?)?x3\b/i.test(t)
    )
  ) {
    return "x3";
  }

  // 4e. Can-Am Defender / Traxter
  if (
    t === "defender" ||
    t === "can-am defender" ||
    t === "traxter" ||
    t.includes("defender") ||
    t.includes("traxter") ||
    /\bdefender\b/i.test(t)
  ) {
    return "defender";
  }

  // 4f. Can-Am Commander
  if (
    (t === "commander" || t === "can-am commander" || t.includes("can-am commander") || t.startsWith("commander-")) &&
    !t.includes("power commander")
  ) {
    return "commander";
  }

  // 5. Segway Villain
  if (
    t === "villain-sx10" ||
    t === "villain sx10" ||
    t === "sx10" ||
    t === "segway villain" ||
    /\bvillain(\s*sx10)?\b/i.test(t)
  ) {
    return "villain";
  }

  // 6a. Polaris RZR Pro R 4 (4-seater)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    (
      t === "rzr-pro-r-4" ||
      t === "pro-r-4" ||
      t === "pro r 4" ||
      t.includes("pro-r-4") ||
      t.includes("pro r 4") ||
      /\bpro[-_\s]*r[-_\s]*4\b/i.test(t)
    )
  ) {
    return "pror-4";
  }

  // 6b. Polaris RZR Pro R (2-seater)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    (
      t === "rzr-pro-r" ||
      t === "pro-r" ||
      t === "pro r" ||
      t.includes("pro-r") ||
      t.includes("pro r") ||
      /\bpro[-_\s]*r\b/i.test(t)
    ) &&
    !is4SeaterToken(t)
  ) {
    return "pror";
  }

  // 6c. Polaris RZR Pro S 4 (4-seater)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    (
      t === "rzr-pro-s-4" ||
      t === "pro-s-4" ||
      t === "pro s 4" ||
      t.includes("pro-s-4") ||
      t.includes("pro s 4") ||
      /\bpro[-_\s]*s[-_\s]*4\b/i.test(t)
    )
  ) {
    return "pro-s-4";
  }

  // 6d. Polaris RZR Pro S (2-seater)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    (
      t === "rzr-pro-s" ||
      t === "pro-s" ||
      t === "pro s" ||
      t.includes("pro-s") ||
      t.includes("pro s") ||
      /\bpro[-_\s]*s\b/i.test(t)
    ) &&
    !is4SeaterToken(t)
  ) {
    return "pro-s";
  }

  // 7a. Polaris RZR Pro XP 4 (4-seater)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    (
      t === "rzr-pro-xp-4" ||
      t === "pro-xp-4" ||
      t === "pro xp 4" ||
      t.includes("pro-xp-4") ||
      t.includes("pro xp 4") ||
      /\bpro[-_\s]*xp[-_\s]*4\b/i.test(t)
    )
  ) {
    return "proxp-4";
  }

  // 7b. Polaris RZR Pro XP (2-seater)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    (
      t === "rzr-pro-xp" ||
      t === "pro-xp" ||
      t === "pro xp" ||
      t.includes("pro-xp") ||
      t.includes("pro xp") ||
      /\bpro[-_\s]*xp\b/i.test(t)
    ) &&
    !is4SeaterToken(t)
  ) {
    return "proxp";
  }

  // 8a. Polaris Turbo R 4 / Pro Turbo R 4 (4-seater)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    !t.includes("canam") &&
    (
      t === "rzr-turbo-r-4" ||
      t === "polaris-turbo-r-4" ||
      t === "turbo-r-4" ||
      t === "turbo r 4" ||
      t.includes("turbo r 4") ||
      t.includes("turbo-r-4") ||
      /\b(rzr[-_\s]*)?turbo[-_\s]*r[-_\s]*4\b/i.test(t)
    )
  ) {
    return "turbor-4";
  }

  // 8b. Polaris Turbo R / Pro Turbo R (2-seater)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    !t.includes("canam") &&
    (
      t === "rzr-turbo-r" ||
      t === "polaris-turbo-r" ||
      t === "turbo-r" ||
      t === "turbo r" ||
      t.includes("rzr turbo r") ||
      t.includes("polaris turbo r") ||
      /\b(rzr[-_\s]*)?turbo[-_\s]*r\b/i.test(t)
    ) &&
    !is4SeaterToken(t)
  ) {
    return "turbor";
  }

  // 9a. Kawasaki KRX4 1000 (4-seater)
  if (
    t === "krx4" ||
    t === "krx-4" ||
    t === "krx 4" ||
    t.includes("krx4") ||
    /\bkrx[-_\s]?4\b/i.test(t)
  ) {
    return "krx4";
  }

  // 9b. Kawasaki KRX 1000 (2-seater)
  if (
    t === "krx" ||
    t === "krx-1000" ||
    t === "krx 1000" ||
    t.includes("krx 1000") ||
    /\bkrx(\s*1000)?\b/i.test(t)
  ) {
    return "krx1000";
  }

  // 10. Honda Talon
  if (
    t === "talon" ||
    t === "talon-1000" ||
    t === "talon 1000" ||
    t.includes("talon") ||
    /\btalon(\s*1000)?\b/i.test(t)
  ) {
    return "talon";
  }

  // 10b. Polaris RZR XP 4 Turbo / XP 4 Turbo S (4-seater Turbo — strictly distinct from naturally aspirated XP 1000!)
  if (
    !t.includes("pro") &&
    !t.includes("turbo-r") &&
    !t.includes("turbo r") &&
    !t.includes("turbor") &&
    (t.includes("turbo") || /\bxpt\b/i.test(t)) &&
    (/\b4\b/i.test(t) || t.includes("-4") || t.includes(" 4") || t.includes("max") || t.includes("crew")) &&
    (t.includes("rzr") || t.includes("xp") || /\bxpt\b/i.test(t))
  ) {
    return "rzr-xp-4-turbo";
  }

  // 10c. Polaris RZR XP Turbo / XP Turbo S / XPT (2-seater Turbo — strictly distinct from naturally aspirated XP 1000!)
  if (
    !t.includes("pro") &&
    !t.includes("turbo-r") &&
    !t.includes("turbo r") &&
    !t.includes("turbor") &&
    !t.includes("-4") &&
    !t.includes(" 4") &&
    !t.includes("max") &&
    !t.includes("crew") &&
    !/\b4\b/i.test(t) &&
    (t.includes("turbo") || /\bxpt\b/i.test(t)) &&
    (t.includes("rzr") || t.includes("xp") || /\bxpt\b/i.test(t))
  ) {
    return "rzr-xp-turbo";
  }

  // 11a. Polaris RZR XP 4 (4-seater naturally aspirated XP 1000 / XP 4 1000 — NOT Turbo, NOT Pro)
  if (
    !t.includes("pro") &&
    !t.includes("turbo") &&
    !/\bxpt\b/i.test(t) &&
    (/\b4\b/i.test(t) || t.includes("-4") || t.includes(" 4") || t.includes("max") || t.includes("crew")) &&
    (t.includes("rzr-xp") || t.includes("rzr xp") || (t.includes("rzr") && t.includes("xp")) || /\bxp[-_\s]*4[-_\s]*1000\b/i.test(t))
  ) {
    return "rzr-xp-4";
  }

  // 11b. Polaris RZR XP (2-seater naturally aspirated XP 1000 / XP S 1000 — NOT Turbo, NOT Pro)
  if (
    !t.includes("pro") &&
    !t.includes("turbo") &&
    !/\bxpt\b/i.test(t) &&
    !t.includes("-4") &&
    !t.includes(" 4") &&
    !t.includes("max") &&
    !t.includes("crew") &&
    !/\b4\b/i.test(t) &&
    (t.includes("rzr-xp") || t.includes("rzr xp") || (t.includes("rzr") && t.includes("xp")) || /\bxp[-_\s]*(?:s[-_\s]*)?1000\b/i.test(t))
  ) {
    return "rzr-xp";
  }

  return null;
}

export type VehicleFamily =
  | "rzr-pro"
  | "rzr-xp-turbo"
  | "rzr-xp"
  | "maverick-x3"
  | "maverick-r"
  | "canam-defender"
  | "canam-commander"
  | "cfmoto-z10"
  | "cfmoto-z950"
  | "cfmoto-z1000"
  | "kawasaki-krx"
  | "honda-talon"
  | "segway-villain";

/**
 * Detects the macro vehicle family for strict cross-family isolation.
 * Prevents non-compatible families (e.g. Polaris RZR PRO vs RZR XP Turbo vs RZR XP 1000, Can-Am Maverick R vs X3)
 * from ever cross-matching or polluting filtered views.
 */
export function getVehicleFamily(token: string): VehicleFamily | null {
  const t = token.toLowerCase().trim();
  if (!t || t === "all" || t.includes("universal")) return null;

  // 1. Polaris RZR PRO Family (Pro XP, Pro R, Pro S, Turbo R)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    (
      t === "rzr pro" ||
      t === "rzr-pro" ||
      t === "rzr pro 2025+" ||
      t === "rzr-pro-2025+" ||
      t.includes("rzr-pro") ||
      t.includes("rzr pro") ||
      t.includes("pro-xp") ||
      t.includes("pro xp") ||
      t.includes("proxp") ||
      t.includes("pro-r") ||
      t.includes("pro r") ||
      t.includes("pror") ||
      t.includes("pro-s") ||
      t.includes("pro s") ||
      t.includes("turbo-r") ||
      t.includes("turbo r") ||
      t.includes("turbor") ||
      /\bpro[-_\s]*(xp|r|s)\b/i.test(t) ||
      /\bturbo[-_\s]*r\b/i.test(t)
    )
  ) {
    return "rzr-pro";
  }

  // 2a. Polaris RZR XP Turbo Family (XP Turbo, XP 4 Turbo, XP Turbo S, XPT — strictly separate from NA XP 1000!)
  if (
    !t.includes("maverick") &&
    !t.includes("can-am") &&
    !t.includes("pro") &&
    !t.includes("turbo-r") &&
    !t.includes("turbo r") &&
    !t.includes("turbor") &&
    (t.includes("turbo") || /\bxpt\b/i.test(t)) &&
    (
      t.includes("rzr-xp") ||
      t.includes("rzr xp") ||
      t.includes("xp-turbo") ||
      t.includes("xp turbo") ||
      t.includes("xp-4-turbo") ||
      t.includes("xp 4 turbo") ||
      t.includes("turbo-s") ||
      t.includes("turbo s") ||
      /\bxpt\b/i.test(t) ||
      (t.includes("rzr") && t.includes("turbo"))
    )
  ) {
    return "rzr-xp-turbo";
  }

  // 2b. Polaris RZR XP Family (Naturally Aspirated XP 1000, XP 4 1000, XP S 1000 — NOT Turbo, NOT Pro)
  if (
    !t.includes("pro") &&
    !t.includes("turbo") &&
    !/\bxpt\b/i.test(t) &&
    (
      t === "rzr xp" ||
      t === "rzr-xp" ||
      t.includes("rzr-xp") ||
      t.includes("rzr xp") ||
      t.includes("xp-1000") ||
      t.includes("xp 1000") ||
      t.includes("xp1000") ||
      t.startsWith("rzr-xp") ||
      /\brzr[-_\s]*xp\b/i.test(t) ||
      /\bxp[-_\s]*(?:s[-_\s]*)?1000\b/i.test(t)
    )
  ) {
    return "rzr-xp";
  }

  // 3. Can-Am Maverick R
  if (
    t === "maverick-r" ||
    t === "maverick r" ||
    t.includes("maverick-r") ||
    t.includes("maverick r") ||
    /\bmaverick[-_\s]?r\b/i.test(t)
  ) {
    return "maverick-r";
  }

  // 4. Can-Am Maverick X3
  if (
    !t.includes("maverick-r") &&
    !t.includes("maverick r") &&
    (
      t === "x3" ||
      t === "can-amx3" ||
      t === "maverick-x3" ||
      t === "maverick x3" ||
      t.includes("x3") ||
      t.includes("maverick-x3") ||
      t.includes("maverick x3") ||
      /\b(can-am\s+)?(maverick[-_\s]?)?x3\b/i.test(t)
    )
  ) {
    return "maverick-x3";
  }

  // 5. Can-Am Defender
  if (t === "defender" || t.includes("defender") || t.includes("traxter") || /\bdefender\b/i.test(t)) {
    return "canam-defender";
  }

  // 6. Can-Am Commander
  if ((t === "commander" || t.includes("commander")) && !t.includes("power commander")) {
    return "canam-commander";
  }

  // 7. CFMOTO Z10
  if (
    !t.includes("1000") &&
    !t.includes("950") &&
    (
      t === "z10" ||
      t === "z10-4" ||
      t.includes("zforce-z10") ||
      t.includes("zforce z10") ||
      t.includes("cfmoto z10") ||
      /\b(zforce\s+)?z10\b/i.test(t)
    )
  ) {
    return "cfmoto-z10";
  }

  // 8. CFMOTO Z950
  if (t.includes("950") || t.includes("z950") || /\bz950\b/i.test(t)) {
    return "cfmoto-z950";
  }

  // 9. CFMOTO Z1000
  if (t.includes("1000") && (t.includes("zforce") || t.includes("z1000") || /\bz1000\b/i.test(t))) {
    return "cfmoto-z1000";
  }

  // 10. Kawasaki KRX
  if (t.includes("krx") || /\bkrx\b/i.test(t)) {
    return "kawasaki-krx";
  }

  // 11. Honda Talon
  if (t.includes("talon") || /\btalon\b/i.test(t)) {
    return "honda-talon";
  }

  // 12. Segway Villain
  if (t.includes("villain") || t.includes("sx10") || /\bvillain\b/i.test(t)) {
    return "segway-villain";
  }

  return null;
}

/**
 * Splits compound vehicle compatibility labels (e.g. "CFMOTO ZForce Z10 & Z10-4 (2026+)",
 * "ZForce 950 Sport / Sport-4", "Polaris RZR XP 1000 / XP 4 1000", "Maverick X3 / MAX")
 * into individual model tokens while inheriting brand/model prefixes onto short suffixes.
 */
function expandCompoundVehicleTokens(raw: string): string[] {
  const trimmed = (raw || "").trim();
  if (!trimmed) return [];

  // Strip trailing/inline year ranges or width/HP parentheticals like "(2026+)", "(2017-2027)", "(64\" / 72\")"
  const stripped = trimmed
    .replace(/\s*\([^)]*(?:\d{4}|64|72|hp|dct)[^)]*\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const base = stripped || trimmed;

  // Only split when an explicit compound separator is present
  if (!/[&/+,]/.test(base)) {
    return [base];
  }

  const rawParts = base
    .split(/\s*(?:&|\/|\+|,)\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !/^\d{4}\+?$/.test(p) && !/^\d{2}["']?$/.test(p));

  if (rawParts.length <= 1) {
    return [base];
  }

  const primary = rawParts[0];
  const primaryWords = primary.split(/\s+/).filter(Boolean);
  const expanded: string[] = [primary];

  for (let i = 1; i < rawParts.length; i++) {
    const part = rawParts[i];
    // If part is already a standalone recognizable platform (e.g. "Z10-4", "X3 MAX"), include directly
    if (detectVehiclePlatform(part)) {
      expanded.push(part);
      continue;
    }

    // Inherit prefix from primary token for short variants like "MAX", "Sport-4", "XP 4 1000"
    const partFirstWord = (part.split(/[\s-]+/)[0] || "").toLowerCase();
    const matchIdx = primaryWords.findIndex(
      (w) => w.toLowerCase().replace(/[^a-z0-9]/g, "") === partFirstWord.replace(/[^a-z0-9]/g, "")
    );
    if (matchIdx > 0) {
      expanded.push(`${primaryWords.slice(0, matchIdx).join(" ")} ${part}`.trim());
    } else {
      expanded.push(`${primary} ${part}`.trim());
    }
    expanded.push(part);
  }

  return Array.from(new Set(expanded.filter(Boolean)));
}

/**
 * Standardized vehicle and platform compatibility matcher.
 * Uses canonical platform aliases and whole-token matching to strictly prevent false
 * cross-brand, cross-platform, or 2-seater vs 4-seater collisions.
 */
export function isPlatformOrVehicleMatch(compItem: string, targetToken: string): boolean {
  const rawC = (compItem || "").toLowerCase().trim();
  const rawTarget = (targetToken || "").toLowerCase().trim();
  if (!rawC || !rawTarget) return false;
  if (rawC === "all" || rawTarget === "all") return true;
  if (rawC.includes("universal") || rawTarget.includes("universal")) return true;

  // STRICT RULE: Vehicle manufacturer brand names (Can-Am, Polaris, CFMOTO, etc.)
  // are BRANDS, NEVER individual vehicle models or platforms! They must NEVER match as platforms!
  if (isVehicleBrand(rawC) || isVehicleBrand(rawTarget)) {
    return false;
  }

  const compParts = expandCompoundVehicleTokens(compItem);
  const targetParts = expandCompoundVehicleTokens(targetToken);

  return compParts.some((cp) =>
    targetParts.some((tp) => matchSinglePlatformOrVehicle(cp, tp))
  );
}

function matchSinglePlatformOrVehicle(compItem: string, targetToken: string): boolean {
  const c = compItem.toLowerCase().trim();
  const target = targetToken.toLowerCase().trim();
  if (!c || !target) return false;
  if (c === "all" || target === "all") return true;
  if (c.includes("universal") || target.includes("universal")) return true;

  // STRICT RULE: Vehicle manufacturer brand names (Can-Am, Polaris, CFMOTO, etc.)
  // are BRANDS, NEVER individual vehicle models or platforms! They must NEVER match as platforms!
  if (isVehicleBrand(c) || isVehicleBrand(target)) {
    return false;
  }

  if (c === target) return true;

  // STRICT SEPARATION: 2-Seater vs 4-Seater (MAX / Crew / -4)
  // A product built specifically for a 2-seater must NEVER match a 4-seater target vehicle, and vice versa.
  if (
    (is4SeaterToken(c) && is2SeaterToken(target)) ||
    (is2SeaterToken(c) && is4SeaterToken(target))
  ) {
    return false;
  }

  // STRICT SEPARATION: Macro Vehicle Families (RZR PRO vs RZR XP, Maverick R vs X3, Z10 vs Z950 vs Z1000, etc.)
  const famC = getVehicleFamily(c);
  const famTarget = getVehicleFamily(target);
  if (famC && famTarget && famC !== famTarget) {
    return false;
  }

  // Cross-family negative guards when one token has a recognized family:
  if (famC && !famTarget) {
    if (famC === "rzr-pro" && (target.includes("rzr-xp") || target.includes("rzr xp") || /\brzr[-_\s]*xp\b/i.test(target))) return false;
    if (famC === "rzr-xp" && (target.includes("pro") || target.includes("turbo") || /\bxpt\b/i.test(target))) return false;
    if (famC === "rzr-xp-turbo" && (target.includes("pro") || target.includes("turbo-r") || target.includes("turbo r") || (!target.includes("turbo") && !/\bxpt\b/i.test(target) && target.includes("1000")))) return false;
    if (famC === "maverick-r" && (target.includes("x3") || /\bx3\b/i.test(target))) return false;
    if (famC === "maverick-x3" && (target.includes("maverick-r") || target.includes("maverick r") || /\bmaverick[-_\s]?r\b/i.test(target))) return false;
  }

  if (famTarget && !famC) {
    if (famTarget === "rzr-pro" && (c.includes("rzr-xp") || c.includes("rzr xp") || /\brzr[-_\s]*xp\b/i.test(c))) return false;
    if (famTarget === "rzr-xp" && (c.includes("pro") || c.includes("turbo") || /\bxpt\b/i.test(c))) return false;
    if (famTarget === "rzr-xp-turbo" && (c.includes("pro") || c.includes("turbo-r") || c.includes("turbo r") || (!c.includes("turbo") && !/\bxpt\b/i.test(c) && c.includes("1000")))) return false;
    if (famTarget === "maverick-r" && (c.includes("x3") || /\bx3\b/i.test(c))) return false;
    if (famTarget === "maverick-x3" && (c.includes("maverick-r") || c.includes("maverick r") || /\bmaverick[-_\s]?r\b/i.test(c))) return false;
  }

  // STRICT SEPARATION: Can-Am Maverick R vs Can-Am Maverick X3
  // Products designed for Maverick X3 do NOT fit Maverick R, and vice-versa.
  const isMaverickR = (s: string) =>
    s === "maverick-r" ||
    s === "maverick r" ||
    s.includes("maverick-r") ||
    s.includes("maverick r") ||
    /\bmaverick[-_\s]?r\b/i.test(s);

  const isMaverickX3 = (s: string) =>
    !isMaverickR(s) &&
    (
      s === "x3" ||
      s === "can-amx3" ||
      s === "maverick-x3" ||
      s === "maverick x3" ||
      s.includes("x3") ||
      s.includes("maverick-x3") ||
      s.includes("maverick x3") ||
      /\b(can-am\s+)?(maverick[-_\s]?)?x3\b/i.test(s)
    );

  if ((isMaverickR(c) && isMaverickX3(target)) || (isMaverickX3(c) && isMaverickR(target))) {
    return false;
  }

  // STRICT SEPARATION: Z10 (2-seater) vs Z10-4 (4-seater)
  // A product that fits Z10 does NOT automatically fit Z10-4, and vice-versa.
  const isZ10_4 = (s: string) =>
    s === "z10-4" ||
    s === "zforce-z10-4" ||
    s === "zforce z10-4" ||
    s.includes("z10-4") ||
    s.includes("zforce-z10-4") ||
    s.includes("zforce z10-4") ||
    /\b(zforce\s+)?z10[-_\s]?4\b/i.test(s);

  const isZ10_2 = (s: string) =>
    (s === "z10" ||
      s === "zforce-z10" ||
      s === "zforce z10" ||
      s.includes("zforce-z10") ||
      s.includes("zforce z10") ||
      /\b(zforce\s+)?z10\b/i.test(s)) &&
    !isZ10_4(s);

  if ((isZ10_4(c) && isZ10_2(target)) || (isZ10_2(c) && isZ10_4(target))) {
    return false;
  }

  const platC = detectVehiclePlatform(c);
  const platTarget = detectVehiclePlatform(target);

  // If both have recognized platform families:
  if (platC && platTarget) {
    return platC === platTarget;
  }

  // Cross-platform negative check: if one is explicitly one platform and other explicitly mentions an incompatible one
  if (platC && !platTarget) {
    if (platC.startsWith("maverick-r") && (target.includes("x3") || isMaverickX3(target))) {
      return false;
    }
    if (platC.startsWith("x3") && (target.includes("maverick-r") || isMaverickR(target))) {
      return false;
    }
    if (platC === "z10" && (target.includes("1000") || target.includes("z1000") || target.includes("950") || target.includes("x3") || isZ10_4(target))) {
      return false;
    }
    if (platC === "z10-4" && (target.includes("1000") || target.includes("z1000") || target.includes("950") || target.includes("x3") || isZ10_2(target))) {
      return false;
    }
    if (platC === "z1000" && (/\bz10(-4)?\b/i.test(target) || target.includes("950") || target.includes("x3"))) {
      return false;
    }
    if (platC === "z950" && (target.includes("1000") || target.includes("z1000") || /\bz10(-4)?\b/i.test(target) || target.includes("x3"))) {
      return false;
    }
    if ((platC.startsWith("pro") || platC.startsWith("turbo")) && (target.includes("rzr-xp") || target.includes("rzr xp") || /\brzr[-_\s]*xp\b/i.test(target))) {
      return false;
    }
    if (platC.startsWith("rzr-xp") && (target.includes("pro") || target.includes("turbo-r") || target.includes("turbo r"))) {
      return false;
    }
  }

  if (platTarget && !platC) {
    if (platTarget.startsWith("maverick-r") && (c.includes("x3") || isMaverickX3(c))) {
      return false;
    }
    if (platTarget.startsWith("x3") && (c.includes("maverick-r") || isMaverickR(c))) {
      return false;
    }
    if (platTarget === "z10" && (c.includes("1000") || c.includes("z1000") || c.includes("950") || c.includes("x3") || isZ10_4(c))) {
      return false;
    }
    if (platTarget === "z10-4" && (c.includes("1000") || c.includes("z1000") || c.includes("950") || c.includes("x3") || isZ10_2(c))) {
      return false;
    }
    if (platTarget === "z1000" && (/\bz10(-4)?\b/i.test(c) || c.includes("950") || c.includes("x3"))) {
      return false;
    }
    if (platTarget === "z950" && (c.includes("1000") || c.includes("z1000") || /\bz10(-4)?\b/i.test(c) || c.includes("x3"))) {
      return false;
    }
    if ((platTarget.startsWith("pro") || platTarget.startsWith("turbo")) && (c.includes("rzr-xp") || c.includes("rzr xp") || /\brzr[-_\s]*xp\b/i.test(c))) {
      return false;
    }
    if (platTarget.startsWith("rzr-xp") && (c.includes("pro") || c.includes("turbo-r") || c.includes("turbo r"))) {
      return false;
    }
  }

  const cNorm = c.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  const targetNorm = target.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (cNorm === targetNorm) return true;

  // Protect against generic single-character or short substring collisions (e.g. standalone "x" or "r")
  if (cNorm.length <= 2 || targetNorm.length <= 2) {
    return cNorm === targetNorm;
  }

  const escapeRegex = (s: string) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
  const targetInComp = new RegExp(`(^|[\\s\\-_/])${escapeRegex(targetNorm)}($|[\\s\\-_/])`, "i").test(cNorm);
  if (targetInComp) return true;

  const compInTarget = new RegExp(`(^|[\\s\\-_/])${escapeRegex(cNorm)}($|[\\s\\-_/])`, "i").test(targetNorm);
  if (compInTarget) return true;

  return false;
}

/**
 * Format model and year fitment cleanly (e.g. CFMOTO ZForce Z10 (2026+), Can-Am Maverick X3 (2019-2027)).
 */
export function formatModelWithYear(compToken: string): string {
  const token = compToken.toLowerCase().trim();
  if (
    token === "all" ||
    token === "universal" ||
    token.includes("universal")
  ) {
    return "Universal";
  }
  if (token === "zforce-z10-4" || token === "z10-4" || token === "cfmoto z10-4") {
    return "CFMOTO ZForce Z10-4 (2026+)";
  }
  if (token === "zforce-z10" || token === "z10" || token === "cfmoto z10") {
    return "CFMOTO ZForce Z10 (2026+)";
  }
  if (
    token === "maverick-r-max" ||
    token.includes("maverick-r-max") ||
    token.includes("maverick r max") ||
    /\bmaverick[-_\s]?r[-_\s]?max\b/i.test(token)
  ) {
    return "Can-Am Maverick R MAX (2024+)";
  }
  if (token === "maverick-r" || token.includes("maverick-r") || token.includes("maverick r") || /\bmaverick[-_\s]?r\b/i.test(token)) {
    return "Can-Am Maverick R (2024+)";
  }
  if (
    token === "x3-max" ||
    token.includes("x3-max") ||
    token.includes("x3 max") ||
    token.includes("maverick x3 max") ||
    token.includes("maverick-x3-max")
  ) {
    return "Can-Am Maverick X3 MAX (2017-2027)";
  }
  if (token === "can-amx3" || token === "x3" || token.includes("maverick x3") || token === "maverick-x3") {
    return "Can-Am Maverick X3 (2017-2027)";
  }
  if (token === "zforce-950-sport-4" || token === "z950-4") {
    return "CFMOTO ZForce 950 Sport-4 (2023-2027)";
  }
  if (token === "zforce-950-sport" || token === "z950" || token === "zforce-950") {
    return "CFMOTO ZForce 950 Sport (2023-2027)";
  }
  if (token === "zforce-1000" || token === "z1000") {
    return "CFMOTO ZForce 1000 Sport R (2022-2026)";
  }
  if (token === "villain-sx10" || token === "sx10") {
    return "Segway Villain SX10 (2022-2027)";
  }
  return compToken;
}

/**
 * Format a full compatibility array cleanly.
 */
export function formatCompListWithYears(compList?: string[]): string {
  if (!compList || compList.length === 0) return "Universal";
  const list = compList.map((c) => c.toLowerCase().trim());
  if (list.includes("all") || list.some((c) => c === "universal" || c.includes("universal"))) {
    return "Universal";
  }
  const hasZ10 = list.some((c) => c === "z10" || c === "zforce-z10");
  const hasZ10_4 = list.some((c) => c === "z10-4" || c === "zforce-z10-4");
  if (hasZ10 && hasZ10_4) {
    return "CFMOTO ZForce Z10 & Z10-4 (2026+)";
  }
  if (hasZ10) {
    return "CFMOTO ZForce Z10 (2026+)";
  }
  if (hasZ10_4) {
    return "CFMOTO ZForce Z10-4 (2026+)";
  }

  const hasMavR = list.some((c) => is2SeaterToken(c) && (c.includes("maverick-r") || c.includes("maverick r") || /\bmaverick[-_\s]?r\b/i.test(c)));
  const hasMavRMax = list.some((c) => is4SeaterToken(c) && (c.includes("maverick-r") || c.includes("maverick r") || /\bmaverick[-_\s]?r\b/i.test(c)));
  if (hasMavR && hasMavRMax) {
    return "Can-Am Maverick R & Maverick R MAX (2024+)";
  }
  if (hasMavRMax) {
    return "Can-Am Maverick R MAX (2024+)";
  }
  if (hasMavR) {
    return "Can-Am Maverick R (2024+)";
  }

  const hasX3 = list.some((c) => is2SeaterToken(c) && (c === "can-amx3" || c === "x3" || c.includes("maverick-x3") || c.includes("maverick x3") || c.startsWith("x3") || /\bx3\b/i.test(c)));
  const hasX3Max = list.some((c) => is4SeaterToken(c) && (c.includes("x3") || c.includes("maverick-x3") || c.includes("maverick x3")));
  if (hasX3 && hasX3Max) {
    return "Can-Am Maverick X3 & Maverick X3 MAX (2017-2027)";
  }
  if (hasX3Max) {
    return "Can-Am Maverick X3 MAX (2017-2027)";
  }
  if (hasX3) {
    return "Can-Am Maverick X3 (2017-2027)";
  }

  return compList.map(formatModelWithYear).join(", ");
}

/**
 * Normalizes an audio path to ensure it is absolute and properly prefixed.
 */
export function normalizeAudioUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  if (trimmed.startsWith("/")) return trimmed;
  if (trimmed.startsWith("audio/")) return `/${trimmed}`;
  if (trimmed.startsWith("uploads/")) return `/${trimmed}`;
  return `/audio/${trimmed}`;
}

/**
 * Normalizes a video path to ensure it is absolute and properly prefixed.
 */
export function normalizeVideoUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  if (trimmed.startsWith("/")) return trimmed;
  if (trimmed.startsWith("videos/")) return `/${trimmed}`;
  if (trimmed.startsWith("uploads/")) return `/${trimmed}`;
  return `/videos/${trimmed}`;
}

/**
 * Resolves the display image for a vehicle registered in the garage.
 * If no vehicle-specific image exists, falls back to the official company logo as requested.
 */
export function resolveVehicleImage(v?: {
  imageUrl?: string | null;
  modelSlug?: string | null;
  modelName?: string | null;
  brandSlug?: string | null;
  brandName?: string | null;
  brandDefaultVehicleImageUrl?: string | null;
} | null): string {
  if (!v) return "/images/logo.png";

  // 1. Explicit valid vehicle image
  if (
    v.imageUrl &&
    typeof v.imageUrl === "string" &&
    v.imageUrl.trim() &&
    v.imageUrl !== "null" &&
    v.imageUrl !== "undefined"
  ) {
    return v.imageUrl.trim();
  }

  // 2. Explicit brand default vehicle image
  if (
    v.brandDefaultVehicleImageUrl &&
    typeof v.brandDefaultVehicleImageUrl === "string" &&
    v.brandDefaultVehicleImageUrl.trim() &&
    v.brandDefaultVehicleImageUrl !== "null" &&
    v.brandDefaultVehicleImageUrl !== "undefined"
  ) {
    return v.brandDefaultVehicleImageUrl.trim();
  }

  const slug = (v.modelSlug || "").toLowerCase().trim();
  const name = (v.modelName || "").toLowerCase().trim();
  const bSlug = (v.brandSlug || "").toLowerCase().trim();
  const bName = (v.brandName || "").toLowerCase().trim();

  // 3. Known SXS Model Front / Action Images
  // CFMOTO Z10 (2-seater and 4-seater)
  if (slug === "zforce-z10" || slug === "zforce-z10-4" || slug === "z10" || slug === "z10-4" || name.includes("z10")) {
    return "/images/sxs/z10_front.png";
  }

  // Can-Am Maverick X3
  if (slug === "can-amx3" || slug === "x3" || slug.includes("x3") || name.includes("x3") || name.includes("maverick")) {
    return "/images/sxs/canam_x3_front.png";
  }

  // Polaris RZR Pro R
  if (slug.includes("pro-r") || slug.includes("pror") || name.includes("pro r")) {
    return "/images/sxs/polaris_pror_front.png";
  }

  // Segway Villain
  if (slug.includes("villain") || slug.includes("sx10") || name.includes("villain")) {
    return "/images/sxs/segway_sxs.png";
  }

  // CFMOTO ZForce 1000 Sport R
  if (slug === "zforce-1000" || slug.includes("1000") || name.includes("1000")) {
    return "https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80";
  }

  // CFMOTO ZForce 950 Sport
  if (slug === "zforce-950-sport" || slug.includes("950") || name.includes("950")) {
    return "https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=800&q=80";
  }

  // 4. Fallback to Brand default image in SXS_BRANDS
  const sxsBrand = SXS_BRANDS.find(
    (b) => b.slug === bSlug || b.id === bSlug || b.title.toLowerCase() === bName
  );
  if (sxsBrand?.sxsImageUrl) {
    return sxsBrand.sxsImageUrl;
  }

  // 5. Fallback to brand logo, then company logo
  const bLogo = getBrandLogo(bSlug);
  if (bLogo && bLogo !== "/images/logo.png") {
    return bLogo;
  }
  return "/images/logo.png";
}

export async function getAllProducts(): Promise<ProductItem[]> {
  try {
    if (typeof window === "undefined") {
      try {
        const { prisma } = await import("@/lib/prisma");
        const rows = await prisma.product.findMany({
          where: { isArchived: false },
          include: { category: true },
        });

        if (Array.isArray(rows) && rows.length > 0) {
          return rows.map((p) => {
            let comp: string[] = [];
            if (p.compJson) {
              try {
                comp = JSON.parse(p.compJson);
              } catch {}
            }
            if (comp.length === 0) comp = ["all"];

            let cat: string[] = [];
            if (p.categoryJson) {
              try {
                cat = JSON.parse(p.categoryJson);
              } catch {}
            } else if (p.category?.slug) {
              cat = [p.category.slug];
            } else if (p.category?.nameEs) {
              cat = [p.category.nameEs];
            }
            if (cat.length === 0) cat = ["performance"];

            let imgs: string[] = [];
            if (p.imagesJson) {
              try {
                const parsed = JSON.parse(p.imagesJson);
                if (Array.isArray(parsed)) {
                  parsed.forEach((img: any) => {
                    const s = typeof img === "string" ? img.trim() : "";
                    if (s && !imgs.includes(s)) imgs.push(s);
                  });
                }
              } catch {}
            }
            if (imgs.length === 0 && p.imageUrl && typeof p.imageUrl === "string" && p.imageUrl.trim()) {
              imgs.push(p.imageUrl.trim());
            }
            if (p.parametersJson) {
              try {
                const params = JSON.parse(p.parametersJson);
                if (Array.isArray(params)) {
                  params.forEach((param: any) => {
                    if (Array.isArray(param.options)) {
                      param.options.forEach((opt: any) => {
                        const optImg = typeof opt.imageUrl === "string" ? opt.imageUrl.trim() : "";
                        if (optImg && !imgs.includes(optImg)) imgs.push(optImg);
                      });
                    }
                  });
                }
              } catch {}
            }
            if (imgs.length === 0) imgs = ["/images/logo.png"];

            let modelYearCompatibility: ModelYearFitment[] = [];
            if (p.modelYearCompatibilityJson) {
              try {
                modelYearCompatibility = JSON.parse(p.modelYearCompatibilityJson);
              } catch {}
            }

            const includesInstall = p.isInstallationIncluded ?? true;
            return {
              id: p.sku || p.slug || p.id,
              slug: p.slug || p.sku,
              sku: p.sku,
              p_title: p.nameEs || p.nameEn,
              nameEs: p.nameEs,
              nameEn: p.nameEn,
              description: {
                es: [{ title: "Descripción", content: p.descriptionEs || "" }],
                en: [{ title: "Description", content: p.descriptionEn || "" }],
              },
              price: {
                P_price_D: Number(p.processingPriceD) || 0,
                P_price: Number(p.processingPriceCRC) || 0,
                S_price: Number(p.shippingPriceCRC) || 0,
                I_price: {
                  includes: includesInstall,
                  I_price: includesInstall ? 0 : (Number(p.installationPriceCRC) || 0),
                },
                profit: Number(p.profitCRC) || 0,
                T_price: Number(p.priceCRC) || 0,
                T_price_D: p.totalPriceD || "calculate in checkout",
                iva: {
                  rate: Number(p.ivaPercent) || 13,
                  amount: Number(p.ivaCRC) || 0,
                },
              },
              priceCRC: Number(p.priceCRC) || 0,
              comp,
              category: cat,
              brand: [p.brandName || "ZxZ Performance"],
              imgs,
              imageUrl: p.imageUrl || imgs[0],
              vids: [],
              audios: [],
              requirements: p.requirements,
              homeInstallation: p.homeInstallationAvailable !== false,
              modelYearCompatibility,
            } as ProductItem;
          });
        }
      } catch (dbErr) {
        console.error("Error querying products from Prisma in getAllProducts:", dbErr);
      }
    }

    const products: any[] = (rawProductsData || []) as any[];
    
    if (!Array.isArray(products) || products.length === 0) return [];

    return products.map((item, idx) => {
      const id = item.id || `prod-${idx + 1}`;
      const slug = item.slug || id;

      // Normalize string or array for imgs
      const rawImgs = Array.isArray(item.imgs)
        ? item.imgs
        : typeof item.imgs === "string" && item.imgs.trim()
        ? [item.imgs.trim()]
        : [];
      const imgs = rawImgs.map((img: string) => {
        if (img.startsWith("/") || img.startsWith("http")) return img;
        return `/products/${img}`;
      });

      // Normalize string or array for audios
      const rawAudios = Array.isArray(item.audios)
        ? item.audios
        : typeof item.audios === "string" && item.audios.trim()
        ? [item.audios.trim()]
        : [];
      const audios: string[] = rawAudios.map((aud: string) => normalizeAudioUrl(aud)).filter(Boolean);

      // Normalize string or array for vids
      const rawVids = Array.isArray(item.vids)
        ? item.vids
        : typeof item.vids === "string" && item.vids.trim()
        ? [item.vids.trim()]
        : [];
      const vids: string[] = rawVids.map((v: string) => normalizeVideoUrl(v)).filter(Boolean);

      // Normalize price
      const priceObj = item.price || {};
      const includesInstall =
        priceObj.I_price?.includes === true ||
        priceObj.I_price?.includes === "true";

      const normalizedPrice: ProductPrice = {
        P_price_D: Number(priceObj.P_price_D) || 0,
        P_price: Number(priceObj.P_price) || 0,
        S_price: Number(priceObj.S_price) || 0,
        I_price: {
          includes: includesInstall,
          I_price: includesInstall ? 0 : (Number(priceObj.I_price?.I_price) || 0),
        },
        profit: Number(priceObj.profit) || 0,
        T_price: Number(priceObj.T_price) || 0,
        T_price_D: priceObj.T_price_D,
      };

      // Reviews: if empty or no reviews submitted, set to null so stars render empty
      let reviewsObj: { stars: number; count?: number } | null = null;
      if (
        typeof item.reviews === "object" &&
        item.reviews !== null &&
        typeof item.reviews.stars === "number" &&
        item.reviews.stars > 0
      ) {
        reviewsObj = {
          stars: item.reviews.stars,
          count: item.reviews.count,
        };
      }

      // Brand normalization: always normalize Bikeman to Bikeman Performance
      const rawBrands = Array.isArray(item.brand)
        ? item.brand
        : typeof item.brand === "string"
        ? [item.brand]
        : [];
      const brand = normalizeBrandList(rawBrands);

      // Model & Year Compatibility list
      let modelYearCompatibility: ModelYearFitment[] = [];
      const rawFitments = item.modelYearCompatibility || item.yearCompatibility || item.compatibilities;
      if (Array.isArray(rawFitments) && rawFitments.length > 0) {
        modelYearCompatibility = rawFitments.map((fit: any) => ({
          make: fit.make || fit.brand || fit.brandSlug || undefined,
          model: fit.model || fit.modelSlug || fit.name || "",
          years: fit.years || (fit.yearFrom && fit.yearTo ? (fit.yearFrom === fit.yearTo ? String(fit.yearFrom) : `${fit.yearFrom} - ${fit.yearTo}`) : ""),
          yearFrom: fit.yearFrom ? Number(fit.yearFrom) : undefined,
          yearTo: fit.yearTo ? Number(fit.yearTo) : undefined,
          trim: fit.trim || fit.version || undefined,
          fitmentType: fit.fitmentType || fit.type || "Direct Bolt-On",
          notes: fit.notes || undefined,
        }));
      } else if (Array.isArray(item.comp) && item.comp.length > 0) {
        if (item.comp.includes("all")) {
          modelYearCompatibility = [
            {
              make: "Universal",
              model: "Todos los modelos SXS / All SXS Models",
              years: "Todos los Años / All Years",
              fitmentType: "Universal Fit",
              notes: "Compatible con plataformas UTV, SXS y ATV",
            },
          ];
        } else {
          modelYearCompatibility = item.comp.map((c: string) => {
            const cLower = c.toLowerCase().trim();
            if (cLower.includes("z10")) {
              return {
                make: "CFMOTO",
                model: cLower.includes("4") ? "ZForce Z10-4" : "ZForce Z10",
                years: "2026+",
                yearFrom: 2026,
                fitmentType: "Direct Bolt-On",
                notes: "Calce directo sin modificaciones",
              };
            }
            if (cLower.includes("x3")) {
              return {
                make: "CAN-AM",
                model: "Maverick X3",
                years: "2016-2022",
                yearFrom: 2016,
                yearTo: 2022,
                fitmentType: "Direct Bolt-On",
                notes: "Calce directo",
              };
            }
            return {
              make: "SXS",
              model: c.toUpperCase(),
              years: "2020 - 2026",
              fitmentType: "Direct Fit",
            };
          });
        }
      }

      return {
        ...item,
        id,
        slug,
        comp: Array.isArray(item.comp)
          ? item.comp
          : typeof item.comp === "string"
          ? [item.comp]
          : [],
        category: Array.isArray(item.category)
          ? item.category
          : typeof item.category === "string"
          ? [item.category]
          : [],
        brand,
        imgs,
        vids,
        audios,
        price: normalizedPrice,
        requirements:
          item.requirements === "null" || !item.requirements
            ? null
            : item.requirements,
        reviews: reviewsObj,
        homeInstallation: item.homeInstallation !== false,
        modelYearCompatibility,
      };
    });
  } catch (err) {
    console.error("Error reading products.json:", err);
    return [];
  }
}

export async function getProductBySlug(slugOrId: string): Promise<ProductItem | null> {
  const products = await getAllProducts();
  return (
    products.find(
      (p) =>
        p.slug.toLowerCase() === slugOrId.toLowerCase() ||
        p.id.toLowerCase() === slugOrId.toLowerCase()
    ) || null
  );
}


export interface FilterOptions {
  q?: string;
  category?: string;
  brand?: string;
  comp?: string;
  sxs?: string;
  vehicleModel?: string;
  sort?: "price-asc" | "price-desc" | "stars" | "relevant";
}

export async function searchAndFilterProducts(options: FilterOptions = {}): Promise<{
  products: ProductItem[];
  total: number;
  categories: string[];
  brands: string[];
}> {
  const allProducts = await getAllProducts();

  // Extract all unique categories present in the products
  const categorySet = new Set<string>();
  allProducts.forEach((p) => {
    p.category.forEach((cat) => categorySet.add(cat.trim()));
  });
  const categories = Array.from(categorySet);

  // Filter products by search query, category, comp, and vehicleModel FIRST
  // to dynamically compute matching brands for the current search
  const queryMatchedProducts = allProducts.filter((product) => {
    // 1. Text Search (q) with brand disambiguation, unit exclusion, and relevance scoring
    if (options.q && options.q.trim()) {
      const searchRes = evaluateProductSearch(product, options.q);
      if (!searchRes.matches) return false;
    }

    // 2. Category filter
    if (options.category && options.category.toLowerCase() !== "all") {
      const targetCat = options.category.toLowerCase();
      const hasCategory = product.category.some((c) => {
        const cLower = c.toLowerCase();
        if (targetCat === "skit plates" || targetCat === "skid plates") {
          return cLower.includes("skit") || cLower.includes("skid");
        }
        return cLower === targetCat || cLower.includes(targetCat);
      });
      if (!hasCategory) return false;
    }

    // 3. Compatibility filter (SXS)
    if (options.comp && options.comp.toLowerCase() !== "all") {
      const targetComp = options.comp.toLowerCase();
      const isUniversal = isUniversalFit(product.comp);
      const matchesSxs = product.comp.some((c) =>
        c.toLowerCase().includes(targetComp)
      );
      if (!isUniversal && !matchesSxs) return false;
    }

    // 4. Active Vehicle Compatibility
    if (options.vehicleModel) {
      const vehicleLower = options.vehicleModel.toLowerCase().trim();
      const isUniversal = isUniversalFit(product.comp);

      if (!isUniversal) {
        let matchesVehicle = false;
        if (product.modelYearCompatibility && product.modelYearCompatibility.length > 0) {
          matchesVehicle = product.modelYearCompatibility.some((m) => {
            const fitModel = (m.model || "").toLowerCase().trim();
            if (fitModel === "all" || fitModel.includes("universal")) return true;
            return isPlatformOrVehicleMatch(fitModel, vehicleLower);
          });
        }
        if (!matchesVehicle && product.comp && product.comp.length > 0) {
          matchesVehicle = product.comp.some((c) => isPlatformOrVehicleMatch(c, vehicleLower));
        }
        if (!matchesVehicle) return false;
      }
    }

    // 5. Special by SxS Brand Filter
    if (options.sxs && options.sxs.toLowerCase() !== "all") {
      const targetSxs = options.sxs.toLowerCase().trim();
      const platforms = SXS_BRAND_PLATFORMS[targetSxs] || [targetSxs];
      const isUniversal = isUniversalFit(product.comp);

      const descText = extractDescriptionText(product.description).toLowerCase();
      const titleLower = product.p_title.toLowerCase();

      const escapeRegex = (s: string) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");

      const matchesSxs = platforms.some((plat) => {
        const platLower = plat.toLowerCase();
        const compMatch = product.comp && product.comp.some((c) =>
          isPlatformOrVehicleMatch(c, platLower)
        );
        if (compMatch) return true;

        const myCompMatch = product.modelYearCompatibility && product.modelYearCompatibility.some((m) =>
          isPlatformOrVehicleMatch(m.model, platLower) || (m.make && doVehicleMakesMatch(m.make, platLower))
        );
        if (myCompMatch) return true;

        // ONLY fallback to title/desc if product has NO compatibility defined anywhere
        if ((!product.comp || product.comp.length === 0) && (!product.modelYearCompatibility || product.modelYearCompatibility.length === 0)) {
          const platRegex = new RegExp(
            `(^|[\\s\\-_/])${escapeRegex(platLower)}($|[\\s\\-_/])`,
            "i"
          );
          if (platRegex.test(titleLower) || platRegex.test(descText)) return true;
        }
        return false;
      });

      if (!isUniversal && !matchesSxs) return false;
    }

    return true;
  });

  // Dynamically compute brands that exist in the matching products
  const matchingBrandsSet = new Set<string>();
  queryMatchedProducts.forEach((p) => {
    p.brand.forEach((b) => matchingBrandsSet.add(normalizeBrandName(b.trim())));
  });
  const brands = Array.from(matchingBrandsSet);

  // Apply brand filter if specified
  let filtered = queryMatchedProducts;
  if (options.brand && options.brand.toLowerCase() !== "all") {
    const targetBrand = normalizeBrandName(options.brand).toLowerCase();
    filtered = filtered.filter((product) =>
      product.brand.some(
        (b) =>
          normalizeBrandName(b).toLowerCase() === targetBrand ||
          b.toLowerCase().includes(targetBrand)
      )
    );
  }

  // Sort
  if (options.sort === "price-asc") {
    filtered.sort((a, b) => a.price.T_price - b.price.T_price);
  } else if (options.sort === "price-desc") {
    filtered.sort((a, b) => b.price.T_price - a.price.T_price);
  } else if (options.sort === "stars") {
    filtered.sort(
      (a, b) => ((b.reviews as any)?.stars || 0) - ((a.reviews as any)?.stars || 0)
    );
  }

  return {
    products: filtered,
    total: filtered.length,
    categories,
    brands,
  };
}

export function normalizeMakeToBrandSlug(make?: string | null): string | null {
  if (!make) return null;
  const m = make.toLowerCase().trim();
  if (m === "can-am" || m === "canam" || m === "can am" || m === "brp") return "can-am";
  if (m === "polaris") return "polaris";
  if (m === "cfmoto" || m === "cf moto" || m === "cf-moto") return "cfmoto";
  if (m === "honda") return "honda";
  if (m === "yamaha") return "yamaha";
  if (m === "segway") return "segway";
  if (m === "kawasaki") return "kawasaki";
  return null;
}

/**
 * Canonical vehicle make/brand comparator.
 * Unlike `isPlatformOrVehicleMatch` (which explicitly rejects brand-only strings),
 * this helper compares manufacturer names/slugs like "CFMOTO" vs "cf-moto" or "Can-Am" vs "canam".
 */
export function doVehicleMakesMatch(makeA?: string | null, makeB?: string | null): boolean {
  const a = (makeA || "").toLowerCase().trim();
  const b = (makeB || "").toLowerCase().trim();
  if (!a || !b) return false;
  if (a === "all" || b === "all" || a.includes("universal") || b.includes("universal")) {
    return true;
  }

  const slugA = normalizeMakeToBrandSlug(a);
  const slugB = normalizeMakeToBrandSlug(b);
  if (slugA && slugB) {
    return slugA === slugB;
  }

  const normA = a.replace(/[^a-z0-9]/g, "");
  const normB = b.replace(/[^a-z0-9]/g, "");
  if (!normA || !normB) return false;
  return normA === normB || normA.includes(normB) || normB.includes(normA);
}

/**
 * Unified product-to-garage-vehicle fitment evaluator used across product pages,
 * catalog cards, and API filters.
 *
 * - Universal products always match.
 * - Structured `modelYearCompatibility` compares make via `doVehicleMakesMatch`,
 *   model via `isPlatformOrVehicleMatch`, and enforces year bounds when valid.
 * - If a structured entry matches the vehicle's make & model but fails ONLY due to year bounds,
 *   that year mismatch is respected (does NOT falsely fall back to `comp`).
 * - If no structured entry covers the vehicle's model (or `modelYearCompatibility` is empty),
 *   falls back cleanly to `product.comp`.
 */
export function isProductCompatibleWithVehicle(
  product: {
    comp?: string[] | null;
    modelYearCompatibility?: Array<{
      make?: string | null;
      model?: string | null;
      yearFrom?: number | null;
      yearTo?: number | null;
    }> | null;
  } | null | undefined,
  vehicle: {
    brandName?: string | null;
    brandSlug?: string | null;
    modelName?: string | null;
    modelSlug?: string | null;
    year?: number | string | null;
  } | null | undefined
): boolean {
  if (!product || !vehicle) return false;

  if (isUniversalFit(product.comp)) return true;

  const vYearNum = Number(vehicle.year);
  const hasValidYear = Number.isFinite(vYearNum) && vYearNum >= 1980 && vYearNum <= 2100;

  const vehicleModelTokens = Array.from(
    new Set(
      [
        vehicle.modelName || "",
        vehicle.modelSlug || "",
        `${vehicle.brandName || ""} ${vehicle.modelName || ""}`.trim(),
        `${vehicle.brandSlug || ""} ${vehicle.modelSlug || ""}`.trim(),
      ]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );

  if (vehicleModelTokens.length === 0) return false;

  const vehicleBrandTokens = [vehicle.brandName || "", vehicle.brandSlug || ""]
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.toLowerCase() !== "all");

  let matchedModelWithYearMismatch = false;

  if (Array.isArray(product.modelYearCompatibility) && product.modelYearCompatibility.length > 0) {
    for (const fit of product.modelYearCompatibility) {
      if (!fit) continue;
      const fitModel = (fit.model || "").trim();
      const fitModelLower = fitModel.toLowerCase();
      const fitMake = (fit.make || "").trim();
      const fitMakeLower = fitMake.toLowerCase();

      if (fitModelLower === "all" || fitModelLower.includes("universal")) {
        return true;
      }

      // Verify vehicle make when both product fitment make and vehicle brand are specified
      if (
        fitMakeLower &&
        fitMakeLower !== "all" &&
        !fitMakeLower.includes("universal") &&
        vehicleBrandTokens.length > 0
      ) {
        const brandMatches = vehicleBrandTokens.some((vb) => doVehicleMakesMatch(fitMake, vb));
        if (!brandMatches) continue;
      }

      // Verify model match
      const modelMatches =
        fitModel.length > 0 &&
        vehicleModelTokens.some((tok) => isPlatformOrVehicleMatch(fitModel, tok));
      if (!modelMatches) continue;

      // Check year bounds if valid vehicle year is provided
      const yFrom = Number(fit.yearFrom);
      const yTo = Number(fit.yearTo);
      const hasFrom = Number.isFinite(yFrom) && yFrom >= 1980 && yFrom <= 2100;
      const hasTo = Number.isFinite(yTo) && yTo >= 1980 && yTo <= 2100;

      if (hasValidYear) {
        if ((hasFrom && vYearNum < yFrom) || (hasTo && vYearNum > yTo)) {
          matchedModelWithYearMismatch = true;
          continue;
        }
      }

      return true;
    }

    // If structured fitment explicitly recognized this vehicle model but rejected its year, honor that rejection
    if (matchedModelWithYearMismatch) {
      return false;
    }
  }

  // Fallback to product.comp tokens (covers products without modelYearCompatibility or with models added in comp)
  if (Array.isArray(product.comp) && product.comp.length > 0) {
    return product.comp.some((c) => {
      if (!c) return false;
      return vehicleModelTokens.some((tok) => isPlatformOrVehicleMatch(c, tok));
    });
  }

  return false;
}

export function normalizeModelSlugToBrandSlug(slug?: string | null): string | null {
  if (!slug) return null;
  const s = slug.toLowerCase().trim();
  if (
    s.startsWith("maverick") ||
    s.startsWith("can-am") ||
    s.startsWith("canam") ||
    s.startsWith("x3") ||
    s.includes("x3") ||
    s.includes("defender") ||
    s.includes("commander")
  ) {
    return "can-am";
  }
  if (
    s.startsWith("rzr") ||
    s.startsWith("polaris") ||
    s.startsWith("pro-r") ||
    s.startsWith("pro-xp") ||
    s.startsWith("turbo-r") ||
    s.includes("ranger") ||
    s.includes("general")
  ) {
    return "polaris";
  }
  if (
    s.startsWith("zforce") ||
    s.startsWith("cforce") ||
    s.startsWith("uforce") ||
    s.startsWith("z10") ||
    s.startsWith("z950") ||
    s.startsWith("z1000") ||
    s.includes("cfmoto")
  ) {
    return "cfmoto";
  }
  if (s.startsWith("talon") || s.startsWith("pioneer") || s.includes("honda")) {
    return "honda";
  }
  if (s.startsWith("yxz") || s.startsWith("wolverine") || s.startsWith("rmax") || s.includes("yamaha")) {
    return "yamaha";
  }
  if (s.startsWith("villain") || s.startsWith("fugleman") || s.includes("segway")) {
    return "segway";
  }
  if (s.startsWith("krx") || s.startsWith("teryx") || s.startsWith("mule") || s.includes("kawasaki")) {
    return "kawasaki";
  }
  return null;
}

/**
 * Dynamically detects matching vehicle brand slugs (e.g. "cfmoto", "can-am", "polaris")
 * for any product based on compatibility list, model-year matrix, and platform keywords.
 * Prioritizes explicit structured data (ground truth) over text searches to prevent cross-brand bleed.
 */
export function detectProductVehicleBrands(product: any): string[] {
  const matchedSlugs = new Set<string>();

  // 1. Structured modelYearCompatibility (HIGHEST PRIORITY / GROUND TRUTH)
  if (
    product.modelYearCompatibility &&
    Array.isArray(product.modelYearCompatibility) &&
    product.modelYearCompatibility.length > 0
  ) {
    for (const m of product.modelYearCompatibility) {
      const fromMake = normalizeMakeToBrandSlug(m.make);
      if (fromMake) matchedSlugs.add(fromMake);
      const fromModel = normalizeModelSlugToBrandSlug(m.model);
      if (fromModel) matchedSlugs.add(fromModel);
    }
    // If structured modelYearCompatibility gave verified brand(s), return immediately without text searching!
    if (matchedSlugs.size > 0) {
      return Array.from(matchedSlugs);
    }
  }

  // 2. Structured comp array (model slugs)
  if (product.comp && Array.isArray(product.comp) && product.comp.length > 0) {
    for (const c of product.comp) {
      const fromComp = normalizeModelSlugToBrandSlug(c);
      if (fromComp) {
        matchedSlugs.add(fromComp);
      } else {
        const cLower = typeof c === "string" ? c.toLowerCase().trim() : "";
        for (const [brandSlug, platforms] of Object.entries(SXS_BRAND_PLATFORMS)) {
          if (platforms.some((plat) => isPlatformOrVehicleMatch(cLower, plat.toLowerCase()))) {
            matchedSlugs.add(brandSlug);
          }
        }
      }
    }
    if (matchedSlugs.size > 0) {
      return Array.from(matchedSlugs);
    }
  }

  // 3. Structured compatibilities relation
  if (
    product.compatibilities &&
    Array.isArray(product.compatibilities) &&
    product.compatibilities.length > 0
  ) {
    for (const rel of product.compatibilities) {
      const fromRel = normalizeModelSlugToBrandSlug(rel.vehicleModel || rel.modelSlug);
      if (fromRel) {
        matchedSlugs.add(fromRel);
      } else {
        const vm = (rel.vehicleModel || "").toLowerCase().trim();
        for (const [brandSlug, platforms] of Object.entries(SXS_BRAND_PLATFORMS)) {
          if (platforms.some((plat) => isPlatformOrVehicleMatch(vm, plat.toLowerCase()))) {
            matchedSlugs.add(brandSlug);
          }
        }
      }
    }
    if (matchedSlugs.size > 0) {
      return Array.from(matchedSlugs);
    }
  }

  // 4. True Fallback: ONLY when NO structured fitments exist at all
  const title = (product.p_title || product.nameEs || product.nameEn || "").toLowerCase();
  const desc = (
    typeof product.description === "string"
      ? product.description
      : (product.descriptionEs || product.descriptionEn || "")
  ).toLowerCase();
  const fullText = `${title} ${desc}`;

  for (const [brandSlug, platforms] of Object.entries(SXS_BRAND_PLATFORMS)) {
    const matchesText = platforms.some((plat) => {
      const platLower = plat.toLowerCase();
      const regex = new RegExp(
        `(^|[\\s\\-_/])${platLower.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}($|[\\s\\-_/])`,
        "i"
      );
      return regex.test(fullText);
    });
    if (matchesText) {
      matchedSlugs.add(brandSlug);
    }
  }

  return Array.from(matchedSlugs);
}

/**
 * Extracts specific compatibility tokens from a product or combo.
 * Strips out generic "all" or "universal" strings and vehicle brand names so only
 * vehicle/model-specific tokens are returned.
 */
export function getProductCompatibilityTokens(item: any): string[] {
  if (!item) return [];
  const tokens = new Set<string>();

  // If item is a combo, derive compatibility strictly from its listed products
  if (item.items || item.itemsJson || item.includedProducts) {
    const derivedComp = deriveComboCompatibilityFromProducts(item);
    for (const raw of derivedComp) {
      if (typeof raw !== "string") continue;
      const clean = raw
        .replace(/\(\s*(?:19|20)\d{2}[^)]*\)/g, "")
        .replace(/\b(?:19|20)\d{2}\s*(?:\+|-|\u2013)\s*(?:(?:19|20)\d{2})?/g, "")
        .toLowerCase()
        .trim();
      if (!clean || clean === "all" || clean.includes("universal") || isVehicleBrand(clean)) continue;
      tokens.add(clean);
    }
    if (tokens.size > 0) {
      return Array.from(tokens);
    }
  }

  // 1. Structured modelYearCompatibility
  const myArr = Array.isArray(item.modelYearCompatibility)
    ? item.modelYearCompatibility
    : (() => {
        if (typeof item.modelYearCompatibilityJson === "string") {
          try {
            const p = JSON.parse(item.modelYearCompatibilityJson);
            if (Array.isArray(p)) return p;
          } catch {}
        }
        return [];
      })();

  for (const m of myArr) {
    if (m?.model && typeof m.model === "string") {
      const mod = m.model.toLowerCase().trim();
      if (mod && mod !== "all" && !mod.includes("universal") && !isVehicleBrand(mod)) {
        tokens.add(mod);
      }
    }
    // STRICT: Do NOT add m.make (e.g. Can-Am, Polaris, CFMOTO)! Make is a vehicle manufacturer brand, NOT a vehicle platform!
  }

  // 2. comp array / compJson
  const compArr = Array.isArray(item.comp)
    ? item.comp
    : (() => {
        if (typeof item.compJson === "string") {
          try {
            const p = JSON.parse(item.compJson);
            if (Array.isArray(p)) return p;
          } catch {}
        }
        return [];
      })();

  for (const c of compArr) {
    if (typeof c === "string") {
      const cl = c.toLowerCase().trim();
      if (cl && cl !== "all" && !cl.includes("universal") && !isVehicleBrand(cl)) {
        tokens.add(cl);
      }
    }
  }

  // 3. Structured compatibilities relation
  if (Array.isArray(item.compatibilities)) {
    for (const rel of item.compatibilities) {
      const vm = (rel?.vehicleModel || rel?.modelSlug || "").toLowerCase().trim();
      if (vm && vm !== "all" && !vm.includes("universal") && !isVehicleBrand(vm)) {
        tokens.add(vm);
      }
    }
  }

  return Array.from(tokens);
}

/**
 * Resolves all recognized canonical vehicle platforms (e.g. x3, z10, maverick-r, etc.) for an item.
 */
export function getItemVehiclePlatforms(item: any, catalogProducts: any[] = []): string[] {
  if (!item) return [];
  const platforms = new Set<string>();

  const tokens = (item.items || item.itemsJson || item.includedProducts)
    ? getComboCompatibilityTokens(item, catalogProducts)
    : getProductCompatibilityTokens(item);

  for (const token of tokens) {
    const plat = detectVehiclePlatform(token);
    if (plat) {
      platforms.add(plat);
    }
  }

  return Array.from(platforms);
}

/**
 * Determines whether an item is specific to particular vehicle(s) rather than universal/vehicle-agnostic.
 */
export function isItemVehicleSpecific(item: any, catalogProducts: any[] = []): boolean {
  if (!item) return false;
  if (isUniversalFit(item.comp)) return false;

  const tokens = (item.items || item.itemsJson || item.includedProducts)
    ? getComboCompatibilityTokens(item, catalogProducts)
    : getProductCompatibilityTokens(item);

  return tokens.length > 0;
}

/**
 * Checks if two items share specific vehicle compatibility in common.
 */
export function haveCompatibilityInCommon(itemA: any, itemB: any, catalogProducts: any[] = []): boolean {
  if (!itemA || !itemB) return false;

  const isUnivA = isUniversalFit(itemA.comp);
  const isUnivB = isUniversalFit(itemB.comp);
  if (isUnivA && isUnivB) return true;

  const tokensA = (itemA.items || itemA.itemsJson || itemA.includedProducts)
    ? getComboCompatibilityTokens(itemA, catalogProducts)
    : getProductCompatibilityTokens(itemA);

  const tokensB = (itemB.items || itemB.itemsJson || itemB.includedProducts)
    ? getComboCompatibilityTokens(itemB, catalogProducts)
    : getProductCompatibilityTokens(itemB);

  if (tokensA.length === 0 || tokensB.length === 0) return false;

  // 1. Compare recognized canonical vehicle platforms first
  const platsA = getItemVehiclePlatforms(itemA, catalogProducts);
  const platsB = getItemVehiclePlatforms(itemB, catalogProducts);

  if (platsA.length > 0 && platsB.length > 0) {
    const sharesPlatform = platsA.some((pA) => platsB.includes(pA));
    if (sharesPlatform) return true;
    // Both items have recognized platforms and share NONE in common -> DEFINITELY INCOMPATIBLE!
    return false;
  }

  // 2. Fallback token-by-token comparison
  for (const tA of tokensA) {
    for (const tB of tokensB) {
      if (isPlatformOrVehicleMatch(tA, tB)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Verifies if candidate is compatible with target vehicle.
 * If target has a specific vehicle platform, only candidates that match that platform (or universal) are compatible.
 */
export function isItemCompatibleWithTarget(
  target: any,
  candidate: any,
  catalogProducts: any[] = []
): boolean {
  if (!target || !candidate) return false;

  // Universal candidate fits any vehicle
  if (isUniversalFit(candidate.comp)) {
    return true;
  }

  // If target has NO vehicle fitment restrictions (universal or vehicle-agnostic)
  if (!isItemVehicleSpecific(target, catalogProducts)) {
    return true;
  }

  // Target IS vehicle-specific: candidate MUST share compatibility with target:
  return haveCompatibilityInCommon(target, candidate, catalogProducts);
}

const CATEGORY_SYNONYM_GROUPS: string[][] = [
  ["performance", "rendimiento"],
  ["exhaust", "escapes"],
  ["suspension", "suspension-brakes", "suspension_brakes", "suspension & brakes"],
  ["clutch", "clutch-belts", "clutch_belts", "clutch & belts"],
  ["intake", "admision"],
  ["storage", "almacenamiento"],
  ["protection", "proteccion", "skid plates", "skit plates"],
  ["proteccion-del-motor", "proteccion_del_motor", "engine protection", "engine", "motor"],
  ["tools", "herramientas"],
  ["brakes", "frenos"],
  ["lights", "lighting-electrical", "lighting_electrical", "lighting & electrical", "electrical"],
  ["audio", "audio & sonido", "audio-sonido"],
];

function expandCategorySynonyms(rawCat: string): string[] {
  const norm = String(rawCat || "").toLowerCase().trim();
  if (!norm) return [];
  const group = CATEGORY_SYNONYM_GROUPS.find((g) => g.includes(norm));
  return group ? group : [norm];
}

/**
 * Resolves the actual catalog Product objects included in a Combo from `combo.items` / `combo.itemsJson`.
 * Handles strings formatted as `"Product Title [SKU]"` as well as direct SKU/slug/ID references.
 */
export function resolveComboIncludedProducts(combo: any, catalogProducts: any[] = []): any[] {
  if (!combo) return [];
  const matched: any[] = [];
  const seenIds = new Set<string>();

  const addProd = (p: any) => {
    if (!p) return;
    const key = String(p.id || p.sku || p.slug || "").toLowerCase().trim();
    if (key && !seenIds.has(key)) {
      seenIds.add(key);
      matched.push(p);
    }
  };

  if (Array.isArray(combo.includedProducts)) {
    combo.includedProducts.forEach(addProd);
  }

  let rawItems: any[] = [];
  if (Array.isArray(combo.items)) {
    rawItems = combo.items;
  } else if (typeof combo.itemsJson === "string") {
    try {
      const parsed = JSON.parse(combo.itemsJson);
      if (Array.isArray(parsed)) rawItems = parsed;
    } catch {}
  }

  if (rawItems.length > 0 && Array.isArray(catalogProducts) && catalogProducts.length > 0) {
    for (const rawItem of rawItems) {
      if (!rawItem) continue;
      if (typeof rawItem === "object") {
        const ref = String(rawItem.sku || rawItem.id || rawItem.slug || "").toLowerCase().trim();
        const found = catalogProducts.find(
          (p) =>
            (p.sku && p.sku.toLowerCase() === ref) ||
            (p.id && p.id.toLowerCase() === ref) ||
            (p.slug && p.slug.toLowerCase() === ref)
        );
        addProd(found || rawItem);
        continue;
      }
      if (typeof rawItem === "string") {
        const trimmed = rawItem.trim();
        if (!trimmed || trimmed.startsWith("★ [EXCLUSIVO]")) continue;
        const bracketMatch = trimmed.match(/\[([A-Za-z0-9\-_]+)\]/);
        const extractedSku = bracketMatch ? bracketMatch[1].toLowerCase().trim() : null;
        const rawLower = trimmed.toLowerCase();
        const titleWithoutSku = trimmed.replace(/\s*\[[A-Za-z0-9\-_]+\]\s*$/, "").trim().toLowerCase();

        const found = catalogProducts.find((p) => {
          const pSku = String(p.sku || "").toLowerCase().trim();
          const pSlug = String(p.slug || "").toLowerCase().trim();
          const pId = String(p.id || "").toLowerCase().trim();
          if (extractedSku && (pSku === extractedSku || pSlug === extractedSku || pId === extractedSku)) {
            return true;
          }
          if (pSku === rawLower || pSlug === rawLower || pId === rawLower) {
            return true;
          }
          const pNameEs = String(p.nameEs || p.p_title || "").toLowerCase().trim();
          const pNameEn = String(p.nameEn || "").toLowerCase().trim();
          if (titleWithoutSku && titleWithoutSku.length > 4) {
            if (pNameEs === titleWithoutSku || pNameEn === titleWithoutSku) return true;
          }
          return false;
        });

        if (found) addProd(found);
      }
    }
  }

  // Also resolve products referenced inside combo_product_choice parameters
  let rawParams: any[] = [];
  if (Array.isArray(combo.parameters)) {
    rawParams = combo.parameters;
  } else if (typeof combo.parametersJson === "string" && combo.parametersJson.trim()) {
    try {
      const parsed = JSON.parse(combo.parametersJson);
      if (Array.isArray(parsed)) rawParams = parsed;
    } catch {}
  }

  if (rawParams.length > 0 && Array.isArray(catalogProducts) && catalogProducts.length > 0) {
    for (const param of rawParams) {
      if (param?.type !== "combo_product_choice" || !Array.isArray(param.options)) continue;
      for (const opt of param.options) {
        const ref = String(opt?.choiceProductId || opt?.choiceProductSku || opt?.choiceProductSlug || "")
          .toLowerCase()
          .trim();
        if (!ref) continue;
        const found = catalogProducts.find(
          (p) =>
            (p.id && String(p.id).toLowerCase().trim() === ref) ||
            (p.sku && String(p.sku).toLowerCase().trim() === ref) ||
            (p.slug && String(p.slug).toLowerCase().trim() === ref)
        );
        if (found) addProd(found);
      }
    }
  }

  return matched;
}

/**
 * Extracts explicit platform/family compatibility from a combo's own title/slug/badge
 * so vehicle-specific combos (e.g. "Combo Stage 1 CFMOTO Z10") never mistakenly fall back to universal ["all"].
 */
function detectComboTitleExplicitPlatforms(combo: any): string[] {
  if (!combo) return [];
  const text = `${combo.titleEs || ""} ${combo.titleEn || ""} ${combo.badgeEs || ""} ${combo.badgeEn || ""} ${combo.slug || ""}`
    .toLowerCase()
    .trim();
  if (!text) return [];
  const detected = detectVehiclePlatform(text);
  if (detected) return [detected];
  const fam = getVehicleFamily(text);
  if (fam) return [fam];
  return [];
}

/**
 * Derives the authoritative compatibility tags (`comp`) for a Combo strictly from its listed products.
 * Derives compatibility strictly from the combo's listed products (ignoring any explicit combo.compJson override).
 * Used as the default compatibility for combos and for resetting custom combo compatibility back to product defaults.
 */
export function deriveInheritedComboCompatibilityFromProducts(combo: any, catalogProducts: any[] = []): string[] {
  if (!combo) return [];

  const includedProds = resolveComboIncludedProducts(combo, catalogProducts);

  if (includedProds.length > 0) {
    const productCompSets: string[][] = [];

    for (const prod of includedProds) {
      const prodTokens = getProductCompatibilityTokens(prod);
      if (prodTokens.length > 0) {
        productCompSets.push(prodTokens);
      }
    }

    if (productCompSets.length > 0) {
      // Compute intersection across vehicle-specific listed products so the combo only claims
      // compatibility with vehicles supported by all vehicle-specific parts in the combo
      let intersection = [...productCompSets[0]];
      for (let i = 1; i < productCompSets.length; i++) {
        const nextSet = productCompSets[i];
        intersection = intersection.filter((tokA) =>
          nextSet.some((tokB) => tokA === tokB || isPlatformOrVehicleMatch(tokA, tokB))
        );
      }

      if (intersection.length > 0) {
        return Array.from(new Set(intersection));
      }

      // Fallback to union of the listed products' compatibility tags if parts have complementary model slugs
      const union = new Set<string>();
      productCompSets.forEach((set) => set.forEach((t) => union.add(t)));
      return Array.from(union);
    }

    // Before marking a combo universal ["all"], check if its own title/slug explicitly targets a vehicle platform (e.g. Z10)
    const titlePlatforms = detectComboTitleExplicitPlatforms(combo);
    if (titlePlatforms.length > 0) {
      return titlePlatforms;
    }

    // All listed products in the combo are universal and combo title does not specify a vehicle
    return ["all"];
  }

  // If no listed products resolved (e.g., exclusive/custom items only), infer from title/slug if present
  const titlePlatforms = detectComboTitleExplicitPlatforms(combo);
  if (titlePlatforms.length > 0) {
    return titlePlatforms;
  }

  return [];
}

/**
 * Resolves the effective compatibility tags of a combo:
 * 1. If the combo has an explicit compatibility override saved in `compJson`, use it.
 * 2. Otherwise default to the inherited compatibility derived from its listed products.
 * Example: If staff sets compJson=["z10"], the combo is strictly compatible with Z10 only.
 */
export function deriveComboCompatibilityFromProducts(combo: any, catalogProducts: any[] = []): string[] {
  if (!combo) return [];

  // 1. Explicit combo compatibility override saved in compJson
  if (typeof combo.compJson === "string" && combo.compJson.trim()) {
    try {
      const parsed = JSON.parse(combo.compJson);
      if (Array.isArray(parsed)) {
        const cleaned = parsed
          .map((c: any) => String(c || "").trim())
          .filter(Boolean);
        if (cleaned.length > 0) {
          return Array.from(new Set(cleaned));
        }
      }
    } catch {}
  }

  // 2. Default: inherited compatibility from listed products
  const inherited = deriveInheritedComboCompatibilityFromProducts(combo, catalogProducts);
  if (inherited.length > 0) {
    return inherited;
  }

  // 3. Fallback: if combo already has a pre-computed `comp` array attached (e.g. from API response)
  if (Array.isArray(combo.comp) && combo.comp.length > 0) {
    const cleanedComp = combo.comp
      .map((c: any) => String(c || "").trim())
      .filter(Boolean);
    if (cleanedComp.length > 0) return Array.from(new Set(cleanedComp));
  }

  return [];
}

/**
 * Extracts categories from a product or combo as normalized lowercase strings.
 */
export function getItemCategories(item: any, catalogProducts: any[] = []): string[] {
  if (!item) return [];
  const cats = new Set<string>();

  const addCat = (c: any) => {
    if (typeof c === "string" && c.trim()) {
      expandCategorySynonyms(c).forEach((syn) => cats.add(syn));
    }
  };

  if (typeof item.category === "string" && item.category.trim()) {
    addCat(item.category);
  } else if (Array.isArray(item.category)) {
    item.category.forEach(addCat);
  }

  if (typeof item.categoryJson === "string") {
    try {
      const p = JSON.parse(item.categoryJson);
      if (Array.isArray(p)) {
        p.forEach(addCat);
      }
    } catch {}
  }

  if (Array.isArray(item.selectedCategories)) {
    item.selectedCategories.forEach(addCat);
  }

  // If item is a combo and catalogProducts are provided, also include the categories of its listed products
  if ((item.items || item.itemsJson || item.includedProducts) && catalogProducts.length > 0) {
    const incProds = resolveComboIncludedProducts(item, catalogProducts);
    for (const p of incProds) {
      if (typeof p.category === "string") addCat(p.category);
      else if (Array.isArray(p.category)) p.category.forEach(addCat);
      if (typeof p.categoryJson === "string") {
        try {
          const parsed = JSON.parse(p.categoryJson);
          if (Array.isArray(parsed)) parsed.forEach(addCat);
        } catch {}
      }
    }
  }

  return Array.from(cats);
}

/**
 * Checks if two items share at least one category in common.
 * Supports passing either item objects or string arrays.
 */
export function haveCategoriesInCommon(itemA: any, itemB: any, catalogProducts: any[] = []): boolean {
  const catsA = Array.isArray(itemA)
    ? itemA.flatMap((c) => expandCategorySynonyms(String(c)))
    : getItemCategories(itemA, catalogProducts);
  const catsB = Array.isArray(itemB)
    ? itemB.flatMap((c) => expandCategorySynonyms(String(c)))
    : getItemCategories(itemB, catalogProducts);
  if (catsA.length === 0 || catsB.length === 0) return false;

  for (const cA of catsA) {
    for (const cB of catsB) {
      const aNorm = String(cA).toLowerCase().trim();
      const bNorm = String(cB).toLowerCase().trim();
      if (!aNorm || !bNorm) continue;
      if (aNorm === bNorm) return true;
      if (aNorm.length >= 4 && bNorm.length >= 4 && (aNorm.includes(bNorm) || bNorm.includes(aNorm))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Extracts normalized dealer / distributor brand.
 */
export function getItemDealerBrand(item: any): string {
  if (!item) return "";
  let b = item.brandName || "";
  if (!b && Array.isArray(item.brand) && item.brand[0]) {
    b = item.brand[0];
  }
  if (!b && typeof item.brandJson === "string") {
    try {
      const p = JSON.parse(item.brandJson);
      if (Array.isArray(p) && p[0]) b = p[0];
    } catch {}
  }
  return normalizeBrandName(b).toLowerCase().trim();
}

/**
 * Checks if two items share the same dealer/distributor brand.
 */
export function haveDealerBrandInCommon(itemA: any, itemB: any): boolean {
  const bA = getItemDealerBrand(itemA);
  const bB = getItemDealerBrand(itemB);
  if (!bA || !bB) return false;
  return bA === bB || bA.includes(bB) || bB.includes(bA);
}

/**
 * Checks if two items share vehicle brand (e.g. Can-Am, Polaris, CFMOTO) in common.
 */
export function haveVehicleBrandInCommon(itemA: any, itemB: any, catalogProducts: any[] = []): boolean {
  const vbA = (itemA.items || itemA.itemsJson)
    ? getComboVehicleBrands(itemA, catalogProducts)
    : detectProductVehicleBrands(itemA);
  const vbB = (itemB.items || itemB.itemsJson)
    ? getComboVehicleBrands(itemB, catalogProducts)
    : detectProductVehicleBrands(itemB);
  if (vbA.length === 0 || vbB.length === 0) return false;
  return vbA.some((brand) => vbB.includes(brand));
}

/**
 * Resolves compatibility tokens for a Combo strictly from its listed products.
 */
export function getComboCompatibilityTokens(combo: any, catalogProducts: any[] = []): string[] {
  if (!combo) return [];
  const derived = deriveComboCompatibilityFromProducts(combo, catalogProducts);
  const specific = derived.filter((t) => t && t !== "all" && !t.includes("universal") && !isVehicleBrand(t));
  if (specific.length > 0) {
    return specific;
  }
  return [];
}

/**
 * Resolves vehicle brands for a Combo strictly from its listed products.
 */
export function getComboVehicleBrands(combo: any, catalogProducts: any[] = []): string[] {
  if (!combo) return [];
  const brands = new Set<string>();

  const matchingProds = resolveComboIncludedProducts(combo, catalogProducts);
  for (const prod of matchingProds) {
    const pBrands = detectProductVehicleBrands(prod);
    pBrands.forEach((b) => brands.add(b));
  }

  // Also check combo.comp if already populated on combo
  if (brands.size === 0 && Array.isArray(combo.comp) && combo.comp.length > 0) {
    const pBrands = detectProductVehicleBrands({ comp: combo.comp });
    pBrands.forEach((b) => brands.add(b));
  }

  if (brands.size === 0) {
    const fullText = `${combo.titleEs || ""} ${combo.titleEn || ""}`.toLowerCase();
    for (const [sxsSlug, platforms] of Object.entries(SXS_BRAND_PLATFORMS)) {
      if (fullText.includes(sxsSlug)) {
        brands.add(sxsSlug);
      }
      for (const plat of platforms) {
        if (fullText.includes(plat.toLowerCase())) {
          brands.add(sxsSlug);
        }
      }
    }
  }

  return Array.from(brands);
}

/**
 * Fill recommended / related products strictly prioritizing vehicle compatibility (User Requirement):
 * - If target is vehicle-specific:
 *   ONLY products matching the exact same vehicle compatibility (or universal) can ever be recommended.
 *   Products for other vehicles are strictly excluded!
 *   Tier 0: Explicit attached products (seeded first, never replaced).
 *   Tier 1: Same Vehicle Compatibility AND Category in common (Highest Priority).
 *   Tier 2: Same Vehicle Compatibility (any category).
 *   Tier 3: Universal products with same category (fit any vehicle).
 *   Tier 4: Universal products (fit any vehicle).
 *   NEVER fills with products designed for incompatible vehicles!
 * - If target is universal / vehicle-agnostic:
 *   Tier 1: Same Category AND Same Dealer Brand.
 *   Tier 2: Same Category.
 *   Tier 3: Same Dealer Brand.
 *   Tier 4: Any active catalog product.
 */
export function getRecommendedFillerProducts(
  target: any,
  allCandidates: ProductItem[],
  maxCount: number = 10,
  explicitItems: ProductItem[] = []
): ProductItem[] {
  const result: ProductItem[] = [];
  const seenIds = new Set<string>();
  const isTargetCombo = Boolean(target?.items || target?.itemsJson || target?.includedProducts);

  // Identify target keys to exclude self (and if target is a combo, exclude its own included products)
  const targetKeys = new Set([
    (target.id || "").toLowerCase(),
    ((target as any).sku || "").toLowerCase(),
    (target.slug || "").toLowerCase(),
  ]);

  if (isTargetCombo) {
    const includedProds = resolveComboIncludedProducts(target, allCandidates);
    for (const inc of includedProds) {
      if (inc.id) targetKeys.add(inc.id.toLowerCase());
      if (inc.sku) targetKeys.add(inc.sku.toLowerCase());
      if (inc.slug) targetKeys.add(inc.slug.toLowerCase());
    }
  }

  // Tier 0: Seed explicit attached products first (NEVER replace or remove them!)
  for (const item of explicitItems) {
    if (!item || !item.id) continue;
    const idLower = item.id.toLowerCase();
    if (!seenIds.has(idLower) && !targetKeys.has(idLower)) {
      seenIds.add(idLower);
      result.push(item);
    }
  }

  if (result.length >= maxCount) {
    return result.slice(0, maxCount);
  }

  // Filter candidate pool: active products, not self
  const pool = allCandidates.filter((p) => {
    if (!p || !p.id) return false;
    if ((p as any).isArchived) return false;
    const idLower = p.id.toLowerCase();
    const skuLower = (p.sku || "").toLowerCase();
    const slugLower = (p.slug || "").toLowerCase();
    if (targetKeys.has(idLower) || (skuLower && targetKeys.has(skuLower)) || (slugLower && targetKeys.has(slugLower))) {
      return false;
    }
    return true;
  });

  const targetCategories = getItemCategories(target, allCandidates);
  const targetIsVehicleSpecific = isItemVehicleSpecific(target, allCandidates);

  if (isTargetCombo) {
    // For Combos: Related products MUST match BOTH compatible vehicle AND category!
    for (const cand of pool) {
      if (result.length >= maxCount) break;
      if (seenIds.has(cand.id.toLowerCase())) continue;
      const matchesVehicle = targetIsVehicleSpecific
        ? haveCompatibilityInCommon(target, cand, allCandidates)
        : isUniversalFit(cand.comp);
      const matchesCat = targetCategories.length > 0
        ? haveCategoriesInCommon(target, cand, allCandidates)
        : true;
      if (matchesVehicle && matchesCat) {
        seenIds.add(cand.id.toLowerCase());
        result.push(cand);
      }
    }
    return result.slice(0, maxCount);
  }

  if (targetIsVehicleSpecific) {
    // STRICT VEHICLE COMPATIBILITY:
    // Only candidates that match target's vehicle compatibility (or are universal) are allowed.
    // Incompatible vehicles are NEVER included!
    const compatiblePool = pool.filter((cand) => isItemCompatibleWithTarget(target, cand, allCandidates));

    // TIER 1: SAME Vehicle Compatibility AND Category in common (Highest Priority)
    for (const cand of compatiblePool) {
      if (result.length >= maxCount) break;
      if (seenIds.has(cand.id.toLowerCase())) continue;
      if (haveCompatibilityInCommon(target, cand, allCandidates) && haveCategoriesInCommon(target, cand, allCandidates)) {
        seenIds.add(cand.id.toLowerCase());
        result.push(cand);
      }
    }

    // TIER 2: SAME Vehicle Compatibility (any category)
    for (const cand of compatiblePool) {
      if (result.length >= maxCount) break;
      if (seenIds.has(cand.id.toLowerCase())) continue;
      if (haveCompatibilityInCommon(target, cand, allCandidates)) {
        seenIds.add(cand.id.toLowerCase());
        result.push(cand);
      }
    }

    // TIER 3: Universal products with same category (fit any vehicle)
    for (const cand of compatiblePool) {
      if (result.length >= maxCount) break;
      if (seenIds.has(cand.id.toLowerCase())) continue;
      if (isUniversalFit(cand.comp) && haveCategoriesInCommon(target, cand, allCandidates)) {
        seenIds.add(cand.id.toLowerCase());
        result.push(cand);
      }
    }

    // TIER 4: Any remaining universal products (fit any vehicle)
    for (const cand of compatiblePool) {
      if (result.length >= maxCount) break;
      if (seenIds.has(cand.id.toLowerCase())) continue;
      if (isUniversalFit(cand.comp)) {
        seenIds.add(cand.id.toLowerCase());
        result.push(cand);
      }
    }

    // Never fill with products from an incompatible vehicle!
    return result.slice(0, maxCount);
  }

  // TARGET IS UNIVERSAL / VEHICLE-AGNOSTIC:
  // TIER 1: Same Category AND Same Dealer Brand
  for (const cand of pool) {
    if (result.length >= maxCount) break;
    if (seenIds.has(cand.id.toLowerCase())) continue;
    if (haveCategoriesInCommon(target, cand, pool) && haveDealerBrandInCommon(target, cand)) {
      seenIds.add(cand.id.toLowerCase());
      result.push(cand);
    }
  }

  // TIER 2: Same Category
  for (const cand of pool) {
    if (result.length >= maxCount) break;
    if (seenIds.has(cand.id.toLowerCase())) continue;
    if (haveCategoriesInCommon(target, cand, pool)) {
      seenIds.add(cand.id.toLowerCase());
      result.push(cand);
    }
  }

  // TIER 3: Same Dealer Brand
  for (const cand of pool) {
    if (result.length >= maxCount) break;
    if (seenIds.has(cand.id.toLowerCase())) continue;
    if (haveDealerBrandInCommon(target, cand)) {
      seenIds.add(cand.id.toLowerCase());
      result.push(cand);
    }
  }

  // TIER 4: Any active catalog product (last resort for universal items)
  for (const cand of pool) {
    if (result.length >= maxCount) break;
    if (seenIds.has(cand.id.toLowerCase())) continue;
    seenIds.add(cand.id.toLowerCase());
    result.push(cand);
  }

  return result.slice(0, maxCount);
}

/**
 * Fill recommended / suggested combos strictly prioritizing vehicle compatibility (User Requirement):
 * - If target is vehicle-specific:
 *   ONLY combos matching the exact same vehicle compatibility (or containing this product, or universal) can ever be recommended.
 *   Combos for other vehicles are strictly excluded!
 *   Tier 0: Explicit attached combos (seeded first, never replaced).
 *   Tier 1: Combos containing this product, OR combos with SAME Compatibility AND Category in common.
 *   Tier 2: Combos with SAME Compatibility (any category).
 *   Tier 3: Universal combos.
 *   NEVER fills with combos designed for incompatible vehicles!
 * - If target is universal / vehicle-agnostic:
 *   Tier 1: Combos containing this product, or matching Category.
 *   Tier 2: Remaining active combos.
 */
export function getRecommendedFillerCombos(
  target: any,
  allCombos: any[],
  catalogProducts: ProductItem[] = [],
  maxCount: number = 4,
  explicitCombos: any[] = []
): any[] {
  const result: any[] = [];
  const seenIds = new Set<string>();

  const targetId = (target.id || "").toLowerCase();
  const targetSku = ((target as any).sku || "").toLowerCase();
  const targetSlug = (target.slug || "").toLowerCase();

  // Tier 0: Seed explicit attached combos first (NEVER replace or remove them!)
  for (const c of explicitCombos) {
    if (!c || !c.id) continue;
    const idLower = c.id.toLowerCase();
    if (!seenIds.has(idLower) && idLower !== targetId && idLower !== targetSlug) {
      seenIds.add(idLower);
      result.push(c);
    }
  }

  if (result.length >= maxCount) {
    return result.slice(0, maxCount);
  }

  const pool = allCombos.filter((c) => {
    if (!c || !c.id) return false;
    if (c.isArchived) return false;
    const idLower = c.id.toLowerCase();
    const slugLower = (c.slug || "").toLowerCase();
    return idLower !== targetId && slugLower !== targetSlug;
  });

  const isTargetCombo = Boolean(target.items || target.itemsJson || target.includedProducts);
  const targetCategories = getItemCategories(target, catalogProducts);
  const targetIsVehicleSpecific = isItemVehicleSpecific(target, catalogProducts);

  const comboContainsTargetProduct = (combo: any) => {
    if (isTargetCombo) return false;
    const resolved = resolveComboIncludedProducts(combo, catalogProducts);
    if (resolved.some((p) => {
      const pId = (p.id || "").toLowerCase();
      const pSku = (p.sku || "").toLowerCase();
      const pSlug = (p.slug || "").toLowerCase();
      return pId === targetId || (targetSku && pSku === targetSku) || (targetSlug && pSlug === targetSlug);
    })) {
      return true;
    }
    return false;
  };

  const comboMatchesCategory = (combo: any) => {
    return haveCategoriesInCommon(targetCategories, combo, catalogProducts);
  };

  if (targetIsVehicleSpecific) {
    // STRICT VEHICLE COMPATIBILITY:
    // Only combos that match target's vehicle compatibility (or contain this product, or are universal) are allowed.
    // Combos for incompatible vehicles are NEVER included!
    const compatibleCombos = pool.filter((c) =>
      comboContainsTargetProduct(c) || isItemCompatibleWithTarget(target, c, catalogProducts)
    );

    // TIER 1: Combos containing this product, or matching Compatibility AND Category
    for (const combo of compatibleCombos) {
      if (result.length >= maxCount) break;
      if (seenIds.has(combo.id.toLowerCase())) continue;
      if (comboContainsTargetProduct(combo) || (haveCompatibilityInCommon(target, combo, catalogProducts) && comboMatchesCategory(combo))) {
        seenIds.add(combo.id.toLowerCase());
        result.push(combo);
      }
    }

    // TIER 2: Combos matching Compatibility (any category)
    for (const combo of compatibleCombos) {
      if (result.length >= maxCount) break;
      if (seenIds.has(combo.id.toLowerCase())) continue;
      if (haveCompatibilityInCommon(target, combo, catalogProducts)) {
        seenIds.add(combo.id.toLowerCase());
        result.push(combo);
      }
    }

    // TIER 3: Universal combos (if any)
    for (const combo of compatibleCombos) {
      if (result.length >= maxCount) break;
      if (seenIds.has(combo.id.toLowerCase())) continue;
      if (isUniversalFit(combo.comp)) {
        seenIds.add(combo.id.toLowerCase());
        result.push(combo);
      }
    }

    // Never fill with combos of a different vehicle!
    return result.slice(0, maxCount);
  }

  // TARGET IS UNIVERSAL / VEHICLE-AGNOSTIC:
  // TIER 1: Combos containing this product, or matching Category
  for (const combo of pool) {
    if (result.length >= maxCount) break;
    if (seenIds.has(combo.id.toLowerCase())) continue;
    if (comboContainsTargetProduct(combo) || comboMatchesCategory(combo)) {
      seenIds.add(combo.id.toLowerCase());
      result.push(combo);
    }
  }

  // TIER 2: Any remaining active combos
  for (const combo of pool) {
    if (result.length >= maxCount) break;
    if (seenIds.has(combo.id.toLowerCase())) continue;
    seenIds.add(combo.id.toLowerCase());
    result.push(combo);
  }

  return result.slice(0, maxCount);
}

