"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Navbar } from "@/components/layout/Navbar";
import { NotificationBanner } from "@/components/layout/NotificationBanner";
import { GarageModal } from "@/components/garage/GarageModal";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { FloatingConcierge } from "@/components/home/FloatingConcierge";
import { Footer } from "@/components/layout/Footer";
import { CatalogPagination } from "@/components/ui/CatalogPagination";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useLanguage } from "@/context/LanguageContext";
import { useCart } from "@/context/CartContext";
import { useGarage } from "@/context/GarageContext";
import { formatCRC } from "@/lib/i18n";
import {
  detectVehiclePlatform,
  isPlatformOrVehicleMatch,
  is4SeaterToken,
  is2SeaterToken,
  formatCompListWithYears,
  isUniversalFit,
} from "@/lib/products";
import { getSxsBrandBySlug, getBrandLogo } from "@/lib/sxsBrands";
import {
  Search,
  X,
  Car,
  ArrowLeft,
  ChevronRight,
  MessageCircle,
  Package,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Calendar,
  Check,
  Percent,
} from "lucide-react";

interface ComboItem {
  id: string;
  slug: string;
  category: string;
  titleEs: string;
  titleEn: string;
  badgeEs: string;
  badgeEn: string;
  descriptionEs: string;
  descriptionEn: string;
  priceCRC: number;
  originalPriceCRC: number;
  installationPriceCRC: number;
  discountPercent: number;
  items: string[];
  imageUrl: string;
  vehicleBrands?: string[];
  distributorBrands?: string[];
  homeInstallationAvailable?: boolean;
  availability?: any;
  stockStatus?: string;
  localStockQuantity?: number;
  inStockCR?: boolean;
  isAvailable?: boolean;
  leadDaysMin?: number;
  leadDaysMax?: number;
  comp?: string[];
  compDisplay?: string;
}

