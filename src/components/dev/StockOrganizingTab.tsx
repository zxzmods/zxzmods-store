"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { formatCRC } from "@/lib/i18n";
import { formatCompListWithYears } from "@/lib/products";
import { groupComboItemLines } from "@/lib/comboItems";
import {
  BackdoorSelect,
  BackdoorSelectOption,
} from "./BackdoorDesignPrimitives";
import {
  Search,
  Package,
  Layers,
  Plus,
  Minus,
  CheckCircle2,
  RefreshCw,
  Loader2,
  Eye,
  SlidersHorizontal,
  Zap,
  Wrench,
  Truck,
  X,
  Box,
  Check,
} from "lucide-react";

interface StockCatalogItem {
  type: "PRODUCT" | "COMBO";
  id: string;
  sku: string;
  slug: string;
  nameEs: string;
  nameEn: string;
  brandName: string;
  category: string;
  vehicleBrands?: string[];
  isUniversal?: boolean;
  imageUrl: string;
  priceCRC: number;
  originalPriceCRC: number;
  discountPercent: number;
  installationAvailable: boolean;
  isInstallationIncluded: boolean;
  installationPriceCRC: number;
  stockStatus: string;
  localStockQuantity: number;
  isInLocalStock: boolean;
  inTransitQuantity: number;
  comp: string[];
  items: string[];
}

interface StockKpis {
  productsInStockCount: number;
  combosInStockCount: number;
  totalInStockSkus: number;
  totalLocalUnits: number;
  totalInTransitUnits: number;
}

export interface StockOrganizingTabProps {
  onDataMutated?: () => void;
}

