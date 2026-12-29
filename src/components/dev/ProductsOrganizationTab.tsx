"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { formatCRC, formatUSD } from "@/lib/i18n";
import { uploadPaymentProof } from "@/lib/clientPaymentUpload";
import {
  BackdoorDrawer,
  BackdoorSelect,
  BackdoorConfirmDialog,
  BackdoorSelectOption,
} from "./BackdoorDesignPrimitives";
import {
  ToStockParameterModal,
  ToStockParamModalItem,
  ToStockConfiguredSelection,
} from "./ToStockParameterModal";
import { extractSelectableParametersForQuotation } from "./QuotationParameterSelectorModal";
import { ConfigurableParameter } from "@/lib/products";
import {
  ProcurementItemDTO,
  ProcurementStatus,
  ProcurementBrandBlock,
  PROCUREMENT_STAGES,
  ACTIVE_PROCUREMENT_STAGE_IDS,
  getProcurementStageMeta,
  getNextProcurementStage,
  groupProcurementItemsIntoBrandBlocks,
} from "@/lib/procurement";
import {
  ShoppingCart,
  Package,
  Layers,
  Search,
  ExternalLink,
  Copy,
  Check,
  Upload,
  ArrowRight,
  Truck,
  CheckCircle2,
  Plus,
  Minus,
  Trash2,
  RefreshCw,
  Loader2,
  Eye,
  Filter,
  Tag,
  Box,
  Clock,
  Sparkles,
  FileText,
  X,
  Sliders,
} from "lucide-react";

interface CostCatalogProduct {
  id: string;
  sku: string;
  slug: string;
  nameEs: string;
  nameEn: string;
  brandName: string;
  category: string;
  vehicleBrands?: string[];
  isUniversal?: boolean;
  parametersJson?: string | null;
  imageUrl: string;
  supplierUrl: string | null;
  stockStatus: string;
  localStockQuantity: number;
  costPPriceUSD: number;
  costSPriceUSD: number;
  costTotalUSD: number;
  costPPriceCRC: number;
  costSPriceCRC: number;
  costTotalCRC: number;
}

interface CostCatalogComboComponent {
  productId: string;
  sku: string;
  nameEs: string;
  nameEn: string;
  brandName: string;
  quantity: number;
  unitCostCRC: number;
  unitCostUSD: number;
  supplierUrl: string | null;
}

interface CostCatalogCombo {
  id: string;
  sku: string;
  slug: string;
  titleEs: string;
  titleEn: string;
  category: string;
  imageUrl: string;
  localStockQuantity: number;
  brands: string[];
  brandName: string;
  vehicleBrands?: string[];
  isUniversal?: boolean;
  parametersJson?: string | null;
  itemsJson?: string | null;
  components: CostCatalogComboComponent[];
  costPPriceUSD: number;
  costSPriceUSD: number;
  costTotalUSD: number;
  costPPriceCRC: number;
  costSPriceCRC: number;
  costTotalCRC: number;
}

interface StockCartEntry {
  key: string; // "PRODUCT::id" or "PRODUCT::id::paramSummary"
  type: "PRODUCT" | "COMBO";
  id: string;
  quantity: number;
  parametersSummary?: string;
  chosenImageUrl?: string;
  chosenSupplierUrl?: string;
}

export interface ProductsOrganizationTabProps {
  onDataMutated?: () => void;
}

const STOCK_CART_STORAGE_KEY = "zxz_backdoor_to_stock_cart_v1";

