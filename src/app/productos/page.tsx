"use client";

import React, { useState, useEffect, useRef, Suspense, useMemo, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { NotificationBanner } from "@/components/layout/NotificationBanner";
import { GarageModal } from "@/components/garage/GarageModal";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { FloatingConcierge } from "@/components/home/FloatingConcierge";
import { Footer } from "@/components/layout/Footer";
import { useLanguage } from "@/context/LanguageContext";
import { useCart } from "@/context/CartContext";
import { useGarage } from "@/context/GarageContext";
import { getWhatsAppUrl } from "@/config/company";
import { formatCRC, getCategoryLabel } from "@/lib/i18n";
import { Skeleton } from "@/components/ui/Skeleton";
import { CatalogPagination } from "@/components/ui/CatalogPagination";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { motion, AnimatePresence } from "framer-motion";
import { ProductItem, normalizeBrandList, isPlatformOrVehicleMatch, isProductCompatibleWithVehicle, detectVehiclePlatform, isUniversalFit, SelectedParameterItem } from "@/lib/products";
import {
  parseSmartSearchQuery,
  buildSmartSearchSuggestions,
  sortCatalogProductsByBrandAndUniversal,
  DealerBrandSearchRef,
  SmartSearchSuggestion,
} from "@/lib/search";
import { getSxsBrandBySlug, getBrandLogo } from "@/lib/sxsBrands";
import { SxsBrandIntro } from "@/components/intro/SxsBrandIntro";
import {
  Wrench,
  Check,
  ShoppingCart,
  ArrowLeft,
  MessageCircle,
  Search,
  X,
  SlidersHorizontal,
  Star,
  AlertCircle,
  Car,
  PackageOpen,
  Volume2,
  Percent,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Layers,
  Tag,
  Sparkles,
} from "lucide-react";

// Stars component - displays empty stars if no reviews submitted
function StarRating({ reviews }: { reviews?: { stars?: number; count?: number } | null | string }) {
  const { lang } = useLanguage();
  const hasReviews =
    typeof reviews === "object" &&
    reviews !== null &&
    typeof reviews.stars === "number" &&
    reviews.stars > 0;

  const rating = hasReviews ? Math.min(5, Math.max(1, (reviews as any).stars)) : 0;

  return (
    <div className="flex items-center gap-1.5" title={hasReviews ? (lang === "es" ? `${rating}/5 estrellas` : `${rating}/5 stars`) : (lang === "es" ? "Sin reseñas aún" : "No reviews yet")}>
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((starIndex) => (
          <Star
            key={starIndex}
            className={`w-3.5 h-3.5 ${
              hasReviews && starIndex <= Math.round(rating)
                ? "fill-amber-400 text-amber-400"
                : "text-gray-300 fill-transparent"
            }`}
          />
        ))}
      </div>
      {!hasReviews && (
        <span className="text-[10px] text-gray-400 font-medium">
          {lang === "es" ? "(Sin reseñas aún)" : "(No reviews yet)"}
        </span>
      )}
    </div>
  );
}

function getDescriptionSnippet(desc: any, lang: "es" | "en"): string {
  if (!desc) return "";
  if (typeof desc === "string") return desc;
  if (typeof desc === "object" && !Array.isArray(desc)) {
    const list = desc[lang] || desc["es"] || desc["en"] || [];
    if (Array.isArray(list) && list.length > 0) {
      return list[0]?.content || list[0]?.title || "";
    }
  }
  if (Array.isArray(desc) && desc.length > 0) {
    return desc[0]?.content || desc[0]?.title || "";
  }
  return "";
}

function parseBrandParam(searchParams: { get: (k: string) => string | null; forEach?: (callback: (val: string, key: string) => void) => void }): string {
  // 1. Direct param: ?brand=XYZ or ?marca=XYZ
  let brand = searchParams.get("brand") || searchParams.get("marca") || "";

  // 2. Bare query param, e.g. /productos?Polaris or /productos?(Polaris) or /productos?Bikeman
  if (!brand && typeof searchParams.forEach === "function") {
    searchParams.forEach((val, key) => {
      if (
        key &&
        !val &&
        !brand &&
        !["q", "category", "sxs", "sort", "intro", "vehicleModel"].includes(key)
      ) {
        brand = key;
      }
    });
  }

  // 3. Clean up any wrapping parentheses, e.g. "(Polaris)" -> "Polaris"
  if (brand) {
    brand = brand.trim();
    if (brand.startsWith("(") && brand.endsWith(")")) {
      brand = brand.slice(1, -1).trim();
    }
    try {
      brand = decodeURIComponent(brand);
    } catch {}
  }

  return brand || "all";
}