export default function CombosPage() {
  const { t, lang } = useLanguage();
  const { vehicle, openModal } = useGarage();
  const router = useRouter();

  const ITEMS_PER_PAGE = 16; // 4 combos per row × 4 rows = 16 items max per page (User Requirement)
  const [combos, setCombos] = useState<ComboItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedVehicleBrand, setSelectedVehicleBrand] = useState<string>("all");
  const [selectedModelCategory, setSelectedModelCategory] = useState<string>("all");
  const [selectedDistributorBrand, setSelectedDistributorBrand] = useState<string>("all");
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [inStockCROnly, setInStockCROnly] = useState<boolean>(false);
  const [discountedOnly, setDiscountedOnly] = useState<boolean>(false);
  const [onlyCompatibleWithGarage, setOnlyCompatibleWithGarage] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageDirection, setPageDirection] = useState<"next" | "prev">("next");
  const gridTopRef = useRef<HTMLDivElement>(null);

  const [availableVehicleBrands, setAvailableVehicleBrands] = useState<
    Array<{
      slug: string;
      title: string;
      logoUrl?: string | null;
      defaultVehicleImageUrl?: string | null;
      count: number;
    }>
  >([]);
  const [availableDistributorBrands, setAvailableDistributorBrands] = useState<Array<{ name: string; count: number }>>([]);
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
        descriptionEs: known?.descriptionEs || `Combos y paquetes especializados para ${foundDb.title}`,
        descriptionEn: known?.descriptionEn || `Specialized combos and packages for ${foundDb.title}`,
      };
    }
    return known || null;
  }, [selectedVehicleBrand, availableVehicleBrands]);

  // Model categories under the selected brand for combos (including ATV categories as requested)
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

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set("search", searchQuery.trim());
    if (selectedCategory && selectedCategory !== "all") params.set("category", selectedCategory);
    if (selectedVehicleBrand && selectedVehicleBrand !== "all") params.set("vehicleBrand", selectedVehicleBrand);
    if (selectedModelCategory && selectedModelCategory !== "all") params.set("modelCategory", selectedModelCategory);
    if (selectedDistributorBrand && selectedDistributorBrand !== "all") params.set("distributorBrand", selectedDistributorBrand);
    if (inStockOnly) params.set("inStock", "true");
    if (discountedOnly) params.set("discounted", "true");
    if (onlyCompatibleWithGarage && vehicle) {
      params.set("vehicleModel", vehicle.modelSlug || `${vehicle.brandName} ${vehicle.modelName}`);
      params.set("vehicleBrand", vehicle.brandSlug || vehicle.brandName);
      if (vehicle.year) params.set("vehicleYear", String(vehicle.year));
    }

    fetch(`/api/combos?${params.toString()}`, {
      cache: "no-store",
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate",
        Pragma: "no-cache",
      },
    })
      .then((res) => res.json())
      .then((res) => {
        if (!isMounted) return;
        if (res.success && res.data) {
          setCombos((res.data.combos || []).filter((c: any) => !c?.isArchived));
          if (Array.isArray(res.data.categories)) setCategories(res.data.categories);
          if (Array.isArray(res.data.availableVehicleBrands)) setAvailableVehicleBrands(res.data.availableVehicleBrands);
          if (Array.isArray(res.data.availableDistributorBrands)) setAvailableDistributorBrands(res.data.availableDistributorBrands);
          if (res.data.sxsBrandModels) setSxsBrandModels(res.data.sxsBrandModels);
          setHasInStock(Boolean(res.data.hasInStock));
          setHasDiscounted(Boolean(res.data.hasDiscounted));
        }
      })
      .catch((err) => console.error("Error loading combos:", err))
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [searchQuery, selectedCategory, selectedVehicleBrand, selectedModelCategory, selectedDistributorBrand, inStockOnly, discountedOnly, onlyCompatibleWithGarage, vehicle]);

  const handleClearFilters = () => {
    setSearchQuery("");
    setSelectedCategory("all");
    setSelectedVehicleBrand("all");
    setSelectedModelCategory("all");
    setSelectedDistributorBrand("all");
    setInStockOnly(false);
    setDiscountedOnly(false);
    setOnlyCompatibleWithGarage(false);
  };

  // Helper to get friendly bilingual label for any category (dynamic)
  const getCategoryLabel = (cat: string) => {
    if (cat === "all") return t.combosAllCategories;
    if (cat === "performance") return t.combosCategoryPerformance;
    if (cat === "rings") return t.combosCategoryRings;
    if (cat === "lights") return t.combosCategoryLights;
    return cat.charAt(0).toUpperCase() + cat.slice(1);
  };

  // Check if a combo is compatible with active garage vehicle (using comp tags inherited from listed products)
  const checkComboCompatibility = useCallback(
    (combo: ComboItem) => {
      if (!vehicle) return true;

      if (combo.comp && combo.comp.length > 0) {
        if (isUniversalFit(combo.comp)) return true;
        return combo.comp.some(
          (c) =>
            isPlatformOrVehicleMatch(c, vehicle.modelName) ||
            isPlatformOrVehicleMatch(c, vehicle.modelSlug) ||
            isPlatformOrVehicleMatch(c, `${vehicle.brandName} ${vehicle.modelName}`)
        );
      }

      // Fallback if comp is empty
      if (combo.vehicleBrands && combo.vehicleBrands.length > 0) {
        const vBrand = (vehicle.brandSlug || vehicle.brandName || "").toLowerCase();
        const hasBrand = combo.vehicleBrands.some(
          (b) =>
            b.toLowerCase() === vBrand ||
            vBrand.includes(b.toLowerCase()) ||
            b.toLowerCase().includes(vBrand)
        );
        if (!hasBrand) return false;
      }

      const comboText = `${combo.titleEs || ""} ${combo.titleEn || ""} ${combo.badgeEs || ""} ${combo.badgeEn || ""} ${combo.descriptionEs || ""} ${(combo.items || []).join(" ")}`.toLowerCase();
      const vehicleModelToken = vehicle.modelSlug || vehicle.modelName || "";

      if (
        (is4SeaterToken(vehicleModelToken) && is2SeaterToken(comboText)) ||
        (is2SeaterToken(vehicleModelToken) && is4SeaterToken(comboText))
      ) {
        return false;
      }

      const vPlatform = detectVehiclePlatform(vehicleModelToken);
      const comboPlatform = detectVehiclePlatform(comboText);

      if (vPlatform && comboPlatform) {
        return vPlatform === comboPlatform;
      }

      return true;
    },
    [vehicle]
  );

  const hasInStockCR = useMemo(
    () => combos.some((c) => c.inStockCR || (c.localStockQuantity || 0) > 0),
    [combos]
  );

  // Filter combos based on active category, search query, CR immediate stock, and garage vehicle
  const filteredCombos = useMemo(() => {
    let base = combos;
    if (inStockCROnly) {
      base = base.filter((c) => c.inStockCR || (c.localStockQuantity || 0) > 0);
    }
    if (!onlyCompatibleWithGarage || !vehicle) return base;
    return base.filter(checkComboCompatibility);
  }, [combos, inStockCROnly, onlyCompatibleWithGarage, vehicle, checkComboCompatibility]);

  // Reset pagination to page 1 when filters or search query change
  useEffect(() => {
    setCurrentPage(1);
    setPageDirection("next");
  }, [searchQuery, selectedCategory, selectedVehicleBrand, selectedDistributorBrand, inStockOnly, discountedOnly, onlyCompatibleWithGarage]);

  const totalPages = Math.max(1, Math.ceil(filteredCombos.length / ITEMS_PER_PAGE));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedCombos = useMemo(() => {
    const startIdx = (safeCurrentPage - 1) * ITEMS_PER_PAGE;
    return filteredCombos.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  }, [filteredCombos, safeCurrentPage, ITEMS_PER_PAGE]);

  const handlePageChange = (newPage: number, direction: "next" | "prev") => {
    setPageDirection(direction);
    setCurrentPage(newPage);
    if (gridTopRef.current) {
      const yOffset = -100;
      const y = gridTopRef.current.getBoundingClientRect().top + window.scrollY + yOffset;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    }
  };

  // Compute counts per category dynamically
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: combos.length };
    combos.forEach((c) => {
      counts[c.category] = (counts[c.category] || 0) + 1;
    });
    return counts;
  }, [combos]);

  return (
    <div className="min-h-screen bg-[#FBFBFD] text-[#111827] flex flex-col justify-between antialiased">
      <NotificationBanner />
      <Navbar />

      <main className="flex-1 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-24 sm:pt-28 pb-16 w-full">
        {/* Minimalist Top Bar: Breadcrumb + Sleek Vehicle Fitment Chip */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <Link
              href="/"
              className="hover:text-black flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{lang === "es" ? "Inicio" : "Home"}</span>
            </Link>
            <span>/</span>
            <span className="text-gray-900 font-semibold">{t.comboBreadcrumb}</span>
          </div>

          {/* Minimalist Vehicle Indicator (Blue circle replacement) */}
          <div className="flex items-center">
            {vehicle ? (
              <button
                onClick={() => openModal()}
                className="group flex items-center gap-2 px-3 py-1.5 rounded-full bg-white hover:bg-gray-50 border border-gray-200 text-xs text-gray-700 shadow-sm transition-all"
                title={t.combosChangeVehicle}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-emerald-100" />
                <span className="font-medium text-gray-900">
                  {vehicle.year} {vehicle.brandName} {vehicle.modelName}
                </span>
                <span className="text-[11px] text-[#C02030] font-semibold group-hover:underline pl-1 border-l border-gray-200">
                  {t.combosChangeVehicle}
                </span>
              </button>
            ) : (
              <button
                onClick={() => openModal()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-gray-50 border border-gray-200 text-xs text-gray-600 shadow-sm transition-all"
              >
                <Car className="w-3.5 h-3.5 text-gray-500" />
                <span>{t.combosSelectVehicle}</span>
                <span className="text-[11px] text-[#C02030] font-semibold pl-1 border-l border-gray-200">
                  +
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Special SXS Brand Search Header Banner for Combos */}
        {activeSxsBrand && (
          <div className="relative mb-6 rounded-3xl overflow-hidden bg-gradient-to-b from-[#F7F8FA] via-[#FFFFFF] to-[#EDEFF2] border border-gray-200/90 p-6 sm:p-8 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl text-center md:text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#C02030]/10 border border-[#C02030]/20 text-[11px] font-black text-[#C02030] uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-[#C02030] animate-pulse" />
                <span>{lang === "es" ? "Combos por Marca SXS" : "SXS Brand Combos"}</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-black text-[#111827] tracking-tight">
                {lang === "es"
                  ? `Combos Especializados ${activeSxsBrand.title}`
                  : `${activeSxsBrand.title} Specialized Combos`}
              </h2>

              {/* Brand Model Categories Button Row */}
              {activeBrandCategories.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <div className="flex items-center gap-2 justify-center md:justify-start">
                    <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                      {t.productsBrandCategoriesHeading}:
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 justify-center md:justify-start">
                    <button
                      type="button"
                      onClick={() => setSelectedModelCategory("all")}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer shadow-xs ${
                        selectedModelCategory === "all"
                          ? "bg-[#C02030] text-white border-[#C02030] shadow-sm scale-[1.02]"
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
                            setSelectedModelCategory(isCatSelected ? "all" : cat.name);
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
              )}

              {/* Clear Brand Filter Pill */}
              <div className="pt-1 flex flex-wrap items-center gap-3 justify-center md:justify-start">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedVehicleBrand("all");
                    setSelectedModelCategory("all");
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
                  src={activeSxsBrand.sxsImageUrl}
                  alt={`${activeSxsBrand.title} SxS`}
                  fill
                  className="object-contain drop-shadow-md transition-all duration-300"
                  priority
                />
              </div>
              <div className="absolute bottom-1 inset-x-8 h-4 bg-gradient-to-t from-gray-300/40 to-transparent blur-md rounded-full pointer-events-none" />
            </div>
          </div>
        )}

        {/* Minimalist Search & Dynamic Category Filter Section */}
        <div className="bg-white rounded-2xl border border-gray-200/80 p-4 sm:p-5 shadow-sm mb-8 space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.combosSearchPlaceholder}
                className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-gray-50 hover:bg-gray-100/70 focus:bg-white border border-gray-200 focus:border-black text-xs sm:text-sm text-gray-900 placeholder-gray-400 focus:outline-none transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Results count indicator */}
            {!loading && (
              <div className="hidden sm:flex items-center text-xs text-gray-500 font-mono whitespace-nowrap pl-2">
                <span>{filteredCombos.length}</span>
                <span className="ml-1">
                  {filteredCombos.length === 1 ? "combo" : "combos"}
                </span>
              </div>
            )}
          </div>

          {/* Dynamic Category Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 no-scrollbar scroll-smooth">
            {["all", ...categories].map((cat) => {
              const isActive = selectedCategory === cat;
              const count = categoryCounts[cat] ?? 0;

              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                    isActive
                      ? "bg-[#111827] text-white shadow-sm"
                      : "bg-gray-100/80 text-gray-600 hover:bg-gray-200 hover:text-gray-900 border border-transparent"
                  }`}
                >
                  <span>{getCategoryLabel(cat)}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-gray-200 text-gray-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Secondary Controls: Separated Filter Parameters (Vehicle Brand, Distributor Brand, In Stock, Discounted) */}
          <div className="space-y-2.5 pt-2 border-t border-gray-100 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {/* 1. Vehicle Brand Selector (Strictly only brands present in combos) */}
              <CustomSelect
                value={selectedVehicleBrand}
                onChange={setSelectedVehicleBrand}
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

              {/* 2. Distributor Brand Selector (Strictly only distributor brands present in combos) */}
              <CustomSelect
                value={selectedDistributorBrand}
                onChange={setSelectedDistributorBrand}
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

              {/* 3. In Stock Filter Toggle */}
              {(hasInStock || inStockOnly) && (
                <button
                  type="button"
                  onClick={() => setInStockOnly(!inStockOnly)}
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

              {/* 3B. Immediate CR Stock Filter Toggle */}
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

              {/* 4. Discounted Filter Toggle */}
              {(hasDiscounted || discountedOnly) && (
                <button
                  type="button"
                  onClick={() => setDiscountedOnly(!discountedOnly)}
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
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all shadow-xs cursor-pointer ${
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

              {/* Count indicator */}
              <div className="ml-auto text-xs text-gray-500 font-mono whitespace-nowrap">
                <span>{filteredCombos.length}</span>
                <span className="ml-1">
                  {filteredCombos.length === 1 ? "combo" : "combos"}
                </span>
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
                  onClick={() => setSelectedModelCategory("all")}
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
                      onClick={() => setSelectedModelCategory(isCatSelected ? "all" : cat.name)}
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
              inStockOnly ||
              discountedOnly ||
              onlyCompatibleWithGarage ||
              selectedCategory !== "all" ||
              searchQuery.trim() !== "") && (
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
                      onClick={() => setSelectedModelCategory("all")}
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
                      onClick={() => setSelectedDistributorBrand("all")}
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
                      onClick={() => setInStockOnly(false)}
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
                      onClick={() => setDiscountedOnly(false)}
                      className="p-0.5 hover:bg-white/20 rounded-full transition cursor-pointer"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                )}

                {/* Category Pill */}
                {selectedCategory !== "all" && (
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gray-700 text-white text-[11px] font-semibold shadow-xs">
                    <span>{getCategoryLabel(selectedCategory)}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedCategory("all")}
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
                      onClick={() => setSearchQuery("")}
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

        {/* Real Loading Skeleton (Rule 7: Mandatory Animated Skeleton Loaders, 4 columns per row) */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div
                key={i}
                className="bg-white border border-gray-200 rounded-3xl overflow-hidden p-5 space-y-4 animate-pulse shadow-sm"
              >
                <div className="w-full h-48 bg-gray-200 rounded-2xl" />
                <div className="space-y-2">
                  <div className="h-3 bg-gray-200 rounded w-1/3" />
                  <div className="h-5 bg-gray-200 rounded w-4/5" />
                </div>
                <div className="h-6 bg-gray-200 rounded w-1/3" />
                <div className="h-11 bg-gray-200 rounded-2xl w-full" />
              </div>
            ))}
          </div>
        ) : filteredCombos.length === 0 ? (
          /* Empty Search / Filter State */
          <div className="bg-white rounded-3xl border border-gray-200 p-12 text-center max-w-lg mx-auto my-12 shadow-sm">
            <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-gray-900 mb-1">
              {t.combosNoResults}
            </h3>
            <p className="text-xs text-gray-500 mb-5">
              {lang === "es"
                ? "Prueba cambiando el término de búsqueda o selecciona otra categoría."
                : "Try modifying your search term or select another category."}
            </p>
            <button
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("all");
              }}
              className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-800 transition-colors"
            >
              {lang === "es" ? "Restablecer Filtros" : "Reset Filters"}
            </button>
          </div>
        ) : (
          /* Simplified Minimalist Combo Cards: 4 combos per row, max 5 rows (20 items) per page */
          <>
            <AnimatePresence mode="wait">
              <motion.div
                key={`combos-page-${safeCurrentPage}`}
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
                {paginatedCombos.map((combo, idx) => {
                  const displayPrice = formatCRC(combo.priceCRC);
                  const displayOriginalPrice = formatCRC(combo.originalPriceCRC);

                  return (
                    <motion.div
                      key={combo.id}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.3,
                        delay: Math.min(idx * 0.02, 0.3),
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      onClick={() => router.push(`/combos/${combo.slug}`)}
                      className="group bg-white rounded-3xl border border-gray-200/90 hover:border-gray-400 overflow-hidden shadow-xs hover:shadow-lg transition-all duration-300 flex flex-col justify-between cursor-pointer h-full"
                    >
                      <div>
                        {/* Minimalist Image Showcase */}
                        <div className="relative w-full h-48 bg-[#F4F5F7] overflow-hidden flex items-center justify-center p-4">
                          <Image
                            src={combo.imageUrl}
                            alt={lang === "es" ? combo.titleEs : combo.titleEn}
                            fill
                            className="object-contain p-3 group-hover:scale-105 transition-transform duration-500"
                            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                          />

                          {/* Clean Badge & Discount Tags */}
                          <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap">
                            <span className="bg-black/85 backdrop-blur-md text-white text-[10px] font-semibold tracking-wider uppercase px-2.5 py-0.5 rounded-full">
                              {getCategoryLabel(combo.category)}
                            </span>
                            {/* Dynamic Stock Status Chip based on listed products */}
                            {combo.stockStatus === "OUT_OF_STOCK" || combo.isAvailable === false ? (
                              <span className="bg-rose-600/90 backdrop-blur-md text-white text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs">
                                <AlertCircle className="w-2.5 h-2.5" />
                                <span>{t.devComboStockOutOfStock}</span>
                              </span>
                            ) : combo.stockStatus === "PRE_ORDER" ? (
                              <span className="bg-blue-600/90 backdrop-blur-md text-white text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs">
                                <Calendar className="w-2.5 h-2.5" />
                                <span>{t.devComboStockPreOrder}</span>
                              </span>
                            ) : combo.stockStatus === "LOW_STOCK" ? (
                              <span className="bg-amber-600/90 backdrop-blur-md text-white text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>{t.devComboStockLowStock}</span>
                              </span>
                            ) : combo.inStockCR || (combo.localStockQuantity || 0) > 0 ? (
                              <span className="bg-emerald-700/95 backdrop-blur-md text-white text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs">
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                <span>
                                  {lang === "es"
                                    ? "En Stock CR · Inmediato"
                                    : "In Stock CR · Immediate"}
                                </span>
                              </span>
                            ) : (
                              <span className="bg-emerald-600/90 backdrop-blur-md text-white text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs">
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                <span>{t.devComboStockInStock}</span>
                              </span>
                            )}
                          </div>

                          {combo.discountPercent > 0 && (
                            <div className="absolute top-3 right-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 text-[11px] font-mono font-bold px-2 py-0.5 rounded-full backdrop-blur-md">
                              -{combo.discountPercent}%
                            </div>
                          )}
                        </div>

                        {/* Product Details */}
                        <div className="p-4 sm:p-5">
                          <div className="mb-2">
                            <span className="text-[10px] font-bold text-[#C02030] tracking-wide uppercase">
                              {lang === "es" ? combo.badgeEs : combo.badgeEn}
                            </span>
                            <h2 className="text-base font-bold text-gray-900 tracking-tight leading-snug mt-0.5 group-hover:text-[#C02030] transition-colors line-clamp-2">
                              {lang === "es" ? combo.titleEs : combo.titleEn}
                            </h2>
                            {(combo.compDisplay || formatCompListWithYears(combo.comp)) && (
                              <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 border border-gray-200 text-[10px] font-mono font-bold text-gray-700 max-w-full">
                                <Car className="w-3 h-3 text-[#C02030] shrink-0" />
                                <span className="truncate">
                                  {combo.compDisplay || formatCompListWithYears(combo.comp)}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Clean Price Block */}
                          <div className="pt-2 mb-1">
                            <div className="flex items-baseline gap-2">
                              <span className="text-xl font-extrabold font-mono text-gray-900">
                                {displayPrice}
                              </span>
                              {combo.originalPriceCRC > combo.priceCRC && (
                                <span className="text-xs text-gray-400 line-through font-mono">
                                  {displayOriginalPrice}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Minimalist CTA Section - Entices User to Click and Redirect */}
                      <div className="p-4 sm:p-5 pt-0 flex items-center gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/combos/${combo.slug}`);
                          }}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-2xl bg-[#111827] hover:bg-[#C02030] text-white font-bold text-xs tracking-wider uppercase transition-colors shadow-sm group-hover:bg-[#C02030]"
                        >
                          <span>{t.comboViewDetails}</span>
                          <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </button>

                        <Link
                          href={`/cotizar?tipo=combo&id=${combo.slug}`}
                          onClick={(e) => e.stopPropagation()}
                          className="p-2.5 rounded-2xl bg-gray-100 hover:bg-gray-200 text-gray-600 transition-colors"
                          title={
                            lang === "es"
                              ? "Cotizar por WhatsApp o consultar"
                              : "Inquire or custom quote"
                          }
                        >
                          <MessageCircle className="w-4 h-4" />
                        </Link>
                      </div>
                    </motion.div>
                  );
                })}
              </motion.div>
            </AnimatePresence>

            <CatalogPagination
              currentPage={safeCurrentPage}
              totalItems={filteredCombos.length}
              itemsPerPage={ITEMS_PER_PAGE}
              onPageChange={handlePageChange}
              layoutIdPrefix="combos-pagination"
            />
          </>
        )}
      </main>

      {/* Global Site Footer */}
      <Footer />

      {/* Global Modals & Drawers */}
      <GarageModal />
      <CartDrawer />
      <FloatingConcierge />
    </div>
  );
}