export function ProductsOrganizationTab({
  onDataMutated,
}: ProductsOrganizationTabProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [activeSection, setActiveSection] = useState<"buy" | "to_stock">("buy");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sellRate, setSellRate] = useState<number>(455.21);

  const [items, setItems] = useState<ProcurementItemDTO[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<CostCatalogProduct[]>([]);
  const [catalogCombos, setCatalogCombos] = useState<CostCatalogCombo[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [vehicleBrands, setVehicleBrands] = useState<Array<{ slug: string; name: string }>>([]);

  // Buy Products Filters
  const [buyBrandFilter, setBuyBrandFilter] = useState<string>("ALL");
  const [buyStageFilter, setBuyStageFilter] = useState<string>("ALL");
  const [buySourceFilter, setBuySourceFilter] = useState<"ALL" | "CUSTOMER_ORDER" | "STOCK_ORDER">("ALL");
  const [buySearch, setBuySearch] = useState<string>("");

  // Partial selection inside brand blocks (itemId -> checked)
  const [selectedItemIds, setSelectedItemIds] = useState<Record<string, boolean>>({});
  const [busyBlockKey, setBusyBlockKey] = useState<string | null>(null);
  const [trackingDraftByBlock, setTrackingDraftByBlock] = useState<Record<string, string>>({});
  const [copiedUrlId, setCopiedUrlId] = useState<string | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [deleteConfirmItem, setDeleteConfirmItem] = useState<ProcurementItemDTO | null>(null);

  // To Stock Products Filters & Cart
  const [stockSearch, setStockSearch] = useState<string>("");
  const [stockBrandFilter, setStockBrandFilter] = useState<string>("ALL");
  const [stockVehicleBrandFilter, setStockVehicleBrandFilter] = useState<string>("ALL");
  const [stockTypeFilter, setStockTypeFilter] = useState<"ALL" | "PRODUCT" | "COMBO">("ALL");
  const [stockCart, setStockCart] = useState<StockCartEntry[]>([]);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [submittingCart, setSubmittingCart] = useState(false);
  const [pendingParamModal, setPendingParamModal] = useState<{
    item: ToStockParamModalItem;
    parameters: ConfigurableParameter[];
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    msg: string;
  } | null>(null);

  // Restore To Stock Cart from localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem(STOCK_CART_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setStockCart(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STOCK_CART_STORAGE_KEY, JSON.stringify(stockCart));
    } catch {}
  }, [stockCart]);

  const fetchData = useCallback(async (isSilent = false) => {
    if (isSilent) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await fetch("/api/sys/procurement", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setItems(Array.isArray(data.items) ? data.items : []);
        setCatalogProducts(Array.isArray(data.catalogProducts) ? data.catalogProducts : []);
        setCatalogCombos(Array.isArray(data.catalogCombos) ? data.catalogCombos : []);
        setBrands(Array.isArray(data.brands) ? data.brands : []);
        setVehicleBrands(Array.isArray(data.vehicleBrands) ? data.vehicleBrands : []);
        if (Number(data.sellRate) > 300) setSellRate(Number(data.sellRate));
      } else {
        setFeedback({
          type: "error",
          msg:
            data.error ||
            (isEs
              ? "No se pudo cargar Organización de Productos."
              : "Could not load Products Organization."),
        });
      }
    } catch {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Error de conexión al cargar datos de compras."
          : "Network error loading procurement data.",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isEs]);

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  // Filtered Buy Products & Brand Blocks
  const buyBrandsAvailable = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (it.brandName) set.add(it.brandName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const buyBrandSelectOptions: BackdoorSelectOption[] = useMemo(() => {
    const opts: BackdoorSelectOption[] = [
      {
        value: "ALL",
        label: isEs
          ? `Todas las Marcas (${buyBrandsAvailable.length})`
          : `All Brands (${buyBrandsAvailable.length})`,
      },
    ];
    buyBrandsAvailable.forEach((b) => {
      const count = items.filter((it) => it.brandName === b).length;
      opts.push({
        value: b,
        label: b,
        sublabel: `${count} ${isEs ? "línea(s)" : "line(s)"}`,
      });
    });
    return opts;
  }, [buyBrandsAvailable, items, isEs]);

  const filteredBuyItems = useMemo(() => {
    const q = buySearch.trim().toLowerCase();
    return items.filter((it) => {
      if (buyBrandFilter !== "ALL" && it.brandName !== buyBrandFilter) return false;
      if (buyStageFilter !== "ALL" && it.status !== buyStageFilter) return false;
      if (buySourceFilter !== "ALL" && it.sourceType !== buySourceFilter) return false;
      if (q) {
        const hay = [
          it.brandName,
          it.productSku,
          it.productNameEs,
          it.productNameEn,
          it.orderNumber,
          it.customerName,
          it.sourceComboTitleEs,
          it.sourceComboTitleEn,
          it.trackingNumber,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, buyBrandFilter, buyStageFilter, buySourceFilter, buySearch]);

  const brandBlocks: ProcurementBrandBlock[] = useMemo(
    () => groupProcurementItemsIntoBrandBlocks(filteredBuyItems),
    [filteredBuyItems]
  );

  // KPIs for Buy Products
  const buyKpis = useMemo(() => {
    const toOrder = items.filter((i) => i.status === "NEED_TO_GET_ORDER");
    const inTransit = items.filter((i) =>
      ["SHIPPING_IN_US", "SHIPPING_TO_CR", "IN_COSTA_RICA"].includes(i.status)
    );
    const inWarehouse = items.filter((i) => i.status === "IN_WAREHOUSE_CHECK");
    const stockDest = items.filter((i) => i.sourceType === "STOCK_ORDER");
    const toOrderCostCRC = toOrder.reduce((s, i) => s + i.unitCostCRC * i.quantity, 0);
    const toOrderCostUSD = toOrder.reduce(
      (s, i) => s + (i.unitPPriceUSD + i.unitSPriceUSD) * i.quantity,
      0
    );
    return {
      toOrderUnits: toOrder.reduce((s, i) => s + i.quantity, 0),
      toOrderLines: toOrder.length,
      toOrderCostCRC,
      toOrderCostUSD,
      inTransitUnits: inTransit.reduce((s, i) => s + i.quantity, 0),
      inWarehouseUnits: inWarehouse.reduce((s, i) => s + i.quantity, 0),
      stockDestUnits: stockDest.reduce((s, i) => s + i.quantity, 0),
    };
  }, [items]);

  // Helper: get target itemIds for a block action (if user checked specific items inside that block, act only on those; otherwise act on the whole block)
  const getTargetIdsForBlock = (block: ProcurementBrandBlock): string[] => {
    const checkedInBlock = block.items
      .filter((it) => selectedItemIds[it.id])
      .map((it) => it.id);
    return checkedInBlock.length > 0
      ? checkedInBlock
      : block.items.map((it) => it.id);
  };

  // Upload Supplier Purchase Proof onto a brand block (or selected items)
  const handleUploadBlockProof = async (
    block: ProcurementBrandBlock,
    file: File
  ) => {
    setBusyBlockKey(block.blockKey);
    setFeedback(null);
    try {
      const up = await uploadPaymentProof(file);
      if (!up.success || !up.url) {
        setFeedback({
          type: "error",
          msg:
            up.error ||
            (isEs
              ? "No se pudo subir el comprobante de proveedor."
              : "Could not upload supplier purchase proof."),
        });
        return;
      }

      const targetIds = getTargetIdsForBlock(block);
      const res = await fetch("/api/sys/procurement", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemIds: targetIds,
          addPurchaseProofUrl: up.url,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setFeedback({
          type: "error",
          msg: data.error || (isEs ? "Error al adjuntar comprobante." : "Failed to attach proof."),
        });
        return;
      }

      setFeedback({
        type: "success",
        msg: isEs
          ? `Comprobante de proveedor adjuntado a ${block.brandName} (${targetIds.length} línea(s)) y sincronizado con pedidos vinculados.`
          : `Supplier purchase proof attached to ${block.brandName} (${targetIds.length} line(s)) and synced to linked orders.`,
      });
      await fetchData(true);
      onDataMutated?.();
    } catch {
      setFeedback({
        type: "error",
        msg: isEs ? "Error de red al subir comprobante." : "Network error uploading proof.",
      });
    } finally {
      setBusyBlockKey(null);
    }
  };

  // Advance or set state on a brand block (or checked subset of items in that block)
  const handleUpdateBlockStatus = async (
    block: ProcurementBrandBlock,
    targetStatus: ProcurementStatus
  ) => {
    const targetIds = getTargetIdsForBlock(block);
    setBusyBlockKey(block.blockKey);
    setFeedback(null);

    try {
      const trackingVal = trackingDraftByBlock[block.blockKey];
      const res = await fetch("/api/sys/procurement", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemIds: targetIds,
          targetStatus,
          ...(trackingVal !== undefined ? { trackingNumber: trackingVal } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setFeedback({
          type: "error",
          msg: data.error || (isEs ? "No se pudo actualizar el estado." : "Failed to update status."),
        });
        return;
      }

      // Clear checkboxes for updated items
      setSelectedItemIds((prev) => {
        const next = { ...prev };
        targetIds.forEach((id) => delete next[id]);
        return next;
      });

      const meta = getProcurementStageMeta(targetStatus);
      const extras: string[] = [];
      if (Array.isArray(data.syncedOrders) && data.syncedOrders.length > 0) {
        extras.push(
          isEs
            ? `Pedidos avanzados: ${data.syncedOrders.map((o: any) => `#${o.orderNumber}`).join(", ")}`
            : `Orders advanced: ${data.syncedOrders.map((o: any) => `#${o.orderNumber}`).join(", ")}`
        );
      }
      if (Array.isArray(data.creditedProducts) && data.creditedProducts.length > 0) {
        extras.push(
          isEs
            ? `Ingresados a Stock CR: ${data.creditedProducts.map((p: any) => `${p.name} (+${p.addedQty})`).join(", ")}`
            : `Credited to CR Stock: ${data.creditedProducts.map((p: any) => `${p.name} (+${p.addedQty})`).join(", ")}`
        );
      }
      if (Array.isArray(data.reassembledCombos) && data.reassembledCombos.length > 0) {
        extras.push(
          isEs
            ? `Combos reensamblados en Stock CR: ${data.reassembledCombos.map((c: any) => `${c.title} (+${c.addedQty})`).join(", ")}`
            : `Combos reassembled into CR Stock: ${data.reassembledCombos.map((c: any) => `${c.title} (+${c.addedQty})`).join(", ")}`
        );
      }

      setFeedback({
        type: "success",
        msg: `${block.brandName} → ${isEs ? meta.labelEs : meta.labelEn}${
          extras.length > 0 ? ` · ${extras.join(" | ")}` : ""
        }`,
      });

      await fetchData(true);
      onDataMutated?.();
    } catch {
      setFeedback({
        type: "error",
        msg: isEs ? "Error de red al actualizar estado." : "Network error updating state.",
      });
    } finally {
      setBusyBlockKey(null);
    }
  };

  const handleSaveBlockTracking = async (block: ProcurementBrandBlock) => {
    const trackingVal = (trackingDraftByBlock[block.blockKey] || "").trim();
    setBusyBlockKey(block.blockKey);
    try {
      const res = await fetch("/api/sys/procurement", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemIds: block.items.map((it) => it.id),
          trackingNumber: trackingVal,
        }),
      });
      if (res.ok) {
        setFeedback({
          type: "success",
          msg: isEs ? "Tracking guardado en el lote." : "Tracking saved on batch.",
        });
        await fetchData(true);
      }
    } finally {
      setBusyBlockKey(null);
    }
  };

  const handleDeleteStockOrderItem = async () => {
    if (!deleteConfirmItem) return;
    try {
      const qs = deleteConfirmItem.comboGroupId
        ? `comboGroupId=${encodeURIComponent(deleteConfirmItem.comboGroupId)}`
        : `id=${encodeURIComponent(deleteConfirmItem.id)}`;
      const res = await fetch(`/api/sys/procurement?${qs}`, { method: "DELETE" });
      if (res.ok) {
        setFeedback({
          type: "info",
          msg: isEs
            ? "Artículo de stock eliminado de la lista de compra."
            : "Stock order item removed from Buy Products list.",
        });
        await fetchData(true);
      }
    } finally {
      setDeleteConfirmItem(null);
    }
  };

  // =========================================================================
  // TO STOCK PRODUCTS CATALOG & CART LOGIC
  // =========================================================================
  const stockBrandOptions: BackdoorSelectOption[] = useMemo(() => {
    const opts: BackdoorSelectOption[] = [
      {
        value: "ALL",
        label: isEs ? `Todas las Marcas (${brands.length})` : `All Part Brands (${brands.length})`,
      },
    ];
    brands.forEach((b) => opts.push({ value: b, label: b }));
    return opts;
  }, [brands, isEs]);

  const stockVehicleBrandOptions: BackdoorSelectOption[] = useMemo(() => {
    const opts: BackdoorSelectOption[] = [
      {
        value: "ALL",
        label: isEs ? "Todas las Marcas de Vehículo" : "All Vehicle Brands",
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

  const matchesVehicleBrand = (
    item: { vehicleBrands?: string[]; isUniversal?: boolean },
    filterVal: string
  ): boolean => {
    if (filterVal === "ALL") return true;
    if (filterVal === "UNIVERSAL") return Boolean(item.isUniversal);
    return Boolean(item.vehicleBrands?.includes(filterVal));
  };

  const filteredStockProducts = useMemo(() => {
    if (stockTypeFilter === "COMBO") return [];
    const q = stockSearch.trim().toLowerCase();
    return catalogProducts.filter((p) => {
      if (stockBrandFilter !== "ALL" && p.brandName !== stockBrandFilter) return false;
      if (!matchesVehicleBrand(p, stockVehicleBrandFilter)) return false;
      if (q) {
        const hay = `${p.sku} ${p.nameEs} ${p.nameEn} ${p.brandName} ${p.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalogProducts, stockTypeFilter, stockBrandFilter, stockVehicleBrandFilter, stockSearch]);

  const filteredStockCombos = useMemo(() => {
    if (stockTypeFilter === "PRODUCT") return [];
    const q = stockSearch.trim().toLowerCase();
    return catalogCombos.filter((c) => {
      if (
        stockBrandFilter !== "ALL" &&
        !c.brands.includes(stockBrandFilter) &&
        c.brandName !== stockBrandFilter
      ) {
        return false;
      }
      if (!matchesVehicleBrand(c, stockVehicleBrandFilter)) return false;
      if (q) {
        const hay = `${c.sku} ${c.titleEs} ${c.titleEn} ${c.brands.join(" ")} ${c.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalogCombos, stockTypeFilter, stockBrandFilter, stockVehicleBrandFilter, stockSearch]);

  const getCartEntriesForItem = (
    type: "PRODUCT" | "COMBO",
    id: string
  ): StockCartEntry[] => stockCart.filter((e) => e.type === type && e.id === id);

  const getCartQty = (type: "PRODUCT" | "COMBO", id: string): number =>
    getCartEntriesForItem(type, id).reduce((sum, e) => sum + e.quantity, 0);

  const setCartQtyByKey = (cartKey: string, nextQty: number) => {
    const safeQty = Math.max(0, Math.min(999, Math.floor(Number(nextQty) || 0)));
    setStockCart((prev) => {
      if (safeQty <= 0) return prev.filter((e) => e.key !== cartKey);
      return prev.map((e) => (e.key === cartKey ? { ...e, quantity: safeQty } : e));
    });
  };

  const setCartQty = (type: "PRODUCT" | "COMBO", id: string, nextQty: number) => {
    const key = `${type}::${id}`;
    const safeQty = Math.max(0, Math.min(999, Math.floor(Number(nextQty) || 0)));
    setStockCart((prev) => {
      if (safeQty <= 0) return prev.filter((e) => e.key !== key);
      const exists = prev.some((e) => e.key === key);
      if (exists) {
        return prev.map((e) => (e.key === key ? { ...e, quantity: safeQty } : e));
      }
      return [...prev, { key, type, id, quantity: safeQty }];
    });
  };

  const getSelectableParamsForProduct = useCallback(
    (prod: CostCatalogProduct): ConfigurableParameter[] =>
      extractSelectableParametersForQuotation(
        {
          id: prod.id,
          slug: prod.slug,
          sku: prod.sku,
          name: isEs ? prod.nameEs : prod.nameEn,
          nameEs: prod.nameEs,
          nameEn: prod.nameEn,
          priceCRC: prod.costTotalCRC,
          type: "PRODUCT",
          parametersJson: prod.parametersJson,
        },
        catalogProducts,
        catalogCombos
      ),
    [catalogProducts, catalogCombos, isEs]
  );

  const getSelectableParamsForCombo = useCallback(
    (combo: CostCatalogCombo): ConfigurableParameter[] =>
      extractSelectableParametersForQuotation(
        {
          id: combo.id,
          slug: combo.slug,
          sku: combo.sku,
          name: isEs ? combo.titleEs : combo.titleEn,
          nameEs: combo.titleEs,
          nameEn: combo.titleEn,
          priceCRC: combo.costTotalCRC,
          type: "COMBO",
          parametersJson: combo.parametersJson,
          itemsJson: combo.itemsJson,
        },
        catalogProducts,
        catalogCombos
      ),
    [catalogProducts, catalogCombos, isEs]
  );

  const handleOpenParamModalForProduct = (prod: CostCatalogProduct) => {
    const params = getSelectableParamsForProduct(prod);
    if (params.length === 0) {
      setCartQty("PRODUCT", prod.id, getCartQty("PRODUCT", prod.id) + 1);
      return;
    }
    setPendingParamModal({
      item: {
        type: "PRODUCT",
        id: prod.id,
        sku: prod.sku,
        nameEs: prod.nameEs,
        nameEn: prod.nameEn,
        brandName: prod.brandName,
        imageUrl: prod.imageUrl,
        supplierUrl: prod.supplierUrl,
        costPPriceUSD: prod.costPPriceUSD,
        costSPriceUSD: prod.costSPriceUSD,
        costTotalUSD: prod.costTotalUSD,
        costTotalCRC: prod.costTotalCRC,
      },
      parameters: params,
    });
  };

  const handleOpenParamModalForCombo = (combo: CostCatalogCombo) => {
    const params = getSelectableParamsForCombo(combo);
    if (params.length === 0) {
      setCartQty("COMBO", combo.id, getCartQty("COMBO", combo.id) + 1);
      return;
    }
    setPendingParamModal({
      item: {
        type: "COMBO",
        id: combo.id,
        sku: combo.sku,
        nameEs: combo.titleEs,
        nameEn: combo.titleEn,
        brandName: combo.brandName,
        imageUrl: combo.imageUrl,
        supplierUrl: null,
        costPPriceUSD: combo.costPPriceUSD,
        costSPriceUSD: combo.costSPriceUSD,
        costTotalUSD: combo.costTotalUSD,
        costTotalCRC: combo.costTotalCRC,
      },
      parameters: params,
    });
  };

  const handleConfirmParameterizedStockItem = (
    configured: ToStockConfiguredSelection
  ) => {
    const cleanSummary = (configured.parametersSummary || "").trim();
    const variantKey = cleanSummary
      ? `${configured.type}::${configured.id}::${cleanSummary.toLowerCase()}`
      : `${configured.type}::${configured.id}`;

    setStockCart((prev) => {
      const existingIdx = prev.findIndex((e) => e.key === variantKey);
      if (existingIdx >= 0) {
        return prev.map((e, i) =>
          i === existingIdx
            ? {
                ...e,
                quantity: Math.min(999, e.quantity + configured.quantity),
                chosenImageUrl: configured.chosenImageUrl || e.chosenImageUrl,
                chosenSupplierUrl: configured.chosenSupplierUrl || e.chosenSupplierUrl,
              }
            : e
        );
      }
      return [
        ...prev,
        {
          key: variantKey,
          type: configured.type,
          id: configured.id,
          quantity: configured.quantity,
          parametersSummary: cleanSummary || undefined,
          chosenImageUrl: configured.chosenImageUrl,
          chosenSupplierUrl: configured.chosenSupplierUrl,
        },
      ];
    });
    setPendingParamModal(null);
  };

  // Expand To Stock Cart into Brand Blocks so staff sees exact bulk quantities & cost per brand!
  const cartSummary = useMemo(() => {
    const prodMap = new Map(catalogProducts.map((p) => [p.id, p]));
    const comboMap = new Map(catalogCombos.map((c) => [c.id, c]));

    let totalCostCRC = 0;
    let totalCostUSD = 0;
    let totalCartLines = 0;
    let totalExpandedUnits = 0;

    type CartBrandLine = {
      rowKey: string;
      cartKey: string;
      type: "PRODUCT" | "COMBO_COMPONENT";
      productId: string;
      sku: string;
      nameEs: string;
      nameEn: string;
      brandName: string;
      quantity: number;
      unitCostCRC: number;
      unitCostUSD: number;
      supplierUrl: string | null;
      parametersSummary?: string;
      fromComboTitle?: string;
      fromComboQty?: number;
    };

    const blocksByBrand = new Map<
      string,
      {
        brandName: string;
        lines: CartBrandLine[];
        totalUnits: number;
        subtotalCRC: number;
        subtotalUSD: number;
      }
    >();

    const pushLine = (line: CartBrandLine) => {
      const bName = line.brandName || "Sin Marca";
      let grp = blocksByBrand.get(bName);
      if (!grp) {
        grp = {
          brandName: bName,
          lines: [],
          totalUnits: 0,
          subtotalCRC: 0,
          subtotalUSD: 0,
        };
        blocksByBrand.set(bName, grp);
      }
      grp.lines.push(line);
      grp.totalUnits += line.quantity;
      grp.subtotalCRC += line.unitCostCRC * line.quantity;
      grp.subtotalUSD += line.unitCostUSD * line.quantity;
      totalCostCRC += line.unitCostCRC * line.quantity;
      totalCostUSD += line.unitCostUSD * line.quantity;
      totalExpandedUnits += line.quantity;
    };

    for (const entry of stockCart) {
      if (entry.type === "PRODUCT") {
        const p = prodMap.get(entry.id);
        if (!p) continue;
        totalCartLines += 1;
        pushLine({
          rowKey: `${entry.key}`,
          cartKey: entry.key,
          type: "PRODUCT",
          productId: p.id,
          sku: p.sku,
          nameEs: p.nameEs,
          nameEn: p.nameEn,
          brandName: p.brandName,
          quantity: entry.quantity,
          unitCostCRC: p.costTotalCRC,
          unitCostUSD: p.costTotalUSD,
          supplierUrl: entry.chosenSupplierUrl || p.supplierUrl,
          parametersSummary: entry.parametersSummary,
        });
      } else {
        const c = comboMap.get(entry.id);
        if (!c) continue;
        totalCartLines += 1;
        c.components.forEach((comp, idx) => {
          pushLine({
            rowKey: `${entry.key}::${idx}`,
            cartKey: entry.key,
            type: "COMBO_COMPONENT",
            productId: comp.productId,
            sku: comp.sku,
            nameEs: comp.nameEs,
            nameEn: comp.nameEn,
            brandName: comp.brandName,
            quantity: comp.quantity * entry.quantity,
            unitCostCRC: comp.unitCostCRC,
            unitCostUSD: comp.unitCostUSD,
            supplierUrl: comp.supplierUrl,
            parametersSummary: entry.parametersSummary,
            fromComboTitle: isEs ? c.titleEs : c.titleEn,
            fromComboQty: entry.quantity,
          });
        });
      }
    }

    return {
      totalCartLines,
      totalExpandedUnits,
      totalCostCRC,
      totalCostUSD: Number(totalCostUSD.toFixed(2)),
      brandBlocks: Array.from(blocksByBrand.values()).sort((a, b) =>
        a.brandName.localeCompare(b.brandName)
      ),
    };
  }, [stockCart, catalogProducts, catalogCombos, isEs]);

  const handleSubmitStockCartToBuy = async () => {
    if (stockCart.length === 0) return;
    setSubmittingCart(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/sys/procurement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries: stockCart.map((e) => ({
            type: e.type,
            id: e.id,
            quantity: e.quantity,
            parametersSummary: e.parametersSummary || undefined,
            imageUrl: e.chosenImageUrl || undefined,
            supplierUrl: e.chosenSupplierUrl || undefined,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setFeedback({
          type: "error",
          msg:
            data.error ||
            (isEs
              ? "No se pudo enviar el carrito de stock a Comprar Productos."
              : "Failed to submit stock cart to Buy Products."),
        });
        return;
      }

      setStockCart([]);
      setIsCartDrawerOpen(false);
      setActiveSection("buy");
      setBuyStageFilter("NEED_TO_GET_ORDER");
      setFeedback({
        type: "success",
        msg: isEs
          ? `Se enviaron ${data.createdCount} línea(s) para Stock CR a la lista "Comprar Productos" (combos divididos por pieza/marca).`
          : `Queued ${data.createdCount} CR Stock line(s) in "Buy Products" (combos split by component/brand).`,
      });
      await fetchData(true);
      onDataMutated?.();
    } catch {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Error de conexión al enviar el pedido de stock."
          : "Network error submitting stock order.",
      });
    } finally {
      setSubmittingCart(false);
    }
  };

  const handleCopyUrl = (url: string, id: string) => {
    navigator.clipboard.writeText(url);
    setCopiedUrlId(id);
    setTimeout(() => setCopiedUrlId(null), 1800);
  };

  // Real Loading Skeleton (Rule 7)
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-16 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-12">
      {/* Executive Header + Section Switcher */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#0F172A] text-white">
                {isEs ? "OPERACIONES · COMPRAS" : "OPERATIONS · PROCUREMENT"}
              </span>
              <span className="text-[11px] font-mono text-[#64748B]">
                T.C. ₡{sellRate.toFixed(2)}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#0F172A] mt-1">
              {isEs ? "Organización de Productos" : "Products Organization"}
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              {isEs
                ? "Gestiona compras por marca de pedidos de clientes y pedidos a costo (P_price + S_price) para Stock CR."
                : "Manage brand-grouped purchasing for customer orders and cost-price (P_price + S_price) bulk stock ordering."}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => fetchData(true)}
              disabled={refreshing}
              className="zxz-btn-secondary text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>{isEs ? "Actualizar" : "Refresh"}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsCartDrawerOpen(true)}
              className="zxz-btn-primary text-xs flex items-center gap-2"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>{isEs ? "Carrito Stock" : "Stock Cart"}</span>
              <span className="px-1.5 py-0.5 rounded-md bg-white/20 font-mono text-[11px] font-bold tabular-nums">
                {cartSummary.totalExpandedUnits}
              </span>
            </button>
          </div>
        </div>

        {/* Two Primary Sections: Buy Products vs To Stock Products */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => setActiveSection("buy")}
            className={`px-4 py-3 rounded-xl border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
              activeSection === "buy"
                ? "bg-[#0F172A] text-white border-[#0F172A] shadow-xs"
                : "bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:bg-[#F1F5F9]"
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 shrink-0" />
                <span className="text-xs sm:text-sm font-bold truncate">
                  {isEs ? "Comprar Productos" : "Buy Products"}
                </span>
              </div>
              <span
                className={`text-[10px] block mt-0.5 truncate ${
                  activeSection === "buy" ? "text-slate-300" : "text-[#64748B]"
                }`}
              >
                {isEs
                  ? "Pedidos (*un) y lotes en tránsito por marca"
                  : "Orders (*un) & brand shipment blocks"}
              </span>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full font-mono text-xs font-bold shrink-0 tabular-nums ${
                activeSection === "buy"
                  ? "bg-[#C02030] text-white"
                  : "bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]"
              }`}
            >
              {buyKpis.toOrderLines}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("to_stock")}
            className={`px-4 py-3 rounded-xl border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
              activeSection === "to_stock"
                ? "bg-[#0F172A] text-white border-[#0F172A] shadow-xs"
                : "bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:bg-[#F1F5F9]"
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Box className="w-4 h-4 shrink-0" />
                <span className="text-xs sm:text-sm font-bold truncate">
                  {isEs ? "Productos para Stock" : "To Stock Products"}
                </span>
              </div>
              <span
                className={`text-[10px] block mt-0.5 truncate ${
                  activeSection === "to_stock" ? "text-slate-300" : "text-[#64748B]"
                }`}
              >
                {isEs
                  ? "Catálogo a costo (P_price + S_price) y combos"
                  : "Cost-price catalog (P + S) & combos"}
              </span>
            </div>
            {cartSummary.totalExpandedUnits > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full font-mono text-xs font-bold shrink-0 tabular-nums ${
                  activeSection === "to_stock"
                    ? "bg-[#0284C7] text-white"
                    : "bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]"
                }`}
              >
                {cartSummary.totalExpandedUnits}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === "error"
              ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
              : feedback.type === "info"
              ? "bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]"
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

      {/* =====================================================================
          SECTION 1: BUY PRODUCTS (BRAND BLOCKS + PROOF + STATE MOVEMENTS)
          ===================================================================== */}
      {activeSection === "buy" && (
        <div className="space-y-4">
          {/* Executive KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 border-l-2 border-l-[#C02030]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                {isEs ? "Por Ordenar (*un)" : "Need to Order (*un)"}
              </span>
              <span className="text-2xl font-mono font-bold text-[#0F172A] tabular-nums mt-1 block">
                {buyKpis.toOrderUnits}{" "}
                <span className="text-xs font-normal text-[#64748B]">
                  {isEs ? "uds" : "units"}
                </span>
              </span>
              <span className="text-[11px] font-mono text-[#C02030] font-semibold mt-0.5 block tabular-nums">
                {formatUSD(buyKpis.toOrderCostUSD)} · {formatCRC(buyKpis.toOrderCostCRC)}
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                {isEs ? "En Tránsito (USA / CR)" : "In Transit (US / CR)"}
              </span>
              <span className="text-2xl font-mono font-bold text-[#0284C7] tabular-nums mt-1 block">
                {buyKpis.inTransitUnits}
              </span>
              <span className="text-[11px] text-[#64748B] mt-0.5 block">
                {isEs ? "En movimiento logístico" : "Active shipments"}
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                {isEs ? "Revisión en Bodega" : "Warehouse Check"}
              </span>
              <span className="text-2xl font-mono font-bold text-[#065F46] tabular-nums mt-1 block">
                {buyKpis.inWarehouseUnits}
              </span>
              <span className="text-[11px] text-[#64748B] mt-0.5 block">
                {isEs ? "Listos para verificar" : "Ready for check-in"}
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                {isEs ? "Destino: Stock CR" : "Destination: CR Stock"}
              </span>
              <span className="text-2xl font-mono font-bold text-[#0F172A] tabular-nums mt-1 block">
                {buyKpis.stockDestUnits}
              </span>
              <span className="text-[11px] text-[#64748B] mt-0.5 block">
                {isEs ? "Entran a Stock al completar" : "Auto-credit on Warehouse Check"}
              </span>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Search */}
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={buySearch}
                  onChange={(e) => setBuySearch(e.target.value)}
                  placeholder={
                    isEs
                      ? "Buscar por SKU, producto, marca, #orden o tracking..."
                      : "Search by SKU, product, brand, order # or tracking..."
                  }
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#C02030]"
                />
              </div>

              {/* Brand Filter */}
              <div className="md:col-span-4">
                <BackdoorSelect
                  value={buyBrandFilter}
                  onChange={setBuyBrandFilter}
                  options={buyBrandSelectOptions}
                  placeholder={isEs ? "Filtrar por marca..." : "Filter by brand..."}
                  size="sm"
                />
              </div>

              {/* Source Filter */}
              <div className="md:col-span-3 flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-1">
                {(
                  [
                    { id: "ALL", es: "Todos", en: "All" },
                    { id: "CUSTOMER_ORDER", es: "Pedidos", en: "Orders" },
                    { id: "STOCK_ORDER", es: "Stock CR", en: "CR Stock" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBuySourceFilter(opt.id)}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      buySourceFilter === opt.id
                        ? "bg-[#0F172A] text-white"
                        : "text-[#64748B] hover:text-[#0F172A]"
                    }`}
                  >
                    {isEs ? opt.es : opt.en}
                  </button>
                ))}
              </div>
            </div>

            {/* Stage Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setBuyStageFilter("ALL")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition cursor-pointer ${
                  buyStageFilter === "ALL"
                    ? "bg-[#0F172A] text-white border-[#0F172A]"
                    : "bg-[#F8FAFC] text-[#334155] border-[#E2E8F0] hover:bg-[#F1F5F9]"
                }`}
              >
                {isEs ? `Todos (${items.length})` : `All (${items.length})`}
              </button>
              {ACTIVE_PROCUREMENT_STAGE_IDS.map((stageId) => {
                const meta = getProcurementStageMeta(stageId);
                const count = items.filter((i) => i.status === stageId).length;
                return (
                  <button
                    key={stageId}
                    type="button"
                    onClick={() => setBuyStageFilter(stageId)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition flex items-center gap-1.5 cursor-pointer ${
                      buyStageFilter === stageId
                        ? "bg-[#C02030] text-white border-[#C02030]"
                        : "bg-white text-[#334155] border-[#E2E8F0] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <span>{isEs ? meta.shortEs : meta.shortEn}</span>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
                        buyStageFilter === stageId
                          ? "bg-white/20 text-white"
                          : "bg-[#F1F5F9] text-[#475569]"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Brand Blocks List */}
          {brandBlocks.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-10 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-[#059669] mx-auto" />
              <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">
                {isEs
                  ? "No hay productos pendientes con los filtros seleccionados"
                  : "No procurement items match the active filters"}
              </h3>
              <p className="text-xs text-[#64748B] max-w-md mx-auto">
                {isEs
                  ? 'Los pedidos de clientes en "Por Ordenar (*un)" aparecen aquí automáticamente por marca. También puedes agregar productos para inventario desde "Productos para Stock".'
                  : 'Customer orders in "Need to get Order (*un)" appear here automatically grouped by brand. You can also queue inventory items from "To Stock Products".'}
              </p>
              <button
                type="button"
                onClick={() => setActiveSection("to_stock")}
                className="zxz-btn-primary text-xs inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>{isEs ? "Ir a Productos para Stock" : "Go to To Stock Products"}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {brandBlocks.map((block) => {
                const stageMeta = getProcurementStageMeta(block.status);
                const nextStage = getNextProcurementStage(block.status, block.hasStockItems);
                const nextMeta = nextStage ? getProcurementStageMeta(nextStage) : null;
                const isBusy = busyBlockKey === block.blockKey;
                const checkedInBlockCount = block.items.filter(
                  (it) => selectedItemIds[it.id]
                ).length;

                const stageJumpOptions: BackdoorSelectOption[] = PROCUREMENT_STAGES.filter(
                  (s) => s.id !== "COMPLETED_TO_STOCK" || block.hasStockItems
                ).map((s) => ({
                  value: s.id,
                  label: isEs ? s.labelEs : s.labelEn,
                }));

                return (
                  <div
                    key={block.blockKey}
                    className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-2xs"
                  >
                    {/* Brand Block Header */}
                    <div className="px-4 sm:px-5 py-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-bold text-[#0F172A]">
                            {block.brandName}
                          </h3>
                          <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${stageMeta.badgeClass}`}
                          >
                            {isEs ? stageMeta.labelEs : stageMeta.labelEn}
                          </span>
                          {block.batchGroupId && (
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white border border-[#CBD5E1] text-[#475569]">
                              {isEs ? "Lote" : "Batch"} #{block.batchGroupId.slice(-5).toUpperCase()}
                            </span>
                          )}
                          {block.hasStockItems && (
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                              {isEs ? "Incluye Stock CR" : "Includes CR Stock"}
                            </span>
                          )}
                          {block.hasCustomerItems && (
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1]">
                              {block.linkedOrderNumbers.map((n) => `#${n}`).join(", ")}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 flex-wrap text-xs font-mono text-[#64748B] tabular-nums">
                          <span>
                            <strong className="text-[#0F172A]">{block.totalUnits}</strong>{" "}
                            {isEs ? "uds" : "units"} ({block.items.length}{" "}
                            {isEs ? "línea(s)" : "line(s)"})
                          </span>
                          <span>•</span>
                          <span>
                            {isEs ? "Costo (P+S):" : "Cost (P+S):"}{" "}
                            <strong className="text-[#0F172A]">
                              {formatUSD(block.totalCostUSD)}
                            </strong>{" "}
                            ({formatCRC(block.totalCostCRC)})
                          </span>
                          {block.orderedAt && (
                            <>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {new Date(block.orderedAt).toLocaleDateString(
                                  isEs ? "es-CR" : "en-US",
                                  { dateStyle: "medium" }
                                )}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Block Proof + State Controls */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                        {/* Upload Supplier Purchase Proof */}
                        <label className="zxz-btn-secondary text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5 text-[#0284C7]" />
                          )}
                          <span>
                            {isEs ? "Comprobante Proveedor" : "Supplier Proof"}
                          </span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            disabled={isBusy}
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (f) handleUploadBlockProof(block, f);
                            }}
                          />
                        </label>

                        {/* Jump to any state selector */}
                        <div className="w-full sm:w-48">
                          <BackdoorSelect
                            value={block.status}
                            disabled={isBusy}
                            onChange={(val) => {
                              if (val !== block.status) {
                                handleUpdateBlockStatus(block, val as ProcurementStatus);
                              }
                            }}
                            options={stageJumpOptions}
                            size="sm"
                          />
                        </div>

                        {/* Quick Advance Next State Primary CTA */}
                        {nextStage && nextMeta && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateBlockStatus(block, nextStage)}
                            className="zxz-btn-primary text-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ArrowRight className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {checkedInBlockCount > 0
                                ? isEs
                                  ? `Mover (${checkedInBlockCount}) → ${nextMeta.shortEs}`
                                  : `Move (${checkedInBlockCount}) → ${nextMeta.shortEn}`
                                : isEs
                                ? nextStage === "COMPLETED_TO_STOCK"
                                  ? "Ingresar a Stock CR"
                                  : `Avanzar → ${nextMeta.shortEs}`
                                : nextStage === "COMPLETED_TO_STOCK"
                                ? "Credit to CR Stock"
                                : `Advance → ${nextMeta.shortEn}`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Attached Supplier Proofs + Tracking Row */}
                    <div className="px-4 sm:px-5 py-2.5 bg-white border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                          {isEs ? "Comprobantes:" : "Proofs:"}
                        </span>
                        {block.purchaseProofUrls.length === 0 ? (
                          <span className="text-[11px] text-[#94A3B8] italic">
                            {isEs ? "Sin comprobante adjunto" : "No supplier proof yet"}
                          </span>
                        ) : (
                          block.purchaseProofUrls.map((url, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setProofPreviewUrl(url)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[11px] font-bold hover:bg-emerald-100 transition cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>
                                {isEs ? `Factura #${idx + 1}` : `Proof #${idx + 1}`}
                              </span>
                            </button>
                          ))
                        )}
                      </div>

                      {/* Quick Tracking Input */}
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={
                            trackingDraftByBlock[block.blockKey] !== undefined
                              ? trackingDraftByBlock[block.blockKey]
                              : block.trackingNumbers[0] || ""
                          }
                          onChange={(e) =>
                            setTrackingDraftByBlock((prev) => ({
                              ...prev,
                              [block.blockKey]: e.target.value,
                            }))
                          }
                          placeholder={
                            isEs ? "Tracking / Guía opcional..." : "Optional tracking #..."
                          }
                          className="h-8 px-2.5 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] text-[11px] font-mono text-[#0F172A] w-44 sm:w-52 focus:outline-none focus:bg-white focus:border-[#C02030]"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSaveBlockTracking(block)}
                          className="h-8 px-2.5 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] text-[11px] font-bold transition cursor-pointer"
                        >
                          {isEs ? "Guardar" : "Save"}
                        </button>
                      </div>
                    </div>

                    {/* Products Inside This Brand Block */}
                    <div className="divide-y divide-[#E2E8F0]">
                      {block.items.map((item) => {
                        const isChecked = Boolean(selectedItemIds[item.id]);
                        const isStockDest = item.sourceType === "STOCK_ORDER";
                        const itemTitle = isEs
                          ? item.productNameEs
                          : item.productNameEn || item.productNameEs;
                        const comboTitle = isEs
                          ? item.sourceComboTitleEs
                          : item.sourceComboTitleEn || item.sourceComboTitleEs;
                        const lineCostUSD =
                          (item.unitPPriceUSD + item.unitSPriceUSD) * item.quantity;
                        const lineCostCRC = item.unitCostCRC * item.quantity;

                        return (
                          <div
                            key={item.id}
                            className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                              isChecked ? "bg-[#EFF6FF]/50" : "hover:bg-[#F8FAFC]/70"
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              {/* Checkbox for partial brand batch splitting */}
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedItemIds((prev) => ({
                                    ...prev,
                                    [item.id]: !prev[item.id],
                                  }))
                                }
                                className={`mt-1 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition cursor-pointer ${
                                  isChecked
                                    ? "bg-[#C02030] border-[#C02030] text-white"
                                    : "bg-white border-[#CBD5E1] hover:border-[#0F172A]"
                                }`}
                                title={
                                  isEs
                                    ? "Seleccionar para mover en un lote separado"
                                    : "Select to move as a separate shipment batch"
                                }
                              >
                                {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </button>

                              {/* Product Thumbnail */}
                              <div className="w-12 h-12 rounded-xl bg-white border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0 relative">
                                <img
                                  src={item.productImageUrl || "/images/logo.png"}
                                  alt=""
                                  className="max-h-full max-w-full object-contain"
                                />
                                <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-[#0F172A] text-white font-mono text-[10px] font-bold leading-none">
                                  {item.quantity}×
                                </span>
                              </div>

                              {/* Product Info */}
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {/* Differentiation badge: Stock CR vs Customer Order */}
                                  {isStockDest ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#0284C7] text-white">
                                      <Box className="w-3 h-3" />
                                      <span>{isEs ? "PARA STOCK CR" : "FOR CR STOCK"}</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-[#0F172A] text-white">
                                      <span>#{item.orderNumber}</span>
                                      {item.customerName && (
                                        <span className="font-sans font-normal text-slate-300">
                                          · {item.customerName}
                                        </span>
                                      )}
                                    </span>
                                  )}

                                  {comboTitle && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]">
                                      <Layers className="w-3 h-3" />
                                      <span>
                                        Combo: {comboTitle} ({item.sourceComboQuantity}×)
                                      </span>
                                    </span>
                                  )}
                                </div>

                                <div className="text-xs sm:text-sm font-bold text-[#0F172A] break-words leading-snug">
                                  {itemTitle}
                                </div>

                                <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono text-[#64748B]">
                                  {item.productSku && (
                                    <span className="px-1.5 py-0.2 rounded bg-[#F1F5F9] text-[#334155] font-bold">
                                      SKU: {item.productSku}
                                    </span>
                                  )}
                                  {item.parametersSummary && (
                                    <span className="font-sans font-semibold text-[#1E40AF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.2 rounded">
                                      {item.parametersSummary}
                                    </span>
                                  )}
                                  <span className="tabular-nums">
                                    {isEs ? "Costo:" : "Cost:"}{" "}
                                    <strong className="text-[#0F172A]">
                                      {formatUSD(lineCostUSD)}
                                    </strong>{" "}
                                    ({formatCRC(lineCostCRC)})
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Supplier URL + Stock Item Actions */}
                            <div className="flex items-center gap-2 shrink-0 flex-wrap pl-8 sm:pl-0">
                              {item.supplierUrl ? (
                                <div className="inline-flex items-center rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
                                  <a
                                    href={item.supplierUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-[#F0F9FF] flex items-center gap-1.5 transition"
                                    title={item.supplierUrl}
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    <span>{isEs ? "Link Proveedor" : "Supplier URL"}</span>
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyUrl(item.supplierUrl!, item.id)}
                                    className="px-2 py-1.5 border-l border-[#E2E8F0] text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] transition cursor-pointer"
                                    title={isEs ? "Copiar enlace" : "Copy URL"}
                                  >
                                    {copiedUrlId === item.id ? (
                                      <Check className="w-3.5 h-3.5 text-[#059669]" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[11px] text-[#94A3B8] italic px-2">
                                  {isEs ? "Sin URL proveedor" : "No supplier URL"}
                                </span>
                              )}

                              {isStockDest && !item.stockCredited && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmItem(item)}
                                  className="p-2 rounded-xl border border-[#E2E8F0] bg-white text-[#94A3B8] hover:text-[#991B1B] hover:bg-[#FEF2F2] transition cursor-pointer"
                                  title={isEs ? "Eliminar de lista de compra" : "Remove from queue"}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          SECTION 2: TO STOCK PRODUCTS (COST-PRICE P+S CATALOG & BULK CART)
          ===================================================================== */}
      {activeSection === "to_stock" && (
        <div className="space-y-4">
          {/* Running Cost Cart Summary Bar */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
            <div className="space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#0284C7] block">
                {isEs
                  ? "MODO COSTO PARA INVENTARIO (SOLO P_PRICE + S_PRICE)"
                  : "INVENTORY COST MODE (P_PRICE + S_PRICE ONLY)"}
              </span>
              <p className="text-xs text-[#334155]">
                {isEs
                  ? "Agrega productos o combos al carrito de stock. Los combos se dividirán automáticamente por pieza/marca al comprar y volverán a armarse como combo en Stock CR."
                  : "Add products or combos to your stock cart. Combos split automatically by component/brand for ordering and reassemble back into combos in CR Stock."}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0 flex-wrap">
              <div className="px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-right">
                <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                  {isEs ? "Costo Carrito (P+S)" : "Cart Cost (P+S)"}
                </span>
                <span className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                  {formatUSD(cartSummary.totalCostUSD)}{" "}
                  <span className="text-xs font-normal text-[#64748B]">
                    ({formatCRC(cartSummary.totalCostCRC)})
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsCartDrawerOpen(true)}
                className="zxz-btn-primary text-xs flex items-center gap-2"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>
                  {isEs
                    ? `Ver Carrito por Marca (${cartSummary.brandBlocks.length})`
                    : `View Cart by Brand (${cartSummary.brandBlocks.length})`}
                </span>
              </button>
            </div>
          </div>

          {/* Search & Filter Controls */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 relative">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder={
                  isEs
                    ? "Buscar producto o combo por nombre, SKU o marca..."
                    : "Search product or combo by name, SKU, or brand..."
                }
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#C02030]"
              />
            </div>

            <div className="md:col-span-3">
              <BackdoorSelect
                value={stockVehicleBrandFilter}
                onChange={setStockVehicleBrandFilter}
                options={stockVehicleBrandOptions}
                placeholder={isEs ? "Marca de Vehículo..." : "Vehicle Brand..."}
                size="sm"
              />
            </div>

            <div className="md:col-span-3">
              <BackdoorSelect
                value={stockBrandFilter}
                onChange={setStockBrandFilter}
                options={stockBrandOptions}
                size="sm"
              />
            </div>

            <div className="md:col-span-2 flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-1">
              {(
                [
                  { id: "ALL", es: "Todos", en: "All" },
                  { id: "PRODUCT", es: "Productos", en: "Products" },
                  { id: "COMBO", es: "Combos", en: "Combos" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStockTypeFilter(opt.id)}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    stockTypeFilter === opt.id
                      ? "bg-[#0F172A] text-white"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  {isEs ? opt.es : opt.en}
                </button>
              ))}
            </div>
          </div>

          {/* Combos Grid (when visible) */}
          {filteredStockCombos.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569] flex items-center gap-2 px-1">
                <Layers className="w-4 h-4 text-[#C02030]" />
                <span>
                  {isEs
                    ? `Combos (${filteredStockCombos.length}) — Se dividen por pieza para comprar`
                    : `Combos (${filteredStockCombos.length}) — Split by component for ordering`}
                </span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {filteredStockCombos.map((combo) => {
                  const comboVariantsInCart = getCartEntriesForItem("COMBO", combo.id);
                  const qtyInCart = getCartQty("COMBO", combo.id);
                  const hasParams = getSelectableParamsForCombo(combo).length > 0;
                  return (
                    <div
                      key={combo.id}
                      className={`bg-white rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                        qtyInCart > 0
                          ? "border-[#0F172A] ring-2 ring-[#0F172A]/10 shadow-xs"
                          : "border-[#E2E8F0] hover:border-[#CBD5E1]"
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start gap-3">
                          <div className="w-14 h-14 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0">
                            <img
                              src={combo.imageUrl || "/images/logo.png"}
                              alt=""
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#0F172A] text-white">
                                COMBO
                              </span>
                              <span className="text-[10px] font-mono text-[#64748B]">
                                {combo.components.length}{" "}
                                {isEs ? "piezas" : "parts"}
                              </span>
                              {hasParams && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF]">
                                  <Sliders className="w-2.5 h-2.5" />
                                  <span>{isEs ? "Parámetros" : "Options"}</span>
                                </span>
                              )}
                              {combo.localStockQuantity > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]">
                                  Stock CR: {combo.localStockQuantity}
                                </span>
                              )}
                            </div>
                            <h4 className="text-xs sm:text-sm font-bold text-[#0F172A] leading-snug break-words">
                              {isEs ? combo.titleEs : combo.titleEn}
                            </h4>
                            <span className="text-[10px] font-mono text-[#64748B] block">
                              SKU: {combo.sku}
                            </span>
                          </div>
                        </div>

                        {/* Cost Breakdown (P_price + S_price ONLY) */}
                        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                              {isEs ? "Costo Combo (P+S)" : "Combo Cost (P+S)"}
                            </span>
                            <span className="text-[10px] font-mono text-[#64748B] tabular-nums">
                              P: {formatUSD(combo.costPPriceUSD)} + S:{" "}
                              {formatUSD(combo.costSPriceUSD)}
                            </span>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <span className="text-sm font-bold text-[#0F172A] block">
                              {formatUSD(combo.costTotalUSD)}
                            </span>
                            <span className="text-[11px] text-[#475569]">
                              {formatCRC(combo.costTotalCRC)}
                            </span>
                          </div>
                        </div>

                        {/* Active Parameter Variants in Cart for this Combo */}
                        {hasParams && comboVariantsInCart.length > 0 && (
                          <div className="space-y-1.5">
                            {comboVariantsInCart.map((vEntry) => (
                              <div
                                key={vEntry.key}
                                className="px-2.5 py-1.5 rounded-xl bg-[#EFF6FF]/60 border border-[#BFDBFE] flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="font-semibold text-[#1E40AF] break-words min-w-0 flex-1">
                                  {vEntry.parametersSummary || (isEs ? "Estándar" : "Standard")}
                                </span>
                                <div className="inline-flex items-center bg-white border border-[#CBD5E1] rounded-lg overflow-hidden shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setCartQtyByKey(vEntry.key, vEntry.quantity - 1)}
                                    className="w-6 h-6 flex items-center justify-center text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="px-2 font-mono text-[11px] font-bold text-[#0F172A] tabular-nums">
                                    {vEntry.quantity}×
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setCartQtyByKey(vEntry.key, vEntry.quantity + 1)}
                                    className="w-6 h-6 flex items-center justify-center text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Quantity Stepper / Add Button */}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[10px] text-[#64748B] truncate">
                          {combo.brands.join(", ") || "ZxZ Mods"}
                        </span>

                        {hasParams ? (
                          <button
                            type="button"
                            disabled={combo.components.length === 0}
                            onClick={() => handleOpenParamModalForCombo(combo)}
                            className="zxz-btn-primary text-xs px-3 py-1.5 flex items-center gap-1 disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {comboVariantsInCart.length > 0
                                ? isEs
                                  ? "Otra Variante"
                                  : "Add Variant"
                                : isEs
                                ? "Elegir Parámetros"
                                : "Select Options"}
                            </span>
                          </button>
                        ) : qtyInCart === 0 ? (
                          <button
                            type="button"
                            disabled={combo.components.length === 0}
                            onClick={() => setCartQty("COMBO", combo.id, 1)}
                            className="zxz-btn-primary text-xs px-3 py-1.5 flex items-center gap-1 disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{isEs ? "Agregar Combo" : "Add Combo"}</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center bg-[#F8FAFC] border border-[#0F172A] rounded-xl overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setCartQty("COMBO", combo.id, qtyInCart - 1)}
                              className="w-9 h-9 flex items-center justify-center text-[#0F172A] hover:bg-[#E2E8F0] cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              value={qtyInCart}
                              onChange={(e) =>
                                setCartQty(
                                  "COMBO",
                                  combo.id,
                                  parseInt(e.target.value, 10) || 0
                                )
                              }
                              className="w-11 h-9 text-center font-mono text-xs font-bold text-[#0F172A] bg-white border-x border-[#E2E8F0] focus:outline-none tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => setCartQty("COMBO", combo.id, qtyInCart + 1)}
                              className="w-9 h-9 flex items-center justify-center text-[#0F172A] hover:bg-[#E2E8F0] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Products Grid (P_price + S_price ONLY) */}
          {filteredStockProducts.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569] flex items-center gap-2 px-1">
                <Package className="w-4 h-4 text-[#0284C7]" />
                <span>
                  {isEs
                    ? `Productos a Precio Costo (${filteredStockProducts.length})`
                    : `Cost-Price Products (${filteredStockProducts.length})`}
                </span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {filteredStockProducts.slice(0, 120).map((prod) => {
                  const prodVariantsInCart = getCartEntriesForItem("PRODUCT", prod.id);
                  const qtyInCart = getCartQty("PRODUCT", prod.id);
                  const hasParams = getSelectableParamsForProduct(prod).length > 0;
                  return (
                    <div
                      key={prod.id}
                      className={`bg-white rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                        qtyInCart > 0
                          ? "border-[#0F172A] ring-2 ring-[#0F172A]/10 shadow-xs"
                          : "border-[#E2E8F0] hover:border-[#CBD5E1]"
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start gap-3">
                          <div className="w-14 h-14 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0">
                            <img
                              src={prod.imageUrl || "/images/logo.png"}
                              alt=""
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0]">
                                {prod.brandName}
                              </span>
                              {hasParams && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF]">
                                  <Sliders className="w-2.5 h-2.5" />
                                  <span>{isEs ? "Parámetros" : "Options"}</span>
                                </span>
                              )}
                              {prod.localStockQuantity > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]">
                                  Stock CR: {prod.localStockQuantity}
                                </span>
                              )}
                            </div>
                            <h4 className="text-xs sm:text-sm font-bold text-[#0F172A] leading-snug break-words">
                              {isEs ? prod.nameEs : prod.nameEn}
                            </h4>
                            <span className="text-[10px] font-mono text-[#64748B] block">
                              SKU: {prod.sku}
                            </span>
                          </div>
                        </div>

                        {/* Cost Breakdown (P_price + S_price ONLY) */}
                        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                              {isEs ? "Costo (P + S)" : "Cost (P + S)"}
                            </span>
                            <span className="text-[10px] font-mono text-[#64748B] tabular-nums">
                              P: {formatUSD(prod.costPPriceUSD)} + S:{" "}
                              {formatUSD(prod.costSPriceUSD)}
                            </span>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <span className="text-sm font-bold text-[#0F172A] block">
                              {formatUSD(prod.costTotalUSD)}
                            </span>
                            <span className="text-[11px] text-[#475569]">
                              {formatCRC(prod.costTotalCRC)}
                            </span>
                          </div>
                        </div>

                        {/* Active Parameter Variants in Cart for this Product (supports multiple variants!) */}
                        {hasParams && prodVariantsInCart.length > 0 && (
                          <div className="space-y-1.5">
                            {prodVariantsInCart.map((vEntry) => (
                              <div
                                key={vEntry.key}
                                className="px-2.5 py-1.5 rounded-xl bg-[#EFF6FF]/60 border border-[#BFDBFE] flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="font-semibold text-[#1E40AF] break-words min-w-0 flex-1">
                                  {vEntry.parametersSummary || (isEs ? "Estándar" : "Standard")}
                                </span>
                                <div className="inline-flex items-center bg-white border border-[#CBD5E1] rounded-lg overflow-hidden shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setCartQtyByKey(vEntry.key, vEntry.quantity - 1)}
                                    className="w-6 h-6 flex items-center justify-center text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="px-2 font-mono text-[11px] font-bold text-[#0F172A] tabular-nums">
                                    {vEntry.quantity}×
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setCartQtyByKey(vEntry.key, vEntry.quantity + 1)}
                                    className="w-6 h-6 flex items-center justify-center text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        {prod.supplierUrl ? (
                          <a
                            href={prod.supplierUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-[#0284C7] hover:underline flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{isEs ? "Proveedor" : "Supplier"}</span>
                          </a>
                        ) : (
                          <span className="text-[10px] text-[#94A3B8]">—</span>
                        )}

                        {hasParams ? (
                          <button
                            type="button"
                            onClick={() => handleOpenParamModalForProduct(prod)}
                            className={`text-xs px-3 py-1.5 flex items-center gap-1 ${
                              prodVariantsInCart.length > 0
                                ? "zxz-btn-primary"
                                : "zxz-btn-secondary hover:border-[#0F172A]"
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {prodVariantsInCart.length > 0
                                ? isEs
                                  ? "Otra Variante"
                                  : "Add Variant"
                                : isEs
                                ? "Elegir Parámetros"
                                : "Select Options"}
                            </span>
                          </button>
                        ) : qtyInCart === 0 ? (
                          <button
                            type="button"
                            onClick={() => setCartQty("PRODUCT", prod.id, 1)}
                            className="zxz-btn-secondary text-xs px-3 py-1.5 flex items-center gap-1 hover:border-[#0F172A]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{isEs ? "Agregar" : "Add"}</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center bg-[#F8FAFC] border border-[#0F172A] rounded-xl overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setCartQty("PRODUCT", prod.id, qtyInCart - 1)}
                              className="w-9 h-9 flex items-center justify-center text-[#0F172A] hover:bg-[#E2E8F0] cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              value={qtyInCart}
                              onChange={(e) =>
                                setCartQty(
                                  "PRODUCT",
                                  prod.id,
                                  parseInt(e.target.value, 10) || 0
                                )
                              }
                              className="w-11 h-9 text-center font-mono text-xs font-bold text-[#0F172A] bg-white border-x border-[#E2E8F0] focus:outline-none tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => setCartQty("PRODUCT", prod.id, qtyInCart + 1)}
                              className="w-9 h-9 flex items-center justify-center text-[#0F172A] hover:bg-[#E2E8F0] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TO STOCK PRODUCTS CART DRAWER (GROUPED INTO BRAND BLOCKS FOR BULK ORDERING)
          ===================================================================== */}
      <BackdoorDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        side="right"
        widthClass="w-full max-w-xl"
        eyebrow={isEs ? "CARRITO DE COSTO · P_PRICE + S_PRICE" : "COST CART · P_PRICE + S_PRICE"}
        title={
          isEs
            ? `Carrito para Stock (${cartSummary.totalExpandedUnits} uds)`
            : `To Stock Cart (${cartSummary.totalExpandedUnits} units)`
        }
        subtitle={
          isEs
            ? "Agrupado automáticamente por marca para ordenar en volumen (combos divididos por pieza)."
            : "Automatically grouped into brand blocks for bulk purchasing (combos split into components)."
        }
        footer={
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#475569]">
                {isEs ? "Costo Total Estimado (P+S):" : "Estimated Total Cost (P+S):"}
              </span>
              <div className="text-right font-mono tabular-nums">
                <span className="text-base font-bold text-[#0F172A] block">
                  {formatUSD(cartSummary.totalCostUSD)}
                </span>
                <span className="text-[11px] text-[#64748B]">
                  {formatCRC(cartSummary.totalCostCRC)}
                </span>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2">
              {stockCart.length > 0 && (
                <button
                  type="button"
                  disabled={submittingCart}
                  onClick={() => setStockCart([])}
                  className="zxz-btn-secondary w-full sm:w-auto text-xs"
                >
                  {isEs ? "Vaciar" : "Clear"}
                </button>
              )}
              <button
                type="button"
                disabled={submittingCart || stockCart.length === 0}
                onClick={handleSubmitStockCartToBuy}
                className="zxz-btn-primary w-full flex-1 text-xs flex items-center justify-center gap-2"
              >
                {submittingCart ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowRight className="w-4 h-4" />
                )}
                <span>
                  {isEs
                    ? "Enviar a Comprar Productos (Destino Stock CR)"
                    : "Send to Buy Products (CR Stock Destination)"}
                </span>
              </button>
            </div>
          </div>
        }
      >
        <div className="p-5 space-y-4">
          {cartSummary.brandBlocks.length === 0 ? (
            <div className="py-12 text-center space-y-2 border border-dashed border-[#CBD5E1] rounded-2xl bg-[#F8FAFC]">
              <ShoppingCart className="w-8 h-8 text-[#94A3B8] mx-auto" />
              <p className="text-xs font-semibold text-[#475569]">
                {isEs
                  ? "Tu carrito de stock está vacío."
                  : "Your To Stock cart is empty."}
              </p>
              <p className="text-[11px] text-[#64748B]">
                {isEs
                  ? 'Agrega productos o combos desde la pestaña "Productos para Stock".'
                  : 'Add products or combos from the "To Stock Products" tab.'}
              </p>
            </div>
          ) : (
            cartSummary.brandBlocks.map((grp) => (
              <div
                key={grp.brandName}
                className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tag className="w-3.5 h-3.5 text-[#C02030] shrink-0" />
                    <span className="text-xs font-bold text-[#0F172A] truncate">
                      {grp.brandName}
                    </span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white border border-[#CBD5E1] text-[#334155]">
                      {grp.totalUnits} {isEs ? "uds" : "units"}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#0F172A] tabular-nums shrink-0">
                    {formatUSD(grp.subtotalUSD)}
                  </span>
                </div>

                <div className="divide-y divide-[#E2E8F0]">
                  {grp.lines.map((line) => (
                    <div
                      key={line.rowKey}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-[#0F172A] text-white font-mono text-[10px] font-bold">
                            {line.quantity}×
                          </span>
                          <span className="font-semibold text-[#0F172A] break-words">
                            {isEs ? line.nameEs : line.nameEn}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap mt-0.5 text-[10px] font-mono text-[#64748B]">
                          <span>SKU: {line.sku}</span>
                          {line.parametersSummary && (
                            <span className="font-sans font-semibold text-[#1E40AF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.2 rounded">
                              {line.parametersSummary}
                            </span>
                          )}
                          {line.fromComboTitle && (
                            <span className="font-sans font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] px-1.5 py-0.2 rounded">
                              Combo: {line.fromComboTitle} ({line.fromComboQty}×)
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                          {formatUSD(line.unitCostUSD * line.quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setStockCart((prev) =>
                              prev.filter((e) => e.key !== line.cartKey)
                            )
                          }
                          className="p-1 rounded-lg text-[#94A3B8] hover:text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                          title={isEs ? "Quitar del carrito" : "Remove from cart"}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </BackdoorDrawer>

      {/* Two-Step Parameter -> Quantity Modal for To Stock Products */}
      <ToStockParameterModal
        item={pendingParamModal?.item || null}
        parameters={pendingParamModal?.parameters || []}
        onClose={() => setPendingParamModal(null)}
        onConfirm={handleConfirmParameterizedStockItem}
      />

      {/* Proof Lightbox Preview */}
      {proofPreviewUrl && (
        <div
          onClick={() => setProofPreviewUrl(null)}
          className="fixed inset-0 z-[120] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-[#E2E8F0] max-w-2xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
              <span className="text-xs font-bold text-[#0F172A]">
                {isEs ? "Comprobante de Compra a Proveedor" : "Supplier Purchase Proof"}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={proofPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#0284C7] hover:underline flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isEs ? "Abrir original" : "Open original"}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setProofPreviewUrl(null)}
                  className="p-1 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-[#F8FAFC] max-h-[75vh] overflow-auto flex items-center justify-center">
              {proofPreviewUrl.toLowerCase().endsWith(".pdf") ? (
                <a
                  href={proofPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="zxz-btn-primary text-xs flex items-center gap-2"
                >
                  <FileText className="w-4 h-4" />
                  <span>{isEs ? "Ver PDF en Nueva Pestaña" : "View PDF in New Tab"}</span>
                </a>
              ) : (
                <img
                  src={proofPreviewUrl}
                  alt="Supplier proof"
                  className="max-h-[68vh] w-auto object-contain rounded-xl"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Stock Order Queue Item Confirm Dialog */}
      <BackdoorConfirmDialog
        isOpen={Boolean(deleteConfirmItem)}
        onClose={() => setDeleteConfirmItem(null)}
        onConfirm={handleDeleteStockOrderItem}
        variant="danger"
        title={
          isEs
            ? "Eliminar de la Lista de Compra para Stock"
            : "Remove from Stock Ordering Queue"
        }
        description={
          deleteConfirmItem?.comboGroupId
            ? isEs
              ? `Esta pieza pertenece al combo "${deleteConfirmItem.sourceComboTitleEs}". Al eliminarla se retirarán todas las piezas de este lote de combo de la lista de compra.`
              : `This component belongs to combo "${deleteConfirmItem.sourceComboTitleEn}". Removing it will remove all components of this combo batch from the buy queue.`
            : isEs
            ? `¿Eliminar "${deleteConfirmItem?.productNameEs}" (${deleteConfirmItem?.quantity}×) de la lista de compra para stock?`
            : `Remove "${deleteConfirmItem?.productNameEn}" (${deleteConfirmItem?.quantity}×) from the stock ordering queue?`
        }
        confirmLabel={isEs ? "Eliminar" : "Remove"}
        cancelLabel={isEs ? "Cancelar" : "Cancel"}
      />
    </div>
  );
}