function ProductCatalogCard({
  product,
  lang,
  t,
  vehicle,
  checkVehicleCompatibility,
  onAddToCart,
  onClick,
}: {
  product: ProductItem;
  lang: "es" | "en";
  t: any;
  vehicle: any;
  checkVehicleCompatibility: (product: ProductItem) => { isUniversal: boolean; isCompatible: boolean };
  onAddToCart: (
    e: React.MouseEvent,
    product: ProductItem,
    selectedParams?: SelectedParameterItem[],
    effectivePrice?: number,
    chosenImage?: string
  ) => void;
  onClick: () => void;
}) {
  const selectedParametersList: SelectedParameterItem[] = useMemo(() => {
    if (!product.parameters || product.parameters.length === 0) return [];
    return product.parameters
      .filter((param) => (param as any).type !== "cart_addon" && (param as any).type !== "text_input" && (param as any).type !== "combo_product_choice")
      .map((param) => {
        const isLinked = (param as any).type === "product_linking" || (param as any).type === "product_link";
      const matchingLinkedOption = isLinked
        ? param.options?.find(
            (o: any) =>
              !o.linkedProductId ||
              o.isCurrentProduct ||
              o.linkedProductId === product.id ||
              o.linkedProductId === product.slug ||
              o.linkedProductId === (product as any).sku
          )
        : null;
      const def = matchingLinkedOption || param.options?.find((o) => o.isDefault) || param.options?.[0];
      return {
        parameterId: param.id,
        parameterName: lang === "es" ? param.nameEs : (param.nameEn || param.nameEs),
        optionId: def?.id || "",
        optionLabel: def ? (lang === "es" ? def.labelEs : (def.labelEn || def.labelEs)) : "",
        priceDeltaCRC: isLinked ? 0 : (def?.priceDeltaCRC || 0),
        colorHex: def?.colorHex,
        imageUrl: def?.imageUrl,
      };
    });
  }, [product.parameters, product.id, product.slug, (product as any).sku, lang]);

  const totalDeltaCRC = useMemo(() => {
    return selectedParametersList.reduce((acc, p) => acc + (p.priceDeltaCRC || 0), 0);
  }, [selectedParametersList]);

  const hasRequiredTextInputs = useMemo(() => {
    return (product.parameters || []).some(
      (param: any) => param.type === "text_input" && param.required !== false
    );
  }, [product.parameters]);

  const effectivePriceCRC = (product.price?.T_price ?? 0) + totalDeltaCRC;

  // Build ordered fallback chain of candidate images so a broken primary URL
  // automatically falls through to the next valid product photo before falling back to logo.png
  const candidateImages = useMemo(() => {
    const list: string[] = [];
    if (product.imageUrl && product.imageUrl.trim()) {
      list.push(product.imageUrl.trim());
    }
    if (Array.isArray(product.imgs)) {
      for (const u of product.imgs) {
        const clean = typeof u === "string" ? u.trim() : "";
        if (clean && !list.includes(clean)) {
          list.push(clean);
        }
      }
    }
    if (!list.includes("/images/logo.png")) {
      list.push("/images/logo.png");
    }
    return list;
  }, [product.imageUrl, product.imgs]);

  const [imgIdx, setImgIdx] = useState(0);

  useEffect(() => {
    setImgIdx(0);
  }, [product.id, product.imageUrl]);

  const imgSrc = candidateImages[imgIdx] || "/images/logo.png";
  const cardImageUrl = imgSrc;
  const compStatus = checkVehicleCompatibility(product);
  const isFreeInstallation = product.price?.I_price?.includes ?? false;

  return (
    <div
      onClick={onClick}
      className="rounded-3xl bg-gradient-to-b from-[#FBFBFC] via-[#FFFFFF] to-[#F4F5F7] border border-gray-200/90 hover:border-gray-400 transition-all duration-300 p-5 flex flex-col justify-between shadow-sm hover:shadow-md group relative cursor-pointer h-full"
    >
      <div>
        {/* Header: Category & Brand Badges */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {product.isCombo && (
              <span className="text-[10px] font-black uppercase tracking-wider text-white bg-[#111827] px-2.5 py-0.5 rounded-full flex items-center gap-1 shadow-2xs">
                <Layers className="w-2.5 h-2.5 text-[#C02030]" />
                <span>{t.catalogComboBadge || "COMBO"}</span>
              </span>
            )}
            {product.category
              ?.filter((cat) => !(product.isCombo && cat.toLowerCase() === "combos"))
              .map((cat) => (
                <span
                  key={cat}
                  className="text-[10px] font-bold uppercase tracking-wider text-[#C02030] bg-[#C02030]/10 px-2.5 py-0.5 rounded-full"
                >
                  {getCategoryLabel(cat, lang)}
                </span>
              ))}
          </div>

          <div className="flex items-center gap-1">
            {normalizeBrandList(product.brand || []).map((b) => (
              <span
                key={b}
                className="text-[10px] font-semibold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md"
              >
                {b}
              </span>
            ))}
          </div>
        </div>

        {/* Product Image Showcase (Updates when variant/color button is selected) */}
        <div className="relative h-48 w-full my-2.5 flex items-center justify-center bg-white/60 rounded-2xl border border-gray-100 overflow-hidden">
          {Boolean(product.discountPercent && product.discountPercent > 0) && (
            <span className="absolute top-2.5 left-2.5 z-10 bg-[#C02030] text-white text-[10px] font-black px-2.5 py-1 rounded-full shadow-md tracking-wider uppercase">
              -{product.discountPercent}% OFF
            </span>
          )}
          {Boolean(product.inStockCR || (product.localStockQuantity || 0) > 0 || product.stockStatus === "IN_STOCK_CR") && (
            <span className="absolute top-2.5 right-2.5 z-10 bg-emerald-600/95 backdrop-blur-xs text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-sm flex items-center gap-1">
              <Check className="w-3 h-3" />
              <span>
                {lang === "es" ? "En Stock CR · Inmediato" : "In Stock CR · Immediate"}
              </span>
            </span>
          )}
          {Boolean(product.audios && product.audios.length > 0) && (
            <span className="absolute bottom-2.5 right-2.5 z-10 bg-white/95 backdrop-blur-xs text-slate-800 text-[10px] font-bold px-2.5 py-1 rounded-full shadow-xs flex items-center gap-1.5 border border-gray-200/90">
              <Volume2 className="w-3 h-3 text-[#C02030]" />
              <span>{t.badgeAudioHd}</span>
            </span>
          )}
          <Image
            src={imgSrc}
            alt={lang === "en" && (product as any).nameEn ? (product as any).nameEn : product.p_title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-contain p-2 group-hover:scale-105 transition-transform duration-500"
            onError={() => {
              setImgIdx((prev) => (prev + 1 < candidateImages.length ? prev + 1 : prev));
            }}
          />
        </div>

        {/* Star Reviews */}
        <div className="mb-1.5">
          <StarRating reviews={product.reviews} />
        </div>

        {/* Title */}
        <h3 className="text-base font-bold text-[#111827] mb-1.5 leading-snug group-hover:text-[#C02030] transition-colors line-clamp-2">
          {lang === "en" && (product as any).nameEn ? (product as any).nameEn : product.p_title}
        </h3>

        {/* Description */}
        <p className="text-xs text-gray-600 line-clamp-2 mb-3 leading-relaxed">
          {getDescriptionSnippet(product.description, lang)}
        </p>

        {/* Compatibility Badge */}
        <div className="mb-3">
          {compStatus.isUniversal ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
              <Check className="w-3 h-3 text-emerald-600" />
              <span>{t.productsUniversalFit}</span>
            </span>
          ) : compStatus.isCompatible ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
              <Check className="w-3 h-3 text-emerald-600" />
              <span>Compatible con tu {vehicle?.brandName} {vehicle?.modelName}</span>
            </span>
          ) : (
            <div className="text-[11px] text-gray-500 flex items-start gap-1">
              <span className="font-semibold text-gray-700">{t.productsFitsSxs}</span>
              <span className="line-clamp-1">{product.comp?.join(", ")}</span>
            </div>
          )}
        </div>

        {/* Requirements Notice */}
        {product.requirements && (
          <div className="mb-4 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-950 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="leading-snug">
              <span className="font-bold text-amber-900">{t.productsRequirementsNotice}: </span>
              <span className="text-amber-900/90">{product.requirements}</span>
            </div>
          </div>
        )}
      </div>

      {/* Pricing Section */}
      <div className="pt-4 border-t border-gray-200/90 space-y-3">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-gray-500 font-medium">
            {t.productsPricePiece}
          </span>
          <div className="text-right">
            {Boolean(product.discountPercent && product.discountPercent > 0 && product.originalPriceCRC && product.originalPriceCRC > 0) ? (
              <div className="flex flex-col items-end">
                <div className="flex items-center justify-end gap-1.5 flex-wrap">
                  <span className="text-xs text-gray-400 line-through font-mono">
                    {formatCRC((product.originalPriceCRC || 0) + totalDeltaCRC)}
                  </span>
                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-rose-50 text-[#C02030] border border-rose-200">
                    -{product.discountPercent}%
                  </span>
                  <span className="text-xl font-black text-[#C02030]">
                    {formatCRC(effectivePriceCRC)}
                  </span>
                </div>
                <span className="text-[10px] text-gray-400 font-bold">
                  {t.productsPriceIncludesIva || (lang === "es" ? "IVA incluido" : "VAT included")}
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-end">
                <div className="flex items-baseline justify-end">
                  <span className="text-xl font-black text-[#111827]">
                    {formatCRC(effectivePriceCRC)}
                  </span>
                </div>
                <span className="text-[10px] text-gray-400 font-bold">
                  {t.productsPriceIncludesIva || (lang === "es" ? "IVA incluido" : "VAT included")}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Free installation badge */}
        {isFreeInstallation && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold shadow-xs">
            <Wrench className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t.productsInstallationFree}</span>
          </div>
        )}

        {/* Actions: Add to Cart & WhatsApp */}
        <div className="flex items-center gap-2 pt-1">
          {product.isCombo ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClick();
              }}
              className="flex-1 py-3 px-4 rounded-full bg-[#111827] hover:bg-[#C02030] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm hover:scale-[1.02] cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>{t.catalogViewComboBtn || (lang === "es" ? "Ver Combo" : "View Combo")}</span>
            </button>
          ) : hasRequiredTextInputs ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClick();
              }}
              className="flex-1 py-3 px-4 rounded-full bg-[#111827] hover:bg-[#C02030] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm hover:scale-[1.02] cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>{t.catalogConfigureBtn || (lang === "es" ? "Configurar" : "Configure")}</span>
            </button>
          ) : (
            <button
              onClick={(e) => onAddToCart(e, product, selectedParametersList, effectivePriceCRC, cardImageUrl)}
              className="flex-1 py-3 px-4 rounded-full bg-[#111827] hover:bg-[#C02030] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm hover:scale-[1.02] cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>{t.productsAddToCart}</span>
            </button>
          )}

          <a
            href={getWhatsAppUrl(
              `¡Hola ZxZ Mods! Me interesa cotizar la pieza: ${product.p_title} (ID: ${product.id}). ${
                selectedParametersList.length > 0
                  ? `Configuración: ${selectedParametersList.map((p) => `${p.parameterName}: ${p.optionLabel}`).join(", ")}. `
                  : ""
              }Precio: ${formatCRC(effectivePriceCRC)}.`
            )}
            onClick={(e) => e.stopPropagation()}
            target="_blank"
            rel="noopener noreferrer"
            className="p-3 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors border border-emerald-200"
            title={t.productsQuoteWhatsapp}
          >
            <MessageCircle className="w-4 h-4" />
          </a>
        </div>
      </div>
    </div>
  );
}

function ProductsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Search and filter params from URL
  const initialQuery = searchParams.get("q") || "";
  const initialCategory = searchParams.get("category") || "all";
  const initialVehicleBrand = searchParams.get("vehicleBrand") || searchParams.get("sxs") || "all";
  const initialDistributorBrand = searchParams.get("distributorBrand") || parseBrandParam(searchParams) || "all";
  const initialInStock = searchParams.get("inStock") === "true";
  const initialDiscounted = searchParams.get("discounted") === "true";

  const { t, lang } = useLanguage();
  const { addItem } = useCart();
  const { requireVehicleBeforeAction, vehicle } = useGarage();

  // Component state
  const ITEMS_PER_PAGE = 16; // 4 products per row × 4 rows = 16 items max per page (User Requirement)
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageDirection, setPageDirection] = useState<"next" | "prev">("next");
  const gridTopRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedVehicleBrand, setSelectedVehicleBrand] = useState(initialVehicleBrand);
  const [selectedDistributorBrand, setSelectedDistributorBrand] = useState(initialDistributorBrand);
  const [inStockOnly, setInStockOnly] = useState(initialInStock);
  const [inStockCROnly, setInStockCROnly] = useState(false);
  const [discountedOnly, setDiscountedOnly] = useState(initialDiscounted);
  const [onlyCompatibleWithGarage, setOnlyCompatibleWithGarage] = useState(false);
  const [selectedModelSlug, setSelectedModelSlug] = useState<string>(
    () => searchParams.get("vehicleModel") || ""
  );
  const [selectedModelCategory, setSelectedModelCategory] = useState<string>(
    () => searchParams.get("modelCategory") || searchParams.get("vehicleCategory") || "all"
  );
  const [sortBy, setSortBy] = useState<"relevant" | "price-asc" | "price-desc" | "stars">("relevant");

  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  const [allCatalogCategories, setAllCatalogCategories] = useState<string[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [isCategoriesExpanded, setIsCategoriesExpanded] = useState(false);
  const [categoryFilterQuery, setCategoryFilterQuery] = useState("");
  const categoryScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [availableVehicleBrands, setAvailableVehicleBrands] = useState<
    Array<{
      slug: string;
      title: string;
      logoUrl?: string | null;
      defaultVehicleImageUrl?: string | null;
      count: number;
    }>
  >([]);
  const [availableDistributorBrands, setAvailableDistributorBrands] = useState<
    Array<{ name: string; count: number; code?: string | null; slug?: string | null }>
  >([]);
  const [dealerBrandSearchRefs, setDealerBrandSearchRefs] = useState<DealerBrandSearchRef[]>([]);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [autoAppliedFeedback, setAutoAppliedFeedback] = useState<string | null>(null);
  const searchBarContainerRef = useRef<HTMLDivElement>(null);
  const lastAutoParsedUrlQRef = useRef<string>("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(initialQuery);
  const [hasInStock, setHasInStock] = useState(false);
  const [hasDiscounted, setHasDiscounted] = useState(false);
  const [sxsBrandModels, setSxsBrandModels] = useState<
    Record<
      string,
      Array<{
        id: string;
        name: string;
        code?: string | null;
        slug: string;
        category?: string | null;
        modelCategory?: string | null;
        imageUrl?: string | null;
      }>
    >
  >({});

  const activeSxsBrand = useMemo(() => {
    if (!selectedVehicleBrand || selectedVehicleBrand === "all") return null;
    const target = selectedVehicleBrand.toLowerCase().trim();
    const foundDb = availableVehicleBrands.find((b) => b.slug.toLowerCase() === target);
    const known = getSxsBrandBySlug(target);
    if (foundDb) {
      return {
        id: foundDb.slug,
        slug: foundDb.slug,
        title: foundDb.title,
        logoUrl: foundDb.logoUrl || getBrandLogo(target) || "/images/logo.png",
        sxsImageUrl: foundDb.defaultVehicleImageUrl || known?.sxsImageUrl || "/images/sxs/cfmoto_sxs.png",
        descriptionEs: known?.descriptionEs || `Catálogo y modelos especializados para ${foundDb.title}`,
        descriptionEn: known?.descriptionEn || `Specialized catalog and models for ${foundDb.title}`,
        exploreLink: known?.exploreLink || `/productos?sxs=${foundDb.slug}`,
        models: known?.models || [],
      };
    }
    return known || null;
  }, [selectedVehicleBrand, availableVehicleBrands]);

  // Model categories under the selected brand (including ATV categories as requested)
  const activeBrandCategories = useMemo(() => {
    if (!selectedVehicleBrand || selectedVehicleBrand === "all") return [];
    const brandModels = sxsBrandModels[selectedVehicleBrand.toLowerCase()] || [];
    const catMap = new Map<string, number>();

    brandModels.forEach((m) => {
      const cat = (m.modelCategory && m.modelCategory.trim()) || (m.category && m.category.trim()) || "Otros";
      catMap.set(cat, (catMap.get(cat) || 0) + 1);
    });

    return Array.from(catMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => {
        const aAtv = a.name.toLowerCase().includes("atv");
        const bAtv = b.name.toLowerCase().includes("atv");
        if (aAtv && !bAtv) return 1;
        if (!aAtv && bAtv) return -1;
        return a.name.localeCompare(b.name);
      });
  }, [selectedVehicleBrand, sxsBrandModels]);

  // Intro animation state for SxS brands (CFMOTO, CAN-AM, POLARIS)
  const [activeIntroBrand, setActiveIntroBrand] = useState<string | null>(() => {
    const sxsParam = (initialVehicleBrand || "").toLowerCase().trim();
    const isIntro = searchParams.get("intro") === "true";
    if (isIntro && (sxsParam === "cfmoto" || sxsParam === "can-am" || sxsParam === "polaris")) {
      return sxsParam;
    }
    return null;
  });

  // Determine if a specific vehicle model is actively selected or searched
  const selectedVehicleModel = useMemo(() => {
    const currentModels = sxsBrandModels[selectedVehicleBrand?.toLowerCase()] || [];
    if (currentModels.length === 0) return null;

    if (selectedModelSlug) {
      const targetSlug = selectedModelSlug.toLowerCase().trim();
      const match = currentModels.find(
        (m) =>
          m.slug.toLowerCase() === targetSlug ||
          m.name.toLowerCase() === targetSlug ||
          (Boolean(m.code) && m.code!.toLowerCase() === targetSlug)
      );
      if (match) return match;
    }

    const qNorm = searchQuery.toLowerCase().trim();
    if (qNorm) {
      const match = currentModels.find(
        (m) =>
          m.name.toLowerCase() === qNorm ||
          m.slug.toLowerCase() === qNorm ||
          (Boolean(m.code) && m.code!.toLowerCase() === qNorm)
      );
      if (match) return match;
    }

    if (onlyCompatibleWithGarage && vehicle) {
      const vNameNorm = `${vehicle.brandName || ""} ${vehicle.modelName || ""}`.toLowerCase().trim();
      const vSlugNorm = (vehicle.modelSlug || "").toLowerCase().trim();
      for (const mod of currentModels) {
        if (
          mod.slug.toLowerCase() === vSlugNorm ||
          vNameNorm.includes(mod.name.toLowerCase().trim()) ||
          vSlugNorm.includes(mod.slug.toLowerCase())
        ) {
          return mod;
        }
      }
    }

    return null;
  }, [sxsBrandModels, selectedVehicleBrand, selectedModelSlug, searchQuery, onlyCompatibleWithGarage, vehicle]);

  const bannerVehicleImageUrl = useMemo(() => {
    if (
      selectedVehicleModel?.imageUrl &&
      selectedVehicleModel.imageUrl.trim() &&
      selectedVehicleModel.imageUrl !== "null" &&
      selectedVehicleModel.imageUrl !== "undefined"
    ) {
      return selectedVehicleModel.imageUrl.trim();
    }
    if (selectedModelCategory && selectedModelCategory !== "all") {
      const brandModels = sxsBrandModels[selectedVehicleBrand.toLowerCase()] || [];
      const catModelWithImg = brandModels.find(
        (m) =>
          (m.modelCategory?.toLowerCase() === selectedModelCategory.toLowerCase() ||
            m.category?.toLowerCase() === selectedModelCategory.toLowerCase()) &&
          m.imageUrl &&
          m.imageUrl.trim() &&
          m.imageUrl !== "null" &&
          m.imageUrl !== "undefined"
      );
      if (catModelWithImg?.imageUrl) {
        return catModelWithImg.imageUrl.trim();
      }
    }
    return activeSxsBrand?.sxsImageUrl || "/images/sxs/cfmoto_sxs.png";
  }, [selectedVehicleModel, selectedModelCategory, selectedVehicleBrand, sxsBrandModels, activeSxsBrand]);

  const [bannerImageError, setBannerImageError] = useState(false);

  useEffect(() => {
    setBannerImageError(false);
  }, [bannerVehicleImageUrl]);

  const finalBannerImageUrl = bannerImageError
    ? (activeSxsBrand?.sxsImageUrl || "/images/sxs/cfmoto_sxs.png")
    : bannerVehicleImageUrl;

  // Helper to update URL params smoothly
  const updateUrlParams = (newParams: Record<string, string | null | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(newParams).forEach(([k, v]) => {
      if (v === null || v === undefined || v === "" || v === "all") {
        params.delete(k);
      } else {
        params.set(k, v);
      }
    });
    router.replace(`/productos?${params.toString()}`, { scroll: false });
  };

  // Sync state when URL params change
  useEffect(() => {
    if (searchParams.get("q") !== null) {
      setSearchQuery(searchParams.get("q") || "");
    }
    if (searchParams.get("category") !== null) {
      setSelectedCategory(searchParams.get("category") || "all");
    }
    const vb = searchParams.get("vehicleBrand") || searchParams.get("sxs");
    setSelectedVehicleBrand(vb || "all");

    const vm = searchParams.get("vehicleModel");
    setSelectedModelSlug(vm || "");

    const mc = searchParams.get("modelCategory") || searchParams.get("vehicleCategory");
    setSelectedModelCategory(mc || "all");

    const db = searchParams.get("distributorBrand") || parseBrandParam(searchParams);
    setSelectedDistributorBrand(db || "all");

    setInStockOnly(searchParams.get("inStock") === "true");
    setDiscountedOnly(searchParams.get("discounted") === "true");

    const isGarage = searchParams.get("garage") === "true" || searchParams.get("compatible") === "true";
    if (isGarage) {
      setOnlyCompatibleWithGarage(true);
    }

    const sxsParam = (vb || "").toLowerCase().trim();
    const isIntro = searchParams.get("intro") === "true";
    if (isIntro && (sxsParam === "cfmoto" || sxsParam === "can-am" || sxsParam === "polaris")) {
      setActiveIntroBrand(sxsParam);
    }
  }, [searchParams]);

  const handleIntroComplete = () => {
    setActiveIntroBrand(null);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("intro");
    router.replace(`/productos?${params.toString()}`, { scroll: false });
  };

  // Debounce text search slightly so live typing doesn't hammer the API
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Close smart suggestions dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchBarContainerRef.current && !searchBarContainerRef.current.contains(event.target as Node)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Build Smart Search context from live catalog metadata
  const smartSearchContext = useMemo(
    () => ({
      distributorBrands: availableDistributorBrands,
      vehicleBrands: availableVehicleBrands,
      sxsBrandModels,
      categories: allCatalogCategories.length > 0 ? allCatalogCategories : availableCategories,
      dealerBrandRefs: dealerBrandSearchRefs.length > 0 ? dealerBrandSearchRefs : undefined,
    }),
    [
      availableDistributorBrands,
      availableVehicleBrands,
      sxsBrandModels,
      allCatalogCategories,
      availableCategories,
      dealerBrandSearchRefs,
    ]
  );

  // Instant smart suggestion pills while typing
  const smartSearchSuggestions = useMemo(() => {
    if (!searchQuery.trim() || searchQuery.trim().length < 2) return [];
    return buildSmartSearchSuggestions(searchQuery, smartSearchContext, lang);
  }, [searchQuery, smartSearchContext, lang]);

  const applySmartFiltersPayload = useCallback(
    (
      payload: {
        distributorBrand?: string;
        vehicleBrand?: string;
        modelCategory?: string;
        vehicleModel?: string;
        category?: string;
        remainingQuery?: string;
      },
      feedbackLabel?: string
    ) => {
      const nextUrlUpdates: Record<string, string | null> = {};

      if (payload.distributorBrand) {
        setSelectedDistributorBrand(payload.distributorBrand);
        nextUrlUpdates.distributorBrand = payload.distributorBrand;
        nextUrlUpdates.brand = null;
        nextUrlUpdates.marca = null;
      }

      if (payload.vehicleBrand) {
        setSelectedVehicleBrand(payload.vehicleBrand);
        nextUrlUpdates.vehicleBrand = payload.vehicleBrand;
        nextUrlUpdates.sxs = null;

        if (payload.modelCategory) {
          setSelectedModelCategory(payload.modelCategory);
          nextUrlUpdates.modelCategory = payload.modelCategory;
        } else {
          setSelectedModelCategory("all");
          nextUrlUpdates.modelCategory = null;
        }

        if (payload.vehicleModel) {
          setSelectedModelSlug(payload.vehicleModel);
          nextUrlUpdates.vehicleModel = payload.vehicleModel;
        } else {
          setSelectedModelSlug("");
          nextUrlUpdates.vehicleModel = null;
        }
      }

      if (payload.category) {
        setSelectedCategory(payload.category);
        nextUrlUpdates.category = payload.category;
      }

      const nextQ = (payload.remainingQuery || "").trim();
      setSearchQuery(nextQ);
      setDebouncedSearchQuery(nextQ);
      nextUrlUpdates.q = nextQ || null;
      setIsSearchFocused(false);

      if (feedbackLabel) {
        setAutoAppliedFeedback(feedbackLabel);
        setTimeout(() => {
          setAutoAppliedFeedback((prev) => (prev === feedbackLabel ? null : prev));
        }, 4000);
      }

      updateUrlParams(nextUrlUpdates);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searchParams, router]
  );

  // Auto-parse incoming URL ?q=... (e.g. from Navbar search) once live catalog metadata has loaded
  useEffect(() => {
    const urlQ = (searchParams.get("q") || "").trim();
    if (!urlQ) {
      lastAutoParsedUrlQRef.current = "";
      return;
    }
    const metadataReady =
      availableDistributorBrands.length > 0 ||
      availableVehicleBrands.length > 0 ||
      Object.keys(sxsBrandModels).length > 0;
    if (!metadataReady) return;
    if (lastAutoParsedUrlQRef.current === urlQ) return;

    lastAutoParsedUrlQRef.current = urlQ;
    const parsed = parseSmartSearchQuery(urlQ, smartSearchContext, lang);
    if (parsed.hasDetectedFilters) {
      const labelText = parsed.matchedLabels.map((m) => m.label).join(" + ");
      applySmartFiltersPayload(
        {
          distributorBrand: parsed.distributorBrand,
          vehicleBrand: parsed.vehicleBrand,
          modelCategory: parsed.modelCategory,
          vehicleModel: parsed.vehicleModel,
          category: parsed.category,
          remainingQuery: parsed.remainingQuery,
        },
        labelText
      );
    }
  }, [
    searchParams,
    availableDistributorBrands,
    availableVehicleBrands,
    sxsBrandModels,
    smartSearchContext,
    lang,
    applySmartFiltersPayload,
  ]);

  // Fetch products dynamically from backend API (Zero Mock Data)
  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    const params = new URLSearchParams();
    if (debouncedSearchQuery.trim()) params.set("q", debouncedSearchQuery.trim());
    if (selectedCategory && selectedCategory !== "all") params.set("category", selectedCategory);
    if (selectedVehicleBrand && selectedVehicleBrand !== "all") params.set("vehicleBrand", selectedVehicleBrand);
    if (selectedDistributorBrand && selectedDistributorBrand !== "all") params.set("distributorBrand", selectedDistributorBrand);
    if (inStockOnly) params.set("inStock", "true");
    if (discountedOnly) params.set("discounted", "true");
    if (sortBy && sortBy !== "relevant") params.set("sort", sortBy);
    if (selectedModelCategory && selectedModelCategory !== "all") {
      params.set("modelCategory", selectedModelCategory);
    }
    if (selectedModelSlug) {
      params.set("vehicleModel", selectedModelSlug);
      if (selectedVehicleBrand && selectedVehicleBrand !== "all") {
        params.set("vehicleBrand", selectedVehicleBrand);
      }
    } else if (onlyCompatibleWithGarage && vehicle) {
      params.set("vehicleModel", vehicle.modelSlug || `${vehicle.brandName} ${vehicle.modelName}`);
      params.set("vehicleBrand", vehicle.brandSlug || vehicle.brandName);
      if (vehicle.year) params.set("vehicleYear", String(vehicle.year));
    }

    params.set("includeCombos", "true");
    fetch(`/api/products?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data.success && Array.isArray(data.products)) {
          setProducts(data.products);

          // Dynamic parameters strictly from backend response
          const returnedCounts = data.categoryCounts && typeof data.categoryCounts === "object" ? data.categoryCounts : {};
          if (data.categoryCounts && typeof data.categoryCounts === "object") {
            setCategoryCounts(data.categoryCounts);
          }

          if (Array.isArray(data.allCategories) && data.allCategories.length > 0) {
            setAllCatalogCategories(data.allCategories);
          }

          if (Array.isArray(data.categories)) {
            setAvailableCategories(data.categories);
            const lowerCat = selectedCategory.toLowerCase();
            const existsInReturned = data.categories.map((c: string) => c.toLowerCase()).includes(lowerCat);
            const count = returnedCounts[lowerCat];
            if (
              selectedCategory !== "all" &&
              (!existsInReturned || (typeof count === "number" && count <= 0))
            ) {
              setSelectedCategory("all");
              updateUrlParams({ category: null });
            }
          }

          if (Array.isArray(data.availableVehicleBrands)) {
            setAvailableVehicleBrands(data.availableVehicleBrands);
          }

          if (Array.isArray(data.availableDistributorBrands)) {
            setAvailableDistributorBrands(data.availableDistributorBrands);
          }

          if (Array.isArray(data.dealerBrandSearchRefs)) {
            setDealerBrandSearchRefs(data.dealerBrandSearchRefs);
          }

          setHasInStock(Boolean(data.hasInStock));
          setHasDiscounted(Boolean(data.hasDiscounted));

          if (data.sxsBrandModels) {
            setSxsBrandModels(data.sxsBrandModels);
          }
        }
      })
      .catch((err) => console.error("Error fetching products:", err))
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [
    debouncedSearchQuery,
    selectedCategory,
    selectedVehicleBrand,
    selectedDistributorBrand,
    inStockOnly,
    discountedOnly,
    sortBy,
    onlyCompatibleWithGarage,
    selectedModelSlug,
    selectedModelCategory,
    vehicle,
  ]);

  // Handle Search Input Submission (Patch 2.0 Smart Auto-Selection on Enter / Buscar)
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setDebouncedSearchQuery("");
      setIsSearchFocused(false);
      updateUrlParams({ q: null });
      return;
    }

    const parsed = parseSmartSearchQuery(trimmed, smartSearchContext, lang);
    if (parsed.hasDetectedFilters) {
      const labelText = parsed.matchedLabels.map((m) => m.label).join(" + ");
      lastAutoParsedUrlQRef.current = parsed.remainingQuery;
      applySmartFiltersPayload(
        {
          distributorBrand: parsed.distributorBrand,
          vehicleBrand: parsed.vehicleBrand,
          modelCategory: parsed.modelCategory,
          vehicleModel: parsed.vehicleModel,
          category: parsed.category,
          remainingQuery: parsed.remainingQuery,
        },
        labelText
      );
    } else {
      lastAutoParsedUrlQRef.current = trimmed;
      setDebouncedSearchQuery(trimmed);
      setIsSearchFocused(false);
      updateUrlParams({ q: trimmed });
    }
  };

  const handleSelectSmartSuggestion = (sug: SmartSearchSuggestion) => {
    lastAutoParsedUrlQRef.current = sug.apply.remainingQuery || "";
    applySmartFiltersPayload(sug.apply, sug.label);
  };

  const handleClearFilters = () => {
    lastAutoParsedUrlQRef.current = "";
    setSearchQuery("");
    setDebouncedSearchQuery("");
    setAutoAppliedFeedback(null);
    setSelectedCategory("all");
    setSelectedVehicleBrand("all");
    setSelectedModelCategory("all");
    setSelectedDistributorBrand("all");
    setSelectedModelSlug("");
    setInStockOnly(false);
    setInStockCROnly(false);
    setDiscountedOnly(false);
    setOnlyCompatibleWithGarage(false);
    setSortBy("relevant");
    router.replace("/productos", { scroll: false });
  };

  // Scroll helpers and state for categories carousel & drawer
  // Only categories that strictly have matching products (count > 0) under the selected parameters
  const validAvailableCategories = useMemo(() => {
    return availableCategories.filter((cat) => {
      const count = categoryCounts[cat.toLowerCase()];
      return typeof count === "number" ? count > 0 : true;
    });
  }, [availableCategories, categoryCounts]);

  const checkCategoryScroll = useCallback(() => {
    const el = categoryScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = categoryScrollRef.current;
    if (!el) return;
    checkCategoryScroll();
    el.addEventListener("scroll", checkCategoryScroll, { passive: true });
    window.addEventListener("resize", checkCategoryScroll);
    return () => {
      el.removeEventListener("scroll", checkCategoryScroll);
      window.removeEventListener("resize", checkCategoryScroll);
    };
  }, [validAvailableCategories, checkCategoryScroll]);

  // Center active category into view
  useEffect(() => {
    if (!categoryScrollRef.current || isCategoriesExpanded) return;
    const activeBtn = categoryScrollRef.current.querySelector<HTMLElement>('[data-active="true"]');
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
    const timer = setTimeout(checkCategoryScroll, 300);
    return () => clearTimeout(timer);
  }, [selectedCategory, isCategoriesExpanded, checkCategoryScroll]);

  const scrollCategories = (direction: "left" | "right") => {
    const el = categoryScrollRef.current;
    if (!el) return;
    const scrollAmount = direction === "left" ? -280 : 280;
    el.scrollBy({ left: scrollAmount, behavior: "smooth" });
  };

  const handleCategoryWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = categoryScrollRef.current;
    if (!el) return;
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) {
      if (el.scrollWidth > el.clientWidth) {
        el.scrollLeft += e.deltaY;
      }
    }
  };

  const handleCategorySelect = (category: string) => {
    setSelectedCategory(category);
    updateUrlParams({ category: category === "all" ? null : category });
  };

  const filteredAvailableCategories = useMemo(() => {
    if (!categoryFilterQuery.trim()) return validAvailableCategories;
    const q = categoryFilterQuery.toLowerCase().trim();
    return validAvailableCategories.filter((cat) => {
      const label = getCategoryLabel(cat, lang).toLowerCase();
      return label.includes(q) || cat.toLowerCase().includes(q);
    });
  }, [validAvailableCategories, categoryFilterQuery, lang]);

  // Add product to cart with selected parameters and effective price
  const handleAddToCart = (
    e: React.MouseEvent,
    product: ProductItem,
    selectedParams?: SelectedParameterItem[],
    effectivePrice?: number,
    chosenImage?: string
  ) => {
    e.stopPropagation();
    if (product.isCombo) {
      router.push(`/combos/${product.slug}`);
      return;
    }
    const needsRequiredText = (product.parameters || []).some(
      (p: any) => p.type === "text_input" && p.required !== false
    );
    if (needsRequiredText) {
      router.push(`/productos/${product.id}`);
      return;
    }
    const isIncluded = Boolean(
      product.price?.I_price?.includes ||
      (product as any).isInstallationIncluded
    );

    const effectiveCRC = effectivePrice ?? product.price.T_price;
    const paramsList = selectedParams || [];
    const paramSlug = paramsList.length > 0 ? paramsList.map((p) => `${p.parameterId}_${p.optionId}`).join("__") : "";
    const uniqueId = paramSlug ? `${product.id}__${paramSlug}` : product.id;

    addItem({
      type: "PRODUCT",
      id: uniqueId,
      sku: product.slug.toUpperCase(),
      title: lang === "en" ? ((product as any).nameEn || product.p_title) : ((product as any).nameEs || product.p_title),
      titleEs: (product as any).nameEs || product.p_title,
      titleEn: (product as any).nameEn || (product as any).nameEs || product.p_title,
      nameEs: (product as any).nameEs || product.p_title,
      nameEn: (product as any).nameEn || (product as any).nameEs || product.p_title,
      brand: product.brand?.[0] || "Bikeman Performance",
      comp: product.comp,
      priceCRC: effectiveCRC,
      basePriceCRC: product.price.T_price,
      selectedParameters: paramsList,
      installationPriceCRC: isIncluded ? 0 : (Number(product.price?.I_price?.I_price) || 0),
      withInstallation: isIncluded,
      freeInstallation: isIncluded,
      imageUrl: chosenImage || (product.imageUrl && product.imageUrl.trim()) || product.imgs?.[0] || "/images/logo.png",
      homeInstallation: product.homeInstallation !== false,
      supplierStockStatus: product.supplierStockStatus,
      supplierStockMessage: (lang === "es" ? product.supplierStockMessageEs : product.supplierStockMessageEn) || undefined,
      supplierLeadDaysMin: product.supplierLeadDaysMin,
      supplierLeadDaysMax: product.supplierLeadDaysMax,
    });
  };

  // Check if product is compatible with active garage vehicle
  const checkVehicleCompatibility = (product: ProductItem) => {
    const isUniversal = isUniversalFit(product.comp);
    if (isUniversal) return { isCompatible: true, isUniversal: true };

    if (!vehicle) return { isCompatible: false, isUniversal: false, pending: true };

    const isCompatible = isProductCompatibleWithVehicle(product, vehicle);
    return { isCompatible, isUniversal: false, pending: false };
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    selectedCategory !== "all" ||
    selectedVehicleBrand !== "all" ||
    selectedDistributorBrand !== "all" ||
    Boolean(selectedModelSlug) ||
    inStockOnly ||
    discountedOnly ||
    onlyCompatibleWithGarage;

  // Reset pagination to page 1 when filters or search query change
  useEffect(() => {
    setCurrentPage(1);
    setPageDirection("next");
  }, [
    searchQuery,
    selectedCategory,
    selectedVehicleBrand,
    selectedDistributorBrand,
    inStockOnly,
    discountedOnly,
    sortBy,
    onlyCompatibleWithGarage,
    selectedModelSlug,
    selectedModelCategory,
    vehicle,
  ]);

  const hasInStockCR = useMemo(
    () =>
      products.some(
        (p) =>
          p.inStockCR ||
          (p.localStockQuantity || 0) > 0 ||
          p.stockStatus === "IN_STOCK_CR"
      ),
    [products]
  );

  // Filter products by vehicle compatibility & CR immediate stock
  const displayedProducts = useMemo(() => {
    let base = products;
    if (inStockCROnly) {
      base = base.filter(
        (p) =>
          p.inStockCR ||
          (p.localStockQuantity || 0) > 0 ||
          p.stockStatus === "IN_STOCK_CR"
      );
    }
    if (!onlyCompatibleWithGarage || !vehicle) return base;
    const filtered = base.filter((p) => {
      const { isCompatible, isUniversal } = checkVehicleCompatibility(p);
      return isCompatible || isUniversal;
    });
    return sortCatalogProductsByBrandAndUniversal(filtered, {
      sort: sortBy,
      hasCompatibilityFilter: true,
    });
  }, [products, inStockCROnly, onlyCompatibleWithGarage, vehicle, sortBy]);

  const totalPages = Math.max(1, Math.ceil(displayedProducts.length / ITEMS_PER_PAGE));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedProducts = useMemo(() => {
    const startIdx = (safeCurrentPage - 1) * ITEMS_PER_PAGE;
    return displayedProducts.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  }, [displayedProducts, safeCurrentPage, ITEMS_PER_PAGE]);

  const handlePageChange = (newPage: number, direction: "next" | "prev") => {
    setPageDirection(direction);
    setCurrentPage(newPage);
    if (gridTopRef.current) {
      const yOffset = -100;
      const y = gridTopRef.current.getBoundingClientRect().top + window.scrollY + yOffset;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#1A1A1D] flex flex-col justify-between selection:bg-[#C02030] selection:text-white">
      {activeIntroBrand && (
        <SxsBrandIntro
          brand={activeIntroBrand}
          onComplete={handleIntroComplete}
        />
      )}
      <NotificationBanner />
      <Navbar />

      <main className="flex-1 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-20 sm:pt-24 pb-16 w-full">
        {/* Navigation Breadcrumb: To the right of 'Inicio', show the words used in search or '...' */}
        <div className="flex items-center gap-2 text-xs text-gray-500 mb-4">
          <Link href="/" className="hover:text-black flex items-center gap-1 transition-colors">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Inicio</span>
          </Link>
          <span>/</span>
          <span className="font-semibold text-gray-900 font-mono">
            {searchQuery.trim()
              ? searchQuery.trim()
              : activeSxsBrand
              ? activeSxsBrand.title
              : "..."}
          </span>
        </div>

        {/* Special SXS Brand Search Header Banner */}
        {activeSxsBrand && (
          <div className="relative mb-6 rounded-3xl overflow-hidden bg-gradient-to-b from-[#F7F8FA] via-[#FFFFFF] to-[#EDEFF2] border border-gray-200/90 p-6 sm:p-8 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl text-center md:text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#C02030]/10 border border-[#C02030]/20 text-[11px] font-black text-[#C02030] uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-[#C02030] animate-pulse" />
                <span>{lang === "es" ? "Búsqueda por Marca SXS" : "SXS Brand Search"}</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-black text-[#111827] tracking-tight">
                {lang === "es"
                  ? `Catálogo Especializado ${activeSxsBrand.title}`
                  : `${activeSxsBrand.title} Specialized Catalog`}
              </h2>

              {/* Brand Model Categories Button Row & Sub-Model Refinement */}
              {(() => {
                const currentModels = sxsBrandModels[selectedVehicleBrand?.toLowerCase()] || [];
                if (loading && activeBrandCategories.length === 0) {
                  return (
                    <div className="pt-2 flex flex-wrap items-center gap-2 justify-center md:justify-start">
                      <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        {t.productsBrandCategoriesHeading}:
                      </span>
                      <div className="h-7 w-24 rounded-xl bg-gray-200 animate-pulse" />
                      <div className="h-7 w-28 rounded-xl bg-gray-200 animate-pulse" />
                      <div className="h-7 w-24 rounded-xl bg-gray-200 animate-pulse" />
                    </div>
                  );
                }
                if (activeBrandCategories.length === 0 && currentModels.length === 0) return null;

                // Sub-models to display under the selected category (or all if "all")
                const visibleModels = selectedModelCategory !== "all"
                  ? currentModels.filter(
                      (m) =>
                        (m.modelCategory && m.modelCategory.toLowerCase() === selectedModelCategory.toLowerCase()) ||
                        (m.category && m.category.toLowerCase() === selectedModelCategory.toLowerCase())
                    )
                  : currentModels;

                return (
                  <div className="pt-2 space-y-3">
                    {/* Primary Button Row: Model Categories in Brand (including ATV categories) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 justify-center md:justify-start">
                        <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                          {t.productsBrandCategoriesHeading}:
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 justify-center md:justify-start">
                        {/* "All Categories" Button */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedModelCategory("all");
                            setSelectedModelSlug("");
                            updateUrlParams({ modelCategory: null, vehicleModel: null });
                          }}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer shadow-xs ${
                            selectedModelCategory === "all" && !selectedModelSlug
                              ? "bg-[#C02030] text-white border-[#C02030] shadow-sm scale-[1.02]"
                              : "bg-white text-gray-700 border-gray-200 hover:border-gray-400 hover:bg-gray-50"
                          }`}
                        >
                          {t.productsAllModelCategories}
                        </button>

                        {/* Category Buttons (e.g. Maverick X3, Maverick R, Defender, Outlander (ATV), etc.) */}
                        {activeBrandCategories.map((cat) => {
                          const isCatSelected = selectedModelCategory.toLowerCase() === cat.name.toLowerCase();
                          return (
                            <button
                              key={cat.name}
                              type="button"
                              onClick={() => {
                                if (isCatSelected) {
                                  setSelectedModelCategory("all");
                                  setSelectedModelSlug("");
                                  updateUrlParams({ modelCategory: null, vehicleModel: null });
                                } else {
                                  setSelectedModelCategory(cat.name);
                                  setSelectedModelSlug("");
                                  updateUrlParams({ modelCategory: cat.name, vehicleModel: null });
                                }
                              }}
                              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer flex items-center gap-1.5 shadow-xs ${
                                isCatSelected
                                  ? "bg-[#111827] text-white border-[#111827] shadow-sm scale-[1.02]"
                                  : "bg-white text-gray-800 border-gray-200 hover:border-gray-400 hover:bg-gray-50"
                              }`}
                            >
                              <span>{cat.name}</span>
                              {cat.count > 0 && (
                                <span
                                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                                    isCatSelected
                                      ? "bg-white/20 text-white"
                                      : "bg-gray-100 text-gray-600"
                                  }`}
                                >
                                  {cat.count}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Secondary Row: Specific Model Chips (when refined to a category or when sub-models exist) */}
                    {visibleModels.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-gray-200/60">
                        <div className="flex items-center gap-2 justify-center md:justify-start">
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                            {selectedModelCategory !== "all"
                              ? `${selectedModelCategory} - ${t.productsModelsInCategory}:`
                              : `${t.productsModelsInCategory}:`}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 justify-center md:justify-start">
                          {visibleModels.map((mod) => {
                            const modNameNorm = mod.name.toLowerCase().trim();
                            const modCodeNorm = (mod.code || "").toLowerCase().trim();
                            const modSlugNorm = mod.slug.toLowerCase().trim();
                            const qNorm = searchQuery.toLowerCase().trim();
                            const selModelNorm = selectedModelSlug.toLowerCase().trim();

                            const isSelected = selModelNorm
                              ? selModelNorm === modSlugNorm ||
                                selModelNorm === modNameNorm ||
                                (Boolean(modCodeNorm) && selModelNorm === modCodeNorm)
                              : Boolean(qNorm) && (
                                  qNorm === modNameNorm ||
                                  qNorm === modSlugNorm ||
                                  (Boolean(modCodeNorm) && qNorm === modCodeNorm)
                                );

                            return (
                              <button
                                key={mod.id || mod.slug}
                                type="button"
                                onClick={() => {
                                  if (isSelected) {
                                    setSelectedModelSlug("");
                                    updateUrlParams({ vehicleModel: null });
                                  } else {
                                    setSelectedModelSlug(mod.slug);
                                    updateUrlParams({ vehicleModel: mod.slug });
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all border cursor-pointer ${
                                  isSelected
                                    ? "bg-[#C02030] text-white border-[#C02030] shadow-sm"
                                    : "bg-white text-gray-600 border-gray-200 hover:border-gray-400 hover:text-black"
                                }`}
                              >
                                {mod.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Clear Brand Filter Pill */}
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedVehicleBrand("all");
                    setSelectedModelCategory("all");
                    setSelectedModelSlug("");
                    updateUrlParams({ vehicleBrand: null, sxs: null, modelCategory: null, vehicleModel: null });
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-[#C02030] font-semibold transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{lang === "es" ? "Quitar filtro de marca SXS" : "Clear SXS brand filter"}</span>
                </button>
              </div>
            </div>

            {/* SxS Isolated Vehicle Visual with Studio Shadow */}
            <div className="relative w-64 sm:w-80 h-44 sm:h-52 flex items-center justify-center flex-shrink-0">
              <div className="relative w-full h-full">
                <Image
                  key={finalBannerImageUrl}
                  src={finalBannerImageUrl}
                  alt={selectedVehicleModel ? `${selectedVehicleModel.name} SxS` : `${activeSxsBrand.title} SxS`}
                  fill
                  className="object-contain drop-shadow-md transition-all duration-300"
                  priority
                  onError={() => setBannerImageError(true)}
                />
              </div>
              <div className="absolute bottom-1 inset-x-8 h-4 bg-gradient-to-t from-gray-300/40 to-transparent blur-md rounded-full pointer-events-none" />
            </div>
          </div>
        )}

        {/* Prominent Search & Filter Toolbar */}
        <div className="bg-[#F8F9FA] border border-gray-200 rounded-3xl p-4 sm:p-5 mb-8 shadow-sm space-y-3.5">
          {/* Search Input Bar with Patch 2.0 Smart Auto-Selection & Instant Suggestions */}
          <div ref={searchBarContainerRef} className="relative space-y-2">
            <form onSubmit={handleSearchSubmit} className="relative flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setIsSearchFocused(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setIsSearchFocused(false);
                    }
                  }}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsSearchFocused(true);
                  }}
                  placeholder={t.productsSearchPlaceholder}
                  className="w-full pl-11 pr-10 py-2.5 rounded-2xl bg-white border border-gray-200 text-xs sm:text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C02030]/20 focus:border-[#C02030] transition-all shadow-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      lastAutoParsedUrlQRef.current = "";
                      setSearchQuery("");
                      setDebouncedSearchQuery("");
                      setIsSearchFocused(false);
                      const params = new URLSearchParams(searchParams.toString());
                      params.delete("q");
                      router.replace(`/productos?${params.toString()}`, { scroll: false });
                    }}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                {/* Smart Auto-Select Suggestions Dropdown */}
                {isSearchFocused && smartSearchSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-gray-200 rounded-2xl shadow-xl z-40 overflow-hidden p-2 space-y-1.5">
                    <div className="flex items-center justify-between px-2.5 pt-0.5 pb-1 border-b border-gray-100">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 text-[#C02030]" />
                        <span>{t.smartSearchSuggestionsHeader}</span>
                      </span>
                      <span className="text-[10px] text-gray-400 hidden sm:inline">
                        {t.smartSearchApplyHint}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 px-1 pb-0.5">
                      {smartSearchSuggestions.map((sug) => (
                        <button
                          key={sug.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectSmartSuggestion(sug)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                            sug.kind === "combined"
                              ? "bg-[#111827] text-white border-[#111827] hover:bg-[#C02030] hover:border-[#C02030] shadow-xs"
                              : sug.kind === "vehicle"
                              ? "bg-rose-50/70 text-[#C02030] border-rose-200 hover:bg-[#C02030] hover:text-white"
                              : sug.kind === "brand"
                              ? "bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-900 hover:text-white"
                              : "bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-600 hover:text-white"
                          }`}
                        >
                          {sug.kind === "combined" && <Sparkles className="w-3 h-3 shrink-0" />}
                          {sug.kind === "vehicle" && <Car className="w-3 h-3 shrink-0" />}
                          {sug.kind === "category" && <Tag className="w-3 h-3 shrink-0" />}
                          {sug.kind === "brand" && <Wrench className="w-3 h-3 shrink-0" />}
                          <span>{sug.label}</span>
                          {sug.sublabel && (
                            <span className="text-[10px] font-medium opacity-75 hidden sm:inline">
                              • {sug.sublabel}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="py-2.5 px-6 rounded-2xl bg-[#111827] hover:bg-[#C02030] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{lang === "es" ? "Buscar" : "Search"}</span>
              </button>
            </form>

            {autoAppliedFeedback && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                <Sparkles className="w-3 h-3 text-emerald-600" />
                <span>
                  {t.smartSearchAutoAppliedNotice}: <strong>{autoAppliedFeedback}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setAutoAppliedFeedback(null)}
                  className="ml-1 text-emerald-700 hover:text-emerald-950 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* Dual-Mode Category Navigation (Horizontal Carousel + Expandable Grid) */}
          <div className="relative w-full border-t border-b border-gray-200/80 py-2 bg-gradient-to-r from-gray-50/40 via-white to-gray-50/40 rounded-xl">
            {/* Header row: Category count info & Expand/Collapse toggle */}
            <div className="flex items-center justify-between px-1 pb-1.5 text-xs">
              <div className="flex items-center gap-1.5 text-gray-500 font-semibold">
                <Tag className="w-3.5 h-3.5 text-[#C02030]" />
                <span className="uppercase tracking-wider text-[11px] font-bold text-gray-700">
                  {t.productsFilterCategory}
                </span>
                <span className="text-[10px] bg-gray-200/70 text-gray-700 px-1.5 py-0.5 rounded-full font-bold">
                  {validAvailableCategories.length} {t.productsCategoriesCount}
                </span>
                {selectedCategory !== "all" && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[#C02030] font-bold pl-1">
                    • {getCategoryLabel(selectedCategory, lang)}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsCategoriesExpanded(!isCategoriesExpanded);
                  if (isCategoriesExpanded) setCategoryFilterQuery("");
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold text-gray-700 hover:text-[#C02030] hover:bg-gray-100 transition-colors cursor-pointer border border-gray-200 bg-white shadow-2xs"
                title={isCategoriesExpanded ? t.productsCollapseCategories : t.productsViewAllCategories}
              >
                <LayoutGrid className="w-3 h-3 text-gray-500" />
                <span>
                  {isCategoriesExpanded
                    ? t.productsCollapseCategories
                    : `${t.productsViewAllCategories} (${validAvailableCategories.length})`}
                </span>
                {isCategoriesExpanded ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            </div>

            {/* EXPANDED VIEW: Multi-row wrap with instant category search filter */}
            {isCategoriesExpanded ? (
              <div className="pt-2 pb-1 space-y-2.5">
                <div className="relative max-w-xs">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={categoryFilterQuery}
                    onChange={(e) => setCategoryFilterQuery(e.target.value)}
                    placeholder={t.productsSearchCategory}
                    className="w-full pl-8 pr-7 py-1 text-xs bg-white border border-gray-200 rounded-lg outline-none focus:border-[#C02030] transition-colors"
                  />
                  {categoryFilterQuery && (
                    <button
                      type="button"
                      onClick={() => setCategoryFilterQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 max-h-56 overflow-y-auto pr-1">
                  <button
                    type="button"
                    onClick={() => handleCategorySelect("all")}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all border cursor-pointer ${
                      selectedCategory === "all"
                        ? "bg-[#C02030] text-white border-[#C02030] shadow-xs"
                        : "bg-white text-gray-700 border-gray-200 hover:border-gray-400 hover:text-black hover:bg-gray-50"
                    }`}
                  >
                    {t.productsAllCategories}
                  </button>

                  {filteredAvailableCategories.map((cat) => {
                    const isSelected = selectedCategory.toLowerCase() === cat.toLowerCase();
                    const count = categoryCounts[cat.toLowerCase()];
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleCategorySelect(cat)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-all border cursor-pointer ${
                          isSelected
                            ? "bg-[#C02030] text-white border-[#C02030] shadow-xs font-bold"
                            : "bg-white text-gray-700 border-gray-200 hover:border-gray-400 hover:text-black hover:bg-gray-50"
                        }`}
                      >
                        <span>{getCategoryLabel(cat, lang)}</span>
                        {typeof count === "number" && (
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                              isSelected ? "bg-white/25 text-white" : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {filteredAvailableCategories.length === 0 && (
                    <span className="text-xs text-gray-400 italic py-1">
                      {lang === "es" ? "No se encontraron categorías" : "No categories found"}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              /* CAROUSEL VIEW: Smooth scroll strip with left/right buttons and gradient edge masks */
              <div className="relative group">
                {/* Left scroll chevron button & gradient fade */}
                {canScrollLeft && (
                  <div className="absolute left-0 top-0 bottom-0 z-10 flex items-center pr-4 bg-gradient-to-r from-[#F8F9FA] via-[#F8F9FA]/90 to-transparent">
                    <button
                      type="button"
                      onClick={() => scrollCategories("left")}
                      className="p-1 rounded-full bg-white border border-gray-300 shadow-md text-gray-700 hover:text-[#C02030] hover:border-[#C02030] hover:scale-110 transition-all cursor-pointer"
                      title={t.productsScrollCategoriesLeft}
                      aria-label={t.productsScrollCategoriesLeft}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Right scroll chevron button & gradient fade */}
                {canScrollRight && (
                  <div className="absolute right-0 top-0 bottom-0 z-10 flex items-center pl-4 bg-gradient-to-l from-[#F8F9FA] via-[#F8F9FA]/90 to-transparent">
                    <button
                      type="button"
                      onClick={() => scrollCategories("right")}
                      className="p-1 rounded-full bg-white border border-gray-300 shadow-md text-gray-700 hover:text-[#C02030] hover:border-[#C02030] hover:scale-110 transition-all cursor-pointer"
                      title={t.productsScrollCategoriesRight}
                      aria-label={t.productsScrollCategoriesRight}
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div
                  ref={categoryScrollRef}
                  onWheel={handleCategoryWheel}
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth px-1 py-0.5"
                >
                  <button
                    type="button"
                    data-active={selectedCategory === "all"}
                    onClick={() => handleCategorySelect("all")}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all border shrink-0 cursor-pointer ${
                      selectedCategory === "all"
                        ? "bg-[#C02030] text-white border-[#C02030] shadow-xs"
                        : "bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:text-black"
                    }`}
                  >
                    {t.productsAllCategories}
                  </button>

                  {validAvailableCategories.map((cat) => {
                    const isSelected = selectedCategory.toLowerCase() === cat.toLowerCase();
                    const count = categoryCounts[cat.toLowerCase()];
                    return (
                      <button
                        key={cat}
                        type="button"
                        data-active={isSelected}
                        onClick={() => handleCategorySelect(cat)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-all border shrink-0 cursor-pointer ${
                          isSelected
                            ? "bg-[#C02030] text-white border-[#C02030] shadow-xs font-bold"
                            : "bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:text-black"
                        }`}
                      >
                        <span>{getCategoryLabel(cat, lang)}</span>
                        {typeof count === "number" && (
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                              isSelected ? "bg-white/25 text-white" : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Secondary Controls: Separated Filter Parameters (Category, Vehicle Brand, Distributor Brand, In Stock, Discounted) & Sorting */}
          <div className="space-y-2.5 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {/* Category Dropdown Selector for instant lookup */}
              <CustomSelect
                value={selectedCategory}
                onChange={handleCategorySelect}
                labelPrefix={`${t.productsFilterCategory}:`}
                options={[
                  {
                    value: "all",
                    label: t.productsAllCategories,
                    count: validAvailableCategories.length,
                  },
                  ...validAvailableCategories.map((cat) => ({
                    value: cat,
                    label: getCategoryLabel(cat, lang),
                    count: categoryCounts[cat.toLowerCase()],
                  })),
                ]}
              />

              {/* 1. Vehicle Brand Selector (SxS Platform Brand - e.g. CFMOTO, Can-Am, Polaris, Kawasaki...) */}
              <CustomSelect
                value={selectedVehicleBrand}
                onChange={(newVb) => {
                  setSelectedVehicleBrand(newVb);
                  setSelectedModelCategory("all");
                  setSelectedModelSlug("");
                  updateUrlParams({ vehicleBrand: newVb, sxs: null, modelCategory: null, vehicleModel: null });
                }}
                labelPrefix={`${t.productsFilterVehicleBrand}:`}
                options={[
                  {
                    value: "all",
                    label: t.productsAllVehicleBrands,
                    count: availableVehicleBrands.length,
                  },
                  ...availableVehicleBrands.map((vb) => ({
                    value: vb.slug,
                    label: vb.title,
                    count: vb.count,
                  })),
                ]}
              />

              {/* 2. Distributor / Parts Manufacturer Brand Selector (e.g. EVP, Shock Therapy, Bikeman...) */}
              <CustomSelect
                value={selectedDistributorBrand}
                onChange={(newDb) => {
                  setSelectedDistributorBrand(newDb);
                  updateUrlParams({ distributorBrand: newDb, brand: null, marca: null });
                }}
                labelPrefix={`${t.productsFilterDistributorBrand}:`}
                options={[
                  {
                    value: "all",
                    label: t.productsAllDistributorBrands,
                    count: availableDistributorBrands.length,
                  },
                  ...availableDistributorBrands.map((db) => ({
                    value: db.name,
                    label: db.name,
                    count: db.count,
                  })),
                ]}
              />

              {/* 3. In Stock Filter Toggle Button (Strictly only shown if in-stock products exist or filter active) */}
              {(hasInStock || inStockOnly) && (
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !inStockOnly;
                    setInStockOnly(nextVal);
                    updateUrlParams({ inStock: nextVal ? "true" : null });
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all shadow-xs cursor-pointer ${
                    inStockOnly
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                      : "bg-white text-gray-700 border-gray-200 hover:border-gray-400 hover:bg-gray-50"
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t.productsFilterInStock}</span>
                </button>
              )}

              {/* 3B. Immediate CR Stock Filter Toggle (Strictly only shown if local CR stock exists or active) */}
              {(hasInStockCR || inStockCROnly) && (
                <button
                  type="button"
                  onClick={() => setInStockCROnly((prev) => !prev)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all shadow-xs cursor-pointer ${
                    inStockCROnly
                      ? "bg-[#065F46] text-white border-[#065F46] shadow-sm"
                      : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {lang === "es"
                      ? "Entrega Inmediata (CR)"
                      : "Immediate Stock (CR)"}
                  </span>
                </button>
              )}

              {/* 4. Discounted Filter Toggle Button (Strictly only shown if discounted products exist or filter active) */}
              {(hasDiscounted || discountedOnly) && (
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !discountedOnly;
                    setDiscountedOnly(nextVal);
                    updateUrlParams({ discounted: nextVal ? "true" : null });
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all shadow-xs cursor-pointer ${
                    discountedOnly
                      ? "bg-[#C02030] text-white border-[#C02030] shadow-sm"
                      : "bg-white text-gray-700 border-gray-200 hover:border-gray-400 hover:bg-gray-50"
                  }`}
                >
                  <Percent className="w-3.5 h-3.5" />
                  <span>{t.productsFilterDiscounted}</span>
                </button>
              )}

              {/* 5. Compatible with My Garage Toggle */}
              {vehicle && (
                <button
                  type="button"
                  onClick={() => setOnlyCompatibleWithGarage(!onlyCompatibleWithGarage)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold transition-all shadow-xs cursor-pointer ${
                    onlyCompatibleWithGarage
                      ? "bg-emerald-500 text-white border-emerald-600"
                      : "bg-white text-gray-700 border-gray-200 hover:border-gray-400"
                  }`}
                >
                  <Car className="w-3.5 h-3.5" />
                  <span>
                    {t.productsFitMyGarage} ({vehicle.brandName} {vehicle.modelName})
                  </span>
                </button>
              )}

              {/* Results count & Sort */}
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto sm:ml-auto">
                <span className="text-gray-500 font-medium text-xs whitespace-nowrap">
                  {displayedProducts.length} {t.productsCount}
                </span>

                <CustomSelect
                  value={sortBy}
                  onChange={(newSort) => {
                    setSortBy(newSort as any);
                    updateUrlParams({ sort: newSort !== "relevant" ? newSort : null });
                  }}
                  icon={<ArrowUpDown className="w-3.5 h-3.5" />}
                  align="right"
                  options={[
                    { value: "relevant", label: t.productsSortRelevant },
                    { value: "price-asc", label: t.productsSortPriceAsc },
                    { value: "price-desc", label: t.productsSortPriceDesc },
                    { value: "stars", label: t.productsSortRating },
                  ]}
                />
              </div>
            </div>

            {/* Category Button Row inside Filter Toolbar when Brand is Active */}
            {selectedVehicleBrand !== "all" && activeBrandCategories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-200/70">
                <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mr-1">
                  {t.productsBrandCategoriesHeading}:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedModelCategory("all");
                    setSelectedModelSlug("");
                    updateUrlParams({ modelCategory: null, vehicleModel: null });
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-all border cursor-pointer ${
                    selectedModelCategory === "all"
                      ? "bg-[#C02030] text-white border-[#C02030] shadow-sm"
                      : "bg-white text-gray-700 border-gray-200 hover:border-gray-400 hover:bg-gray-50"
                  }`}
                >
                  {t.productsAllModelCategories}
                </button>
                {activeBrandCategories.map((cat) => {
                  const isCatSelected = selectedModelCategory.toLowerCase() === cat.name.toLowerCase();
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => {
                        if (isCatSelected) {
                          setSelectedModelCategory("all");
                          setSelectedModelSlug("");
                          updateUrlParams({ modelCategory: null, vehicleModel: null });
                        } else {
                          setSelectedModelCategory(cat.name);
                          setSelectedModelSlug("");
                          updateUrlParams({ modelCategory: cat.name, vehicleModel: null });
                        }
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-bold transition-all border cursor-pointer flex items-center gap-1 ${
                        isCatSelected
                          ? "bg-[#111827] text-white border-[#111827] shadow-sm"
                          : "bg-white text-gray-800 border-gray-200 hover:border-gray-400 hover:bg-gray-50"
                      }`}
                    >
                      <span>{cat.name}</span>
                      {cat.count > 0 && (
                        <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                          isCatSelected ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600"
                        }`}>
                          {cat.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Active Filter Pills Bar */}
            {(selectedVehicleBrand !== "all" ||
              selectedDistributorBrand !== "all" ||
              selectedModelCategory !== "all" ||
              Boolean(selectedModelSlug) ||
              inStockOnly ||
              discountedOnly ||
              selectedCategory !== "all" ||
              searchQuery.trim() !== "" ||
              onlyCompatibleWithGarage) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-gray-500 font-medium mr-1">
                  {lang === "es" ? "Filtros activos:" : "Active filters:"}
                </span>

                {/* Vehicle Brand Pill */}
                {selectedVehicleBrand !== "all" && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#111827] text-white text-[11px] font-semibold shadow-xs">
                    <span>
                      {t.productsFilterVehicleBrand}:{" "}
                      <strong className="text-white">
                        {availableVehicleBrands.find((b) => b.slug === selectedVehicleBrand)?.title || selectedVehicleBrand.toUpperCase()}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVehicleBrand("all");
                        setSelectedModelCategory("all");
                        setSelectedModelSlug("");
                        updateUrlParams({ vehicleBrand: null, sxs: null, modelCategory: null, vehicleModel: null });
                      }}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* Brand Model Category Pill */}
                {selectedModelCategory !== "all" && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#C02030] text-white text-[11px] font-semibold shadow-xs">
                    <span>
                      {t.productsFilterModelCategory}: <strong className="text-white">{selectedModelCategory}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedModelCategory("all");
                        updateUrlParams({ modelCategory: null });
                      }}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* Specific Vehicle Model Pill */}
                {Boolean(selectedModelSlug) && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#111827] text-white text-[11px] font-semibold shadow-xs">
                    <span>
                      {lang === "es" ? "Modelo:" : "Model:"}{" "}
                      <strong className="text-white">
                        {selectedVehicleModel?.name || selectedModelSlug}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedModelSlug("");
                        updateUrlParams({ vehicleModel: null });
                      }}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* Distributor Brand Pill */}
                {selectedDistributorBrand !== "all" && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#111827] text-white text-[11px] font-semibold shadow-xs">
                    <span>
                      {t.productsFilterDistributorBrand}:{" "}
                      <strong className="text-white">{selectedDistributorBrand}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDistributorBrand("all");
                        updateUrlParams({ distributorBrand: null, brand: null, marca: null });
                      }}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* In Stock Pill */}
                {inStockOnly && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[11px] font-semibold shadow-xs">
                    <span>{t.productsFilterInStock}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setInStockOnly(false);
    setInStockCROnly(false);
                        updateUrlParams({ inStock: null });
                      }}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* Discounted Pill */}
                {discountedOnly && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#C02030] text-white text-[11px] font-semibold shadow-xs">
                    <span>{t.productsFilterDiscounted}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountedOnly(false);
                        updateUrlParams({ discounted: null });
                      }}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* Category Pill */}
                {selectedCategory !== "all" && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#111827] text-white text-[11px] font-semibold shadow-xs">
                    <span>
                      {t.productsFilterCategory}:{" "}
                      <strong className="text-white">{getCategoryLabel(selectedCategory, lang)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCategorySelect("all")}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* Search Query Pill */}
                {searchQuery.trim() !== "" && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gray-700 text-white text-[11px] font-semibold shadow-xs">
                    <span>&quot;{searchQuery}&quot;</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        updateUrlParams({ q: null });
                      }}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* Compatible with Garage Pill */}
                {onlyCompatibleWithGarage && vehicle && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[11px] font-semibold shadow-xs">
                    <span>
                      {t.productsFitMyGarage}: <strong className="text-white">{vehicle.brandName} {vehicle.modelName}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setOnlyCompatibleWithGarage(false)}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* Clear All Filters Button */}
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="text-[11px] text-[#C02030] hover:underline font-bold ml-1 cursor-pointer"
                >
                  {t.productsClearFilters}
                </button>
              </div>
            )}
          </div>
        </div>

        <div ref={gridTopRef} />

        {/* Mandatory Animated Skeleton Screen on the Same Layout (4 columns per row) */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
              <div
                key={idx}
                className="rounded-3xl border border-gray-200 bg-white p-5 space-y-3.5 shadow-sm"
              >
                <div className="flex justify-between items-center">
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-4 w-16" />
                </div>
                <Skeleton className="h-48 w-full rounded-2xl" />
                <Skeleton className="h-4 w-24 rounded-md" />
                <Skeleton className="h-5 w-3/4 rounded-md" />
                <Skeleton className="h-4 w-full rounded-md" />
                <Skeleton className="h-5 w-1/2 rounded-md" />
                <div className="pt-3.5 border-t border-gray-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-6 w-28" />
                  </div>
                  <Skeleton className="h-10 w-full rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : displayedProducts.length === 0 ? (
          /* Empty State */
          <div className="py-20 text-center max-w-md mx-auto space-y-4 bg-[#F8F9FA] rounded-3xl border border-gray-200 p-8 shadow-sm">
            <div className="w-16 h-16 rounded-full bg-red-50 text-[#C02030] flex items-center justify-center mx-auto">
              {hasActiveFilters ? <Search className="w-8 h-8" /> : <PackageOpen className="w-8 h-8" />}
            </div>
            <h3 className="text-lg font-bold text-gray-900">
              {hasActiveFilters
                ? t.productsNoResults
                : lang === "es"
                ? "Catálogo de productos en actualización"
                : "Product catalog being updated"}
            </h3>
            <p className="text-xs text-gray-500 leading-relaxed">
              {hasActiveFilters
                ? t.productsNoResultsDesc
                : lang === "es"
                ? "Próximamente estaremos agregando piezas y componentes de alto rendimiento."
                : "High-performance parts and components will be listed here soon."}
            </p>
            {hasActiveFilters && (
              <button
                onClick={handleClearFilters}
                className="py-2.5 px-6 rounded-full bg-[#111827] hover:bg-[#C02030] text-white text-xs font-bold transition-all shadow-sm"
              >
                {t.productsClearFilters}
              </button>
            )}
          </div>
        ) : (
          /* Products Grid: 4 products per row, max 5 rows (20 items) per page with DJI page transition */
          <>
            <AnimatePresence mode="wait">
              <motion.div
                key={`products-page-${safeCurrentPage}`}
                initial={{
                  opacity: 0,
                  x: pageDirection === "next" ? 18 : -18,
                }}
                animate={{
                  opacity: 1,
                  x: 0,
                }}
                exit={{
                  opacity: 0,
                  x: pageDirection === "next" ? -18 : 18,
                }}
                transition={{
                  duration: 0.25,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
              >
                {paginatedProducts.map((product, idx) => (
                  <motion.div
                    key={product.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.3,
                      delay: Math.min(idx * 0.02, 0.3),
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="h-full"
                  >
                    <ProductCatalogCard
                      product={product}
                      lang={lang}
                      t={t}
                      vehicle={vehicle}
                      checkVehicleCompatibility={checkVehicleCompatibility}
                      onAddToCart={handleAddToCart}
                      onClick={() => router.push(product.isCombo ? `/combos/${product.slug}` : `/productos/${product.id}`)}
                    />
                  </motion.div>
                ))}
              </motion.div>
            </AnimatePresence>

            <CatalogPagination
              currentPage={safeCurrentPage}
              totalItems={products.length}
              itemsPerPage={ITEMS_PER_PAGE}
              onPageChange={handlePageChange}
              layoutIdPrefix="products-pagination"
            />
          </>
        )}
      </main>

      {/* Global Site Footer */}
      <Footer />

      {/* Global Modals & Concierge */}
      <GarageModal />
      <CartDrawer />
      <FloatingConcierge />
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-[#C02030] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <ProductsContent />
    </Suspense>
  );
}