export function StockOrganizingTab({ onDataMutated }: StockOrganizingTabProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [products, setProducts] = useState<StockCatalogItem[]>([]);
  const [combos, setCombos] = useState<StockCatalogItem[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [vehicleBrands, setVehicleBrands] = useState<Array<{ slug: string; name: string }>>([]);
  const [kpis, setKpis] = useState<StockKpis>({
    productsInStockCount: 0,
    combosInStockCount: 0,
    totalInStockSkus: 0,
    totalLocalUnits: 0,
    totalInTransitUnits: 0,
  });

  // Presentable to Customers UI toggle (hides internal edit/staff chrome for walk-in showroom display)
  const [customerMode, setCustomerMode] = useState(false);

  // Filters & Search (including SKU search for products & combos)
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "PRODUCT" | "COMBO">("ALL");
  const [brandFilter, setBrandFilter] = useState("ALL");
  const [vehicleBrandFilter, setVehicleBrandFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [scopeFilter, setScopeFilter] = useState<"IN_STOCK_ONLY" | "ALL_CATALOG">("IN_STOCK_ONLY");

  const [savingItemKey, setSavingItemKey] = useState<string | null>(null);
  const [qtyInputDrafts, setQtyInputDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    msg: string;
  } | null>(null);

  const fetchStock = useCallback(async (isSilent = false) => {
    if (isSilent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch("/api/sys/stock", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setProducts(Array.isArray(data.products) ? data.products : []);
        setCombos(Array.isArray(data.combos) ? data.combos : []);
        setBrands(Array.isArray(data.brands) ? data.brands : []);
        setCategories(Array.isArray(data.categories) ? data.categories : []);
        setVehicleBrands(Array.isArray(data.vehicleBrands) ? data.vehicleBrands : []);
        if (data.kpis) setKpis(data.kpis);
      } else {
        setFeedback({
          type: "error",
          msg:
            data.error ||
            (isEs
              ? "No se pudo cargar Organización de Stock."
              : "Could not load Stock Organizing."),
        });
      }
    } catch {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Error de conexión al cargar inventario."
          : "Network error loading local stock.",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isEs]);

  useEffect(() => {
    fetchStock(false);
  }, [fetchStock]);

  const allItems = useMemo(() => [...combos, ...products], [combos, products]);

  const brandOptions: BackdoorSelectOption[] = useMemo(() => {
    const opts: BackdoorSelectOption[] = [
      {
        value: "ALL",
        label: isEs ? `Todas las Marcas (${brands.length})` : `All Part Brands (${brands.length})`,
      },
    ];
    brands.forEach((b) => opts.push({ value: b, label: b }));
    return opts;
  }, [brands, isEs]);

  const vehicleBrandOptions: BackdoorSelectOption[] = useMemo(() => {
    const opts: BackdoorSelectOption[] = [
      {
        value: "ALL",
        label: isEs ? "Marca de Vehículo (Todas)" : "Vehicle Brand (All)",
      },
    ];
    vehicleBrands.forEach((vb) => {
      opts.push({ value: vb.slug, label: vb.name });
    });
    opts.push({
      value: "UNIVERSAL",
      label: isEs ? "Universal (Todos los vehículos)" : "Universal Fit",
    });
    return opts;
  }, [vehicleBrands, isEs]);

  const categoryOptions: BackdoorSelectOption[] = useMemo(() => {
    const opts: BackdoorSelectOption[] = [
      {
        value: "ALL",
        label: isEs ? "Todas las Categorías" : "All Categories",
      },
    ];
    categories.forEach((c) => {
      const label = c.replace(/-/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
      opts.push({ value: c, label });
    });
    return opts;
  }, [categories, isEs]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const effectiveScope = customerMode ? "IN_STOCK_ONLY" : scopeFilter;

    return allItems.filter((item) => {
      if (effectiveScope === "IN_STOCK_ONLY" && !item.isInLocalStock) return false;
      if (typeFilter !== "ALL" && item.type !== typeFilter) return false;
      if (brandFilter !== "ALL" && item.brandName !== brandFilter) return false;
      if (vehicleBrandFilter !== "ALL") {
        if (vehicleBrandFilter === "UNIVERSAL") {
          if (!item.isUniversal) return false;
        } else if (!item.vehicleBrands?.includes(vehicleBrandFilter)) {
          return false;
        }
      }
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) return false;
      if (q) {
        const hay = [
          item.sku,
          item.slug,
          item.nameEs,
          item.nameEn,
          item.brandName,
          item.category,
          ...item.comp,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, customerMode, scopeFilter, typeFilter, brandFilter, vehicleBrandFilter, categoryFilter, searchQuery]);

  const handleUpdateLocalStock = async (
    item: StockCatalogItem,
    nextQtyRaw: number
  ) => {
    const nextQty = Math.max(0, Math.min(9999, Math.floor(Number(nextQtyRaw) || 0)));
    const itemKey = `${item.type}::${item.id}`;
    setSavingItemKey(itemKey);
    setFeedback(null);

    try {
      const res = await fetch("/api/sys/stock", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: item.type,
          id: item.id,
          localStockQuantity: nextQty,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setFeedback({
          type: "error",
          msg:
            data.error ||
            (isEs
              ? "Error al actualizar cantidad en stock."
              : "Failed to update stock quantity."),
        });
        return;
      }

      setQtyInputDrafts((prev) => {
        const next = { ...prev };
        delete next[itemKey];
        return next;
      });

      const title = isEs ? item.nameEs : item.nameEn;
      setFeedback({
        type: "success",
        msg:
          nextQty > 0
            ? isEs
              ? `"${title}" actualizado en Stock CR (${nextQty} uds) — Visible para entrega inmediata en tienda.`
              : `"${title}" updated in CR Stock (${nextQty} units) — Live for immediate delivery on storefront.`
            : isEs
            ? `"${title}" marcado sin stock local (0 uds).`
            : `"${title}" set to 0 local CR stock.`,
      });

      await fetchStock(true);
      onDataMutated?.();
    } catch {
      setFeedback({
        type: "error",
        msg: isEs ? "Error de red al guardar stock." : "Network error saving stock.",
      });
    } finally {
      setSavingItemKey(null);
    }
  };

  // Real Skeleton Loader (Rule 7)
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-16 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-22 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-64 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-12">
      {/* Header Bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                  customerMode
                    ? "bg-[#065F46] text-white"
                    : "bg-[#0F172A] text-white"
                }`}
              >
                {customerMode
                  ? isEs
                    ? "DISPONIBLE PARA ENTREGA / INSTALACIÓN INMEDIATA"
                    : "IN STOCK · IMMEDIATE DELIVERY / INSTALLATION"
                  : isEs
                  ? "CATÁLOGO · INVENTARIO LOCAL CR"
                  : "CATALOG · LOCAL CR STOCK"}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0F172A] mt-1">
              {customerMode
                ? isEs
                  ? "Inventario Disponible en Costa Rica — ZxZ Mods"
                  : "Available Costa Rica Stock — ZxZ Mods"
                : isEs
                ? "Organización de Stock"
                : "Stock Organizing"}
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              {customerMode
                ? isEs
                  ? "Productos y combos físicamente disponibles en taller para entrega o instalación inmediata."
                  : "Products and combos physically available at our workshop for immediate pickup or installation."
                : isEs
                ? "Marca productos y combos disponibles en Stock CR con su cantidad exacta. Se actualiza automáticamente al completar Revisión en Bodega."
                : "Mark products and combos in CR Stock with exact quantities. Updates automatically once Warehouse Check completes in Products Organization."}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!customerMode && (
              <button
                type="button"
                onClick={() => fetchStock(true)}
                disabled={refreshing}
                className="zxz-btn-secondary text-xs flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                <span>{isEs ? "Actualizar" : "Refresh"}</span>
              </button>
            )}

            {/* Customer Presentation Mode Toggle */}
            <button
              type="button"
              onClick={() => setCustomerMode((prev) => !prev)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer shadow-2xs ${
                customerMode
                  ? "bg-[#0F172A] hover:bg-slate-800 text-white"
                  : "bg-[#ECFDF5] hover:bg-emerald-100 text-[#065F46] border border-[#A7F3D0]"
              }`}
            >
              {customerMode ? (
                <>
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{isEs ? "Volver a Modo Staff" : "Exit Customer View"}</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isEs ? "Vista Presentable Cliente" : "Customer View"}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Staff KPI Strip (Hidden in Customer Presentation Mode) */}
      {!customerMode && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 border-l-2 border-l-[#059669]">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
              {isEs ? "Productos en Stock CR" : "Products in CR Stock"}
            </span>
            <span className="text-2xl font-mono font-bold text-[#0F172A] tabular-nums mt-1 block">
              {kpis.productsInStockCount}
            </span>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
              {isEs ? "Combos en Stock CR" : "Combos in CR Stock"}
            </span>
            <span className="text-2xl font-mono font-bold text-[#C02030] tabular-nums mt-1 block">
              {kpis.combosInStockCount}
            </span>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
              {isEs ? "Total Unidades CR" : "Total CR Units"}
            </span>
            <span className="text-2xl font-mono font-bold text-[#065F46] tabular-nums mt-1 block">
              {kpis.totalLocalUnits}
            </span>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
              {isEs ? "Stock En Tránsito" : "Stock In Transit"}
            </span>
            <span className="text-2xl font-mono font-bold text-[#0284C7] tabular-nums mt-1 block">
              {kpis.totalInTransitUnits}
            </span>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && !customerMode && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === "error"
              ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
              : "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
          }`}
        >
          <span>{feedback.msg}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 font-bold px-1.5 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* Search Bar (SKU + Name + Brand) & Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {/* SKU / Name Search */}
          <div className="sm:col-span-2 lg:col-span-4 relative">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isEs
                  ? "Buscar producto o combo por SKU, nombre o marca..."
                  : "Search product or combo by SKU, name, or brand..."
              }
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#C02030]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#0F172A] p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="lg:col-span-2">
            <BackdoorSelect
              value={vehicleBrandFilter}
              onChange={setVehicleBrandFilter}
              options={vehicleBrandOptions}
              size="sm"
            />
          </div>

          <div className="lg:col-span-2">
            <BackdoorSelect
              value={brandFilter}
              onChange={setBrandFilter}
              options={brandOptions}
              size="sm"
            />
          </div>

          <div className="lg:col-span-2">
            <BackdoorSelect
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={categoryOptions}
              size="sm"
            />
          </div>

          {/* Type Filter */}
          <div className="sm:col-span-2 lg:col-span-2 flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-1">
            {(
              [
                { id: "ALL", es: "Todo", en: "All" },
                { id: "PRODUCT", es: "Piezas", en: "Parts" },
                { id: "COMBO", es: "Combos", en: "Combos" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`flex-1 py-1.5 px-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  typeFilter === opt.id
                    ? "bg-[#0F172A] text-white"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {isEs ? opt.es : opt.en}
              </button>
            ))}
          </div>
        </div>

        {/* Staff Scope Switch: Only In Stock CR vs All Catalog (to quickly mark new items in stock) */}
        {!customerMode && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
            <div className="inline-flex rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-1 self-start">
              <button
                type="button"
                onClick={() => setScopeFilter("IN_STOCK_ONLY")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  scopeFilter === "IN_STOCK_ONLY"
                    ? "bg-[#065F46] text-white"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>
                  {isEs
                    ? `En Stock CR (${kpis.totalInStockSkus})`
                    : `In CR Stock (${kpis.totalInStockSkus})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter("ALL_CATALOG")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  scopeFilter === "ALL_CATALOG"
                    ? "bg-[#0F172A] text-white"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {isEs
                    ? `Todo el Catálogo — Marcar Stock (${allItems.length})`
                    : `All Catalog — Mark Stock (${allItems.length})`}
                </span>
              </button>
            </div>

            <span className="text-[11px] text-[#64748B] font-mono">
              {isEs
                ? `Mostrando ${filteredItems.length} resultado(s)`
                : `Showing ${filteredItems.length} result(s)`}
            </span>
          </div>
        )}
      </div>

      {/* Results Grid (Showroom-Grade Customer Presentable Cards + Inline Staff Controls) */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-12 text-center space-y-3">
          <Box className="w-10 h-10 text-[#94A3B8] mx-auto" />
          <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">
            {isEs
              ? "No hay productos o combos en Stock CR con estos filtros"
              : "No CR Stock products or combos match these filters"}
          </h3>
          {!customerMode && scopeFilter === "IN_STOCK_ONLY" && (
            <button
              type="button"
              onClick={() => setScopeFilter("ALL_CATALOG")}
              className="zxz-btn-primary text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>
                {isEs
                  ? "Buscar en Todo el Catálogo para Marcar Stock"
                  : "Browse All Catalog to Mark Stock"}
              </span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredItems.slice(0, 120).map((item) => {
            const itemKey = `${item.type}::${item.id}`;
            const isSaving = savingItemKey === itemKey;
            const title = isEs ? item.nameEs : item.nameEn;
            const compDisplay = item.comp.length > 0 ? formatCompListWithYears(item.comp) : "";
            const draftStr =
              qtyInputDrafts[itemKey] !== undefined
                ? qtyInputDrafts[itemKey]
                : String(item.localStockQuantity);
            const groupedComboItems =
              item.type === "COMBO" ? groupComboItemLines(item.items) : [];

            return (
              <div
                key={itemKey}
                className={`bg-white rounded-2xl border overflow-hidden flex flex-col justify-between transition shadow-2xs hover:shadow-md ${
                  item.isInLocalStock
                    ? "border-[#A7F3D0]"
                    : "border-[#E2E8F0]"
                }`}
              >
                <div>
                  {/* Clean Showroom Image Frame */}
                  <div className="relative h-44 bg-[#F8FAFC] border-b border-[#E2E8F0] p-4 flex items-center justify-center">
                    <img
                      src={item.imageUrl || "/images/logo.png"}
                      alt={title}
                      className="max-h-full max-w-full object-contain"
                    />

                    {/* Top-Left Status / Type Badges */}
                    <div className="absolute top-3 left-3 flex flex-col items-start gap-1">
                      {item.isInLocalStock ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#065F46] text-white text-[10px] font-bold shadow-xs">
                          <Zap className="w-3 h-3" />
                          <span>
                            {isEs ? "Entrega Inmediata CR" : "In Stock CR"}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/95 border border-[#CBD5E1] text-[#64748B] text-[10px] font-bold">
                          <span>{isEs ? "Sin Stock Local" : "Not in CR Stock"}</span>
                        </span>
                      )}

                      {item.type === "COMBO" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#C02030] text-white text-[10px] font-bold uppercase">
                          <Layers className="w-3 h-3" />
                          <span>COMBO</span>
                        </span>
                      )}
                    </div>

                    {/* Top-Right Available Units Pill */}
                    {item.localStockQuantity > 0 && (
                      <div className="absolute top-3 right-3 px-2.5 py-1 rounded-xl bg-white/95 border border-[#A7F3D0] text-[#065F46] font-mono text-xs font-bold shadow-xs tabular-nums">
                        {item.localStockQuantity} {isEs ? "disp." : "avail."}
                      </div>
                    )}
                  </div>

                  {/* Product / Combo Details */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#64748B]">
                      <span className="font-sans font-bold text-[#334155] truncate">
                        {item.brandName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569] shrink-0">
                        {item.sku}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-[#0F172A] leading-snug break-words">
                      {title}
                    </h3>

                    {compDisplay && (
                      <p className="text-[11px] text-[#64748B] line-clamp-1">
                        {compDisplay}
                      </p>
                    )}

                    {/* Included Combo Components Preview */}
                    {groupedComboItems.length > 0 && (
                      <div className="p-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-[#64748B] block">
                          {isEs ? "Incluye:" : "Includes:"}
                        </span>
                        {groupedComboItems.slice(0, 4).map((gi, idx) => (
                          <div
                            key={idx}
                            className="flex items-start gap-1.5 text-[11px] text-[#334155]"
                          >
                            <Check className="w-3 h-3 text-[#059669] shrink-0 mt-0.5" />
                            <span className="break-words leading-tight">
                              {gi.quantity > 1 && (
                                <strong className="font-mono text-[#0F172A] mr-1">
                                  {gi.quantity}×
                                </strong>
                              )}
                              {gi.cleanText}
                            </span>
                          </div>
                        ))}
                        {groupedComboItems.length > 4 && (
                          <span className="text-[10px] font-semibold text-[#64748B] block pl-4">
                            +{groupedComboItems.length - 4}{" "}
                            {isEs ? "más..." : "more..."}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Retail Price (Customer Presentable!) */}
                    <div className="pt-1 flex items-baseline justify-between gap-2">
                      <div>
                        <span className="text-lg font-mono font-bold text-[#0F172A] tabular-nums">
                          {formatCRC(item.priceCRC)}
                        </span>
                        {item.originalPriceCRC > item.priceCRC && (
                          <span className="ml-1.5 text-xs font-mono line-through text-[#94A3B8] tabular-nums">
                            {formatCRC(item.originalPriceCRC)}
                          </span>
                        )}
                      </div>

                      {item.installationAvailable && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0284C7]">
                          <Wrench className="w-3 h-3" />
                          <span>
                            {item.isInstallationIncluded
                              ? isEs
                                ? "Inst. incluida"
                                : "Install incl."
                              : isEs
                              ? "Instalable"
                              : "Installable"}
                          </span>
                        </span>
                      )}
                    </div>

                    {!customerMode && item.inTransitQuantity > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0284C7] bg-[#EFF6FF] border border-[#BFDBFE] px-2.5 py-1 rounded-lg">
                        <Truck className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isEs
                            ? `+${item.inTransitQuantity} en camino desde Compras`
                            : `+${item.inTransitQuantity} incoming from Procurement`}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Staff Local Stock Quantity Controls (Hidden in Customer Mode) */}
                {!customerMode && (
                  <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#334155]">
                      {isEs ? "Stock CR:" : "CR Stock:"}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex items-center bg-white border border-[#CBD5E1] rounded-xl overflow-hidden">
                        <button
                          type="button"
                          disabled={isSaving || item.localStockQuantity <= 0}
                          onClick={() =>
                            handleUpdateLocalStock(item, item.localStockQuantity - 1)
                          }
                          className="w-8 h-8 flex items-center justify-center text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-35 transition cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={9999}
                          disabled={isSaving}
                          value={draftStr}
                          onChange={(e) =>
                            setQtyInputDrafts((prev) => ({
                              ...prev,
                              [itemKey]: e.target.value,
                            }))
                          }
                          onBlur={() => {
                            const parsed = parseInt(draftStr, 10);
                            if (
                              Number.isFinite(parsed) &&
                              parsed >= 0 &&
                              parsed !== item.localStockQuantity
                            ) {
                              handleUpdateLocalStock(item, parsed);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const parsed = parseInt(draftStr, 10);
                              if (Number.isFinite(parsed) && parsed >= 0) {
                                handleUpdateLocalStock(item, parsed);
                              }
                            }
                          }}
                          className="w-12 h-8 text-center font-mono text-xs font-bold text-[#0F172A] border-x border-[#E2E8F0] focus:outline-none tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() =>
                            handleUpdateLocalStock(item, item.localStockQuantity + 1)
                          }
                          className="w-8 h-8 flex items-center justify-center text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C02030]" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
