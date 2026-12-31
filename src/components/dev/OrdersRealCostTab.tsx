"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Package,
  Truck,
  ShieldCheck,
  Search,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Scale,
  Receipt,
  ChevronRight,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { getLocalizedItemName } from "@/lib/itemLocalization";
import {
  MetalicKpiCard,
  BackdoorDrawer,
  BackdoorSelect,
  BackdoorConfirmDialog,
} from "./BackdoorDesignPrimitives";
import {
  VertixLineChart,
  MetalicSemiDonutGauge,
  VertixHatchedProgressBar,
  type LineChartDatum,
} from "./BackdoorAnimatedPrimitives";

interface RealCostEntry {
  id: string;
  orderId: string;
  orderNumber: string;
  entryType: "PRODUCT_COST" | "SHIPPING_COST";
  itemKey: string | null;
  itemTitle: string | null;
  itemSku: string | null;
  quantityCovered: number;
  currency: "USD" | "CRC";
  exchangeRateUsed: number;
  amountOriginal: number;
  amountCRC: number;
  amountUSD: number;
  weightLb: number | null;
  ratePerLbUSD: number | null;
  includesTax: boolean;
  taxInFavorCRC: number;
  netCostExclTaxCRC: number;
  supplierName: string | null;
  invoiceOrTrackingRef: string | null;
  sourceAccountId?: string | null;
  notes: string | null;
  paidAt: string;
  registeredBy: string;
}

interface RealCostOrderItem {
  itemKey: string;
  id: string | null;
  sku: string;
  title: string;
  nameEs?: string;
  nameEn?: string;
  brand: string | null;
  imageUrl: string;
  quantity: number;
  parametersSummary: string | null;
  projectedProductCostCRC: number;
  projectedProductCostUSD: number;
  projectedShippingCostCRC: number;
  projectedShippingCostUSD: number;
  projectedWeightLb: number;
  realProductCostCRC: number;
  realProductCostUSD: number;
  realShippingCostCRC: number;
  realShippingTaxInFavorCRC: number;
  entriesCount: number;
}

interface RealCostOrderRecord {
  id: string;
  orderNumber: string;
  status: string;
  customerName: string;
  customerEmail: string | null;
  totalSaleCRC: number;
  createdAt: string;
  paymentDate: string;
  itemsCount: number;
  items: RealCostOrderItem[];
  projectedProductCostCRC: number;
  projectedProductCostUSD: number;
  projectedShippingCostCRC: number;
  projectedShippingCostUSD: number;
  projectedWeightLb: number;
  realProductCostCRC: number;
  realProductCostUSD: number;
  realShippingCostCRC: number;
  realShippingCostUSD: number;
  realShippingNetCRC: number;
  shippingTaxInFavorCRC: number;
  productTaxInFavorCRC: number;
  realWeightLb: number;
  hasLegacyCustomCost: boolean;
  costStatus: "UNREGISTERED" | "PARTIAL" | "COMPLETE";
  entries: RealCostEntry[];
}

interface RealCostPayload {
  success: boolean;
  exchangeRate: number;
  shippingRatePerLbUSD: number;
  shippingRatePerCuFtUSD: number;
  stats: {
    totalOrdersCount: number;
    ordersCompleteCount: number;
    ordersPartialCount: number;
    ordersPendingCount: number;
    totalRealProductCostCRC: number;
    totalProjectedProductCostCRC: number;
    totalRealShippingCostCRC: number;
    totalProjectedShippingCostCRC: number;
    totalShippingTaxInFavorCRC: number;
    totalProductTaxInFavorCRC: number;
    totalTaxInFavorCRC: number;
    totalShippingNetExclTaxCRC: number;
    totalWeightLb: number;
    avgCostPerLbUSD: number;
  };
  monthlyStats: Array<{
    monthKey: string;
    realProductCostCRC: number;
    realShippingCostCRC: number;
    shippingTaxInFavorCRC: number;
    weightLb: number;
    entriesCount: number;
  }>;
  orders: RealCostOrderRecord[];
}

function OrdersRealCostSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="zxz-skeleton h-6 w-56" />
          <div className="zxz-skeleton h-4 w-80 max-w-full" />
        </div>
        <div className="zxz-skeleton h-10 w-36" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="zxz-card p-5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="zxz-skeleton w-9 h-9 rounded-xl" />
              <div className="space-y-2 flex-1">
                <div className="zxz-skeleton h-3.5 w-28" />
                <div className="zxz-skeleton h-6 w-36" />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 zxz-card p-5 space-y-4">
          <div className="zxz-skeleton h-5 w-48" />
          <div className="zxz-skeleton h-52 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-4 zxz-card p-5 space-y-4">
          <div className="zxz-skeleton h-5 w-40" />
          <div className="zxz-skeleton h-52 w-full rounded-xl" />
        </div>
      </div>

      <div className="zxz-card p-5 space-y-3">
        <div className="zxz-skeleton h-10 w-full rounded-xl" />
        {[0, 1, 2, 3, 4].map((r) => (
          <div key={r} className="zxz-skeleton h-14 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

interface OrdersRealCostTabProps {
  currency: "CRC" | "USD";
  onDataMutated?: () => void;
}

const SHORT_MONTHS_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const SHORT_MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function OrdersRealCostTab({
  currency,
  onDataMutated,
}: OrdersRealCostTabProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [payload, setPayload] = useState<RealCostPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [includeQuotations, setIncludeQuotations] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Active Order Drawer
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<"PRODUCT_COST" | "SHIPPING_COST">("PRODUCT_COST");

  // Entry Form State (Create or Edit)
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [selectedItemKey, setSelectedItemKey] = useState<string>("__ORDER_GENERAL__");
  const [entryCurrency, setEntryCurrency] = useState<"USD" | "CRC">("USD");
  const [amountInput, setAmountInput] = useState<string>("");
  const [weightLbInput, setWeightLbInput] = useState<string>("");
  const [ratePerLbInput, setRatePerLbInput] = useState<string>("4.5");
  const [includesTaxInput, setIncludesTaxInput] = useState<boolean>(true);
  const [useCustomTax, setUseCustomTax] = useState<boolean>(false);
  const [customTaxCRCInput, setCustomTaxCRCInput] = useState<string>("");
  const [paidAtInput, setPaidAtInput] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [paidDateRate, setPaidDateRate] = useState<{
    sellRate: number;
    date: string;
    loading: boolean;
  } | null>(null);
  const [supplierInput, setSupplierInput] = useState<string>("");
  const [referenceInput, setReferenceInput] = useState<string>("");
  const [sourceAccountInput, setSourceAccountInput] = useState<string>("");
  const [notesInput, setNotesInput] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<RealCostEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetch(
          `/api/sys/orders-real-cost?includeQuotations=${includeQuotations}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (res.ok && json.success) {
          setPayload(json);
          setRatePerLbInput(String(json.shippingRatePerLbUSD ?? 4.5));
        }
      } catch (err) {
        console.error("Failed to fetch orders real cost:", err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [includeQuotations]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const rate = payload?.exchangeRate || 455.21;
  const effectiveFormRate = paidDateRate?.sellRate || rate;
  const isUSD = currency === "USD";
  const prefix = isUSD ? "$" : "₡";
  const decimals = isUSD ? 2 : 0;

  // Dollar Price Retention: load historical BCCR dollar price whenever selected payment date changes
  useEffect(() => {
    if (!selectedOrderId || !paidAtInput || !/^\d{4}-\d{2}-\d{2}$/.test(paidAtInput)) {
      return;
    }
    let cancelled = false;
    setPaidDateRate((prev) => ({
      sellRate: prev?.sellRate || rate,
      date: paidAtInput,
      loading: true,
    }));
    fetch(`/api/exchange-rate?date=${encodeURIComponent(paidAtInput)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const val = Number(json?.sellRate || json?.data?.rate);
        if (Number.isFinite(val) && val > 300) {
          setPaidDateRate({ sellRate: val, date: json?.date || paidAtInput, loading: false });
        } else {
          setPaidDateRate({ sellRate: rate, date: paidAtInput, loading: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPaidDateRate({ sellRate: rate, date: paidAtInput, loading: false });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedOrderId, paidAtInput, rate]);

  const toDisplayVal = useCallback(
    (crc: number) => {
      if (!isUSD) return Math.round(crc);
      return Number((crc / rate).toFixed(2));
    },
    [isUSD, rate]
  );

  const fmtMoney = useCallback(
    (crc: number) => {
      const val = toDisplayVal(crc);
      return `${prefix}${val.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}`;
    },
    [toDisplayVal, prefix, decimals]
  );

  const selectedOrder = useMemo(
    () => payload?.orders.find((o) => o.id === selectedOrderId) || null,
    [payload, selectedOrderId]
  );

  const resetEntryForm = useCallback(
    (mode: "PRODUCT_COST" | "SHIPPING_COST", order?: RealCostOrderRecord | null) => {
      setEditingEntryId(null);
      setFormError(null);
      setEntryCurrency("USD");
      setAmountInput("");
      setWeightLbInput("");
      setRatePerLbInput(String(payload?.shippingRatePerLbUSD ?? 4.5));
      setIncludesTaxInput(mode === "SHIPPING_COST");
      setUseCustomTax(false);
      setCustomTaxCRCInput("");
      setPaidAtInput(new Date().toISOString().slice(0, 10));
      setSupplierInput("");
      setReferenceInput("");
      setSourceAccountInput("");
      setNotesInput("");
      if (mode === "PRODUCT_COST" && order && order.items.length > 0) {
        setSelectedItemKey(order.items[0].itemKey);
      } else {
        setSelectedItemKey("__ORDER_GENERAL__");
      }
    },
    [payload?.shippingRatePerLbUSD]
  );

  const handleOpenOrderDrawer = (
    order: RealCostOrderRecord,
    initialTab: "PRODUCT_COST" | "SHIPPING_COST" = "PRODUCT_COST"
  ) => {
    setSelectedOrderId(order.id);
    setDrawerTab(initialTab);
    setFormSuccess(null);
    resetEntryForm(initialTab, order);
  };

  const handlePrefillRemainingItem = (item: RealCostOrderItem) => {
    setDrawerTab("PRODUCT_COST");
    setEditingEntryId(null);
    setSelectedItemKey(item.itemKey);
    setEntryCurrency("USD");
    const remUsd = Math.max(0, Number((item.projectedProductCostUSD - item.realProductCostUSD).toFixed(2)));
    setAmountInput(remUsd > 0 ? String(remUsd) : String(item.projectedProductCostUSD));
    setSupplierInput(item.brand || "");
    setIncludesTaxInput(false);
    setUseCustomTax(false);
    setFormError(null);
  };

  const handleStartEditEntry = (entry: RealCostEntry) => {
    setDrawerTab(entry.entryType);
    setEditingEntryId(entry.id);
    setSelectedItemKey(entry.itemKey || "__ORDER_GENERAL__");
    setEntryCurrency(entry.currency);
    setAmountInput(String(entry.amountOriginal));
    setWeightLbInput(entry.weightLb ? String(entry.weightLb) : "");
    setRatePerLbInput(
      String(entry.ratePerLbUSD ?? payload?.shippingRatePerLbUSD ?? 4.5)
    );
    setIncludesTaxInput(entry.includesTax);

    const autoRevTax = Math.round((entry.amountCRC - entry.amountCRC / 1.13) * 100) / 100;
    const hasCustom =
      entry.includesTax && Math.abs(entry.taxInFavorCRC - autoRevTax) > 2;
    setUseCustomTax(hasCustom);
    setCustomTaxCRCInput(hasCustom ? String(Math.round(entry.taxInFavorCRC)) : "");
    setPaidAtInput(entry.paidAt.slice(0, 10));
    setSupplierInput(entry.supplierName || "");
    setReferenceInput(entry.invoiceOrTrackingRef || "");
    setSourceAccountInput(entry.sourceAccountId || "");
    setNotesInput(entry.notes || "");
    setFormError(null);
    setFormSuccess(null);
  };

  // Auto-calculate shipping amount when weightLb or ratePerLb changes (unless user typed custom amount)
  const handleWeightChange = (nextWeight: string) => {
    setWeightLbInput(nextWeight);
    const w = parseFloat(nextWeight);
    const r = parseFloat(ratePerLbInput) || (payload?.shippingRatePerLbUSD ?? 4.5);
    if (Number.isFinite(w) && w > 0 && Number.isFinite(r) && r > 0) {
      const usd = w * r;
      if (entryCurrency === "USD") {
        setAmountInput(usd.toFixed(2));
      } else {
        setAmountInput(String(Math.round(usd * effectiveFormRate)));
      }
    }
  };

  // Live preview of CRC, Net Cost, and 13% Tax in Favor for current form values (using payment date's retained rate)
  const liveCalc = useMemo(() => {
    const raw = parseFloat(amountInput) || 0;
    const grossCRC = entryCurrency === "CRC" ? raw : raw * effectiveFormRate;
    const grossUSD = entryCurrency === "USD" ? raw : raw / effectiveFormRate;
    let taxCRC = 0;
    if (useCustomTax && customTaxCRCInput.trim() !== "") {
      taxCRC = Math.min(grossCRC, Math.max(0, parseFloat(customTaxCRCInput) || 0));
    } else if (includesTaxInput && grossCRC > 0) {
      taxCRC = grossCRC - grossCRC / 1.13;
    }
    const netCRC = Math.max(0, grossCRC - taxCRC);
    return {
      grossCRC: Math.round(grossCRC),
      grossUSD: Number(grossUSD.toFixed(2)),
      taxCRC: Math.round(taxCRC),
      netCRC: Math.round(netCRC),
    };
  }, [amountInput, entryCurrency, effectiveFormRate, includesTaxInput, useCustomTax, customTaxCRCInput]);

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;

    const numAmt = parseFloat(amountInput);
    const numWeight = parseFloat(weightLbInput);
    if ((!Number.isFinite(numAmt) || numAmt <= 0) && !(drawerTab === "SHIPPING_COST" && numWeight > 0)) {
      setFormError(
        isEs
          ? "Ingresa un monto válido (o peso en libras mayor a 0)."
          : "Enter a valid amount (or weight in lbs greater than 0)."
      );
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setFormSuccess(null);

    const matchedItem =
      selectedItemKey !== "__ORDER_GENERAL__"
        ? selectedOrder.items.find((i) => i.itemKey === selectedItemKey) || null
        : null;

    const bodyPayload: Record<string, any> = {
      orderId: selectedOrder.id,
      entryType: drawerTab,
      itemKey: matchedItem ? matchedItem.itemKey : null,
      itemTitle: matchedItem ? getLocalizedItemName(matchedItem, lang) : null,
      itemSku: matchedItem ? matchedItem.sku : null,
      quantityCovered: matchedItem ? matchedItem.quantity : 1,
      currency: entryCurrency,
      amountOriginal: Number.isFinite(numAmt) && numAmt > 0 ? numAmt : undefined,
      weightLb:
        drawerTab === "SHIPPING_COST" && Number.isFinite(numWeight) && numWeight > 0
          ? numWeight
          : null,
      ratePerLbUSD:
        drawerTab === "SHIPPING_COST"
          ? parseFloat(ratePerLbInput) || payload?.shippingRatePerLbUSD || 4.5
          : null,
      includesTax: includesTaxInput,
      customTaxInFavorCRC:
        useCustomTax && customTaxCRCInput.trim() !== ""
          ? parseFloat(customTaxCRCInput) || 0
          : null,
      supplierName: supplierInput.trim() || null,
      invoiceOrTrackingRef: referenceInput.trim() || null,
      sourceAccountId: sourceAccountInput || null,
      notes: notesInput.trim() || null,
      paidAt: paidAtInput || new Date().toISOString().slice(0, 10),
    };

    try {
      const url = editingEntryId
        ? `/api/sys/orders-real-cost/${editingEntryId}`
        : "/api/sys/orders-real-cost";
      const method = editingEntryId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFormError(
          json.error || (isEs ? "No se pudo guardar el registro." : "Failed to save entry.")
        );
        return;
      }

      setFormSuccess(
        editingEntryId
          ? isEs
            ? "Registro actualizado correctamente."
            : "Entry updated successfully."
          : isEs
          ? "Costo real registrado en el sistema."
          : "Real cost registered in system."
      );
      resetEntryForm(drawerTab, selectedOrder);
      await loadData(true);
      onDataMutated?.();
    } catch {
      setFormError(isEs ? "Error de conexión al guardar." : "Network error while saving.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteEntry = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/sys/orders-real-cost/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeleteTarget(null);
        await loadData(true);
        onDataMutated?.();
      }
    } catch (err) {
      console.error("Delete real cost error:", err);
    } finally {
      setDeleting(false);
    }
  };

  const filteredOrders = useMemo(() => {
    const list = payload?.orders || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((o) => {
      if (statusFilter !== "ALL" && o.costStatus !== statusFilter) return false;
      if (!q) return true;
      if (o.orderNumber.toLowerCase().includes(q)) return true;
      if (o.customerName.toLowerCase().includes(q)) return true;
      if (o.items.some((i) => i.title.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });
  }, [payload?.orders, searchQuery, statusFilter]);

  // Monthly chart series (last 6 months up to current month in real data)
  const monthlyChartData: LineChartDatum[] = useMemo(() => {
    const now = new Date();
    const map = new Map(
      (payload?.monthlyStats || []).map((m) => [m.monthKey, m])
    );
    const pts: LineChartDatum[] = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const y = d.getFullYear();
      const mIdx = d.getMonth();
      const key = `${y}-${String(mIdx + 1).padStart(2, "0")}`;
      const row = map.get(key);
      const lbl = isEs ? `${SHORT_MONTHS_ES[mIdx]}` : `${SHORT_MONTHS_EN[mIdx]}`;
      pts.push({
        key,
        label: lbl,
        subLabel: `${lbl} ${y}`,
        primaryValue: toDisplayVal(row?.realProductCostCRC || 0),
        secondaryValue: toDisplayVal(row?.realShippingCostCRC || 0),
        tooltipPrimaryLabel: isEs ? "Costo Real Productos" : "Real Product Cost",
        tooltipSecondaryLabel: isEs ? "Costo Real Envíos" : "Real Shipping Cost",
      });
    }
    return pts;
  }, [payload?.monthlyStats, isEs, toDisplayVal]);

  if (loading && !payload) {
    return <OrdersRealCostSkeleton />;
  }

  const stats = payload?.stats || {
    totalOrdersCount: 0,
    ordersCompleteCount: 0,
    ordersPartialCount: 0,
    ordersPendingCount: 0,
    totalRealProductCostCRC: 0,
    totalProjectedProductCostCRC: 0,
    totalRealShippingCostCRC: 0,
    totalProjectedShippingCostCRC: 0,
    totalShippingTaxInFavorCRC: 0,
    totalProductTaxInFavorCRC: 0,
    totalTaxInFavorCRC: 0,
    totalShippingNetExclTaxCRC: 0,
    totalWeightLb: 0,
    avgCostPerLbUSD: 4.5,
  };

  const renderCostStatusBadge = (status: RealCostOrderRecord["costStatus"]) => {
    if (status === "COMPLETE") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
          <CheckCircle2 className="w-3 h-3" />
          <span>{isEs ? "Completo" : "Complete"}</span>
        </span>
      );
    }
    if (status === "PARTIAL") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
          <Clock className="w-3 h-3" />
          <span>{isEs ? "Pago Parcial" : "Partial"}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]">
        <AlertCircle className="w-3 h-3" />
        <span>{isEs ? "Pendiente" : "Pending"}</span>
      </span>
    );
  };

  return (
    <div className="space-y-5 zxz-stage-enter">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[#0F172A]">
            {isEs ? "Costo Real de Órdenes y Envíos" : "Orders Real Cost & Shipping"}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {isEs
              ? "Registra pagos reales de repuestos (completos o en partes), corrige envíos reales y acredita automáticamente el IVA 13% a favor."
              : "Register real product payments (full or partial), correct real shipping costs, and capture 13% VAT tax credit in favor."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIncludeQuotations((v) => !v)}
            className={`h-10 px-3.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              includeQuotations
                ? "bg-[#0F172A] text-white border-[#0F172A]"
                : "bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]"
            }`}
          >
            {isEs ? "Incluir Cotizaciones" : "Include Quotations"}
          </button>

          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="zxz-btn-secondary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{isEs ? "Actualizar" : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* Top 4 Metalic KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <MetalicKpiCard
          icon={Package}
          label={isEs ? "Costo Real Productos" : "Real Product Cost"}
          value={toDisplayVal(stats.totalRealProductCostCRC)}
          prefix={prefix}
          decimals={decimals}
          badgeText={
            stats.totalProjectedProductCostCRC > 0
              ? `${Math.round(
                  (stats.totalRealProductCostCRC / stats.totalProjectedProductCostCRC) * 100
                )}%`
              : undefined
          }
          badgeTone="info"
          subtitle={`${isEs ? "Proyectado catálogo:" : "Catalog projected:"} ${fmtMoney(
            stats.totalProjectedProductCostCRC
          )}`}
          accentLeft
        />

        <MetalicKpiCard
          icon={Truck}
          label={isEs ? "Costo Real Envíos (con IVA)" : "Real Shipping (incl. Tax)"}
          value={toDisplayVal(stats.totalRealShippingCostCRC)}
          prefix={prefix}
          decimals={decimals}
          badgeText={`${stats.totalWeightLb} lb`}
          badgeTone="neutral"
          subtitle={`${isEs ? "Tarifa base:" : "Base rate:"} $${
            payload?.shippingRatePerLbUSD ?? 4.5
          }/lb • ${isEs ? "Neto:" : "Net:"} ${fmtMoney(stats.totalShippingNetExclTaxCRC)}`}
        />

        <MetalicKpiCard
          icon={ShieldCheck}
          label={isEs ? "Impuesto a Favor Envíos (IVA)" : "Shipping Tax in Favor (VAT)"}
          value={toDisplayVal(stats.totalTaxInFavorCRC)}
          prefix={prefix}
          decimals={decimals}
          badgeText="13% IVA"
          badgeTone="positive"
          subtitle={
            isEs
              ? "Crédito fiscal positivo reflejado en Cierre Mensual"
              : "Positive tax credit reflected in Monthly Closure"
          }
        />

        <MetalicKpiCard
          icon={Receipt}
          label={isEs ? "Órdenes con Costo Registrado" : "Orders with Registered Cost"}
          value={stats.ordersCompleteCount + stats.ordersPartialCount}
          suffix={` / ${stats.totalOrdersCount}`}
          badgeText={
            stats.ordersPartialCount > 0
              ? `${stats.ordersPartialCount} ${isEs ? "parciales" : "partial"}`
              : `${stats.ordersPendingCount} ${isEs ? "pend." : "pend."}`
          }
          badgeTone={stats.ordersPendingCount === 0 ? "positive" : "warning"}
          subtitle={`${stats.ordersCompleteCount} ${
            isEs ? "completas" : "complete"
          } • ${stats.ordersPendingCount} ${isEs ? "por registrar" : "pending"}`}
        />
      </div>

      {/* 8 / 4 Analytics Split: Monthly Cost Evolution + Outflow Breakdown Semi-Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 zxz-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="mb-2">
            <h2 className="text-sm font-bold text-[#0F172A]">
              {isEs ? "Evolución Mensual de Costos Reales" : "Monthly Real Costs Evolution"}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isEs
                ? "Pagos reales registrados a proveedores vs. costo real de envíos por mes de pago"
                : "Registered supplier product payments vs. real shipping costs by payment month"}
            </p>
          </div>
          <VertixLineChart
            data={monthlyChartData}
            primaryLegendLabel={isEs ? "Productos Reales" : "Real Products"}
            secondaryLegendLabel={isEs ? "Envíos Reales" : "Real Shipping"}
            currencyPrefix={prefix}
            animTriggerKey={`${currency}-${monthlyChartData.length}`}
            heightClass="h-52"
            showSumInTooltip
          />
        </div>

        <div className="lg:col-span-4 zxz-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="mb-1">
            <h2 className="text-sm font-bold text-[#0F172A]">
              {isEs ? "Composición de Costos e IVA" : "Cost & Tax Credit Composition"}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isEs ? "Separación neta y crédito fiscal" : "Net cost vs. recoverable VAT"}
            </p>
          </div>
          <MetalicSemiDonutGauge
            centerLabel={isEs ? "Total Registrado" : "Total Registered"}
            centerValue={toDisplayVal(
              stats.totalRealProductCostCRC + stats.totalRealShippingCostCRC
            )}
            currencyPrefix={prefix}
            decimals={decimals}
            segments={[
              {
                key: "prod",
                label: isEs ? "Costo Piezas" : "Products Cost",
                value: toDisplayVal(stats.totalRealProductCostCRC),
                color: "#C02030",
              },
              {
                key: "ship_net",
                label: isEs ? "Flete Neto (sin IVA)" : "Net Freight (excl. VAT)",
                value: toDisplayVal(stats.totalShippingNetExclTaxCRC),
                color: "#0284C7",
              },
              {
                key: "ship_tax",
                label: isEs ? "IVA a Favor (Crédito)" : "Tax in Favor (Credit)",
                value: toDisplayVal(stats.totalTaxInFavorCRC),
                color: "#059669",
              },
            ]}
          />
        </div>
      </div>

      {/* Orders Cost Directory Card */}
      <div className="zxz-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A]">
              {isEs ? "Registro de Costos por Orden" : "Real Cost Registry by Order"}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isEs
                ? "Haz clic en cualquier orden para abonar costos por partes o ajustar envío e impuestos."
                : "Click any order to log partial product payments or adjust shipping & tax credit."}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative min-w-0 sm:w-64">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isEs ? "Buscar #orden, cliente o SKU..." : "Search #order, customer or SKU..."
                }
                className="zxz-input !pl-9 !h-10 !text-xs"
              />
            </div>

            <BackdoorSelect
              value={statusFilter}
              onChange={setStatusFilter}
              className="w-full sm:w-48"
              options={[
                { value: "ALL", label: isEs ? "Todos los estados" : "All statuses" },
                { value: "UNREGISTERED", label: isEs ? "Pendientes de costo" : "Pending cost" },
                { value: "PARTIAL", label: isEs ? "Pagos parciales" : "Partial payments" },
                { value: "COMPLETE", label: isEs ? "Costo completo" : "Complete cost" },
              ]}
            />
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#64748B]">
            {isEs
              ? "No hay órdenes que coincidan con los filtros seleccionados."
              : "No orders match the selected filters."}
          </div>
        ) : (
          <>
            {/* Mobile Card List (< 640px) */}
            <div className="sm:hidden divide-y divide-[#E2E8F0]">
              {filteredOrders.map((order) => (
                <div key={order.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-sm text-[#0F172A]">
                        #{order.orderNumber}
                      </span>
                      <span className="block text-xs text-[#334155] font-medium">
                        {order.customerName}
                      </span>
                      <span className="block text-[11px] text-[#64748B]">
                        {order.itemsCount} {isEs ? "piezas" : "items"} •{" "}
                        {new Date(order.paymentDate).toLocaleDateString(isEs ? "es-CR" : "en-US")}
                      </span>
                    </div>
                    {renderCostStatusBadge(order.costStatus)}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#64748B]">
                        {isEs ? "Piezas (Real / Proy.):" : "Parts (Real / Proj.):"}
                      </span>
                      <span className="font-mono font-semibold text-[#0F172A]">
                        {fmtMoney(order.realProductCostCRC)} /{" "}
                        <span className="text-[#64748B]">
                          {fmtMoney(order.projectedProductCostCRC)}
                        </span>
                      </span>
                    </div>
                    <VertixHatchedProgressBar
                      current={order.realProductCostCRC}
                      max={Math.max(order.projectedProductCostCRC, order.realProductCostCRC, 1)}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <div>
                      <span className="text-[#64748B] block">
                        {isEs ? "Envío Real:" : "Real Shipping:"}{" "}
                        <strong className="font-mono text-[#0F172A]">
                          {fmtMoney(order.realShippingCostCRC)}
                        </strong>
                      </span>
                      {order.shippingTaxInFavorCRC > 0 && (
                        <span className="text-[11px] font-mono text-[#065F46] font-semibold">
                          +{fmtMoney(order.shippingTaxInFavorCRC)} {isEs ? "IVA a favor" : "VAT credit"}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenOrderDrawer(order, "PRODUCT_COST")}
                      className="zxz-btn-primary !min-h-9 !px-3 !py-1.5 !text-xs"
                    >
                      <span>{isEs ? "Registrar Costo" : "Log Cost"}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Tablet & Desktop Table (>= 640px) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 px-4">{isEs ? "Orden" : "Order"}</th>
                    <th className="py-3 px-4">{isEs ? "Cliente / Piezas" : "Customer / Items"}</th>
                    <th className="py-3 px-4 min-w-[200px]">
                      {isEs ? "Costo Productos (Real vs Proy.)" : "Product Cost (Real vs Proj.)"}
                    </th>
                    <th className="py-3 px-4">
                      {isEs ? "Envío Real & IVA a Favor" : "Real Shipping & VAT Credit"}
                    </th>
                    <th className="py-3 px-4">{isEs ? "Estado" : "Status"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Acciones" : "Actions"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-xs">
                  {filteredOrders.map((order) => (
                    <tr
                      key={order.id}
                      onClick={() => handleOpenOrderDrawer(order, "PRODUCT_COST")}
                      className="hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-mono font-bold text-[#0F172A] block">
                          #{order.orderNumber}
                        </span>
                        <span className="text-[11px] font-mono text-[#64748B]">
                          {new Date(order.paymentDate).toLocaleDateString(
                            isEs ? "es-CR" : "en-US"
                          )}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 max-w-[240px]">
                        <span className="font-semibold text-[#0F172A] block truncate">
                          {order.customerName}
                        </span>
                        <span className="text-[11px] text-[#64748B] block truncate">
                          {order.itemsCount} {isEs ? "uds" : "units"} •{" "}
                          {order.items[0]?.title || "—"}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-between gap-2 mb-1 font-mono tabular-nums">
                          <span className="font-bold text-[#0F172A]">
                            {fmtMoney(order.realProductCostCRC)}
                          </span>
                          <span className="text-[11px] text-[#64748B]">
                            / {fmtMoney(order.projectedProductCostCRC)}
                          </span>
                        </div>
                        <VertixHatchedProgressBar
                          current={order.realProductCostCRC}
                          max={Math.max(
                            order.projectedProductCostCRC,
                            order.realProductCostCRC,
                            1
                          )}
                        />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap font-mono tabular-nums">
                        <span className="font-bold text-[#0F172A] block">
                          {fmtMoney(order.realShippingCostCRC)}
                          {order.realWeightLb > 0 ? (
                            <span className="text-[11px] font-normal text-[#64748B]">
                              {" "}
                              ({order.realWeightLb} lb)
                            </span>
                          ) : null}
                        </span>
                        {order.shippingTaxInFavorCRC > 0 ? (
                          <span className="text-[11px] font-semibold text-[#065F46]">
                            +{fmtMoney(order.shippingTaxInFavorCRC)}{" "}
                            {isEs ? "IVA a favor" : "VAT credit"}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#94A3B8]">
                            {isEs ? "Proy:" : "Proj:"} {fmtMoney(order.projectedShippingCostCRC)}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {renderCostStatusBadge(order.costStatus)}
                      </td>

                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenOrderDrawer(order, "PRODUCT_COST")}
                            className="zxz-btn-secondary !min-h-8 !px-2.5 !py-1 !text-xs"
                          >
                            <Package className="w-3.5 h-3.5" />
                            <span>{isEs ? "Piezas" : "Parts"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenOrderDrawer(order, "SHIPPING_COST")}
                            className="zxz-btn-primary !min-h-8 !px-2.5 !py-1 !text-xs"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>{isEs ? "Envío" : "Shipping"}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* RIGHT-HAND EXECUTIVE DOSSIER DRAWER FOR PARTIAL/FULL REAL COST REGISTRATION */}
      <BackdoorDrawer
        isOpen={Boolean(selectedOrder)}
        onClose={() => setSelectedOrderId(null)}
        eyebrow={
          selectedOrder
            ? `${isEs ? "Orden" : "Order"} #${selectedOrder.orderNumber}`
            : undefined
        }
        title={
          selectedOrder
            ? `${isEs ? "Costo Real y Envíos" : "Real Cost & Shipping"} — ${
                selectedOrder.customerName
              }`
            : ""
        }
        subtitle={
          selectedOrder
            ? isEs
              ? "Puedes registrar pagos parciales conforme se compran las piezas o llegan los paquetes del casillero."
              : "You can log partial payments as parts are purchased or courier packages arrive."
            : undefined
        }
        widthClass="w-full max-w-2xl"
      >
        {selectedOrder && (
          <div className="flex flex-col h-full">
            {/* Editorial Underline Tabs */}
            <div className="px-5 pt-2 border-b border-[#E2E8F0] flex items-center gap-5 bg-[#F8FAFC]">
              <button
                type="button"
                onClick={() => {
                  setDrawerTab("PRODUCT_COST");
                  resetEntryForm("PRODUCT_COST", selectedOrder);
                }}
                className={`pb-3 text-xs font-bold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
                  drawerTab === "PRODUCT_COST"
                    ? "border-[#C02030] text-[#0F172A]"
                    : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>{isEs ? "Costo Real de Productos" : "Products Real Cost"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerTab("SHIPPING_COST");
                  resetEntryForm("SHIPPING_COST", selectedOrder);
                }}
                className={`pb-3 text-xs font-bold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
                  drawerTab === "SHIPPING_COST"
                    ? "border-[#C02030] text-[#0F172A]"
                    : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                <Truck className="w-3.5 h-3.5" />
                <span>
                  {isEs ? "Envío Real e IVA a Favor" : "Real Shipping & Tax Credit"}
                </span>
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Order Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[11px] text-[#64748B] block">
                    {isEs ? "Productos Pagados" : "Products Paid"}
                  </span>
                  <span className="font-mono font-bold text-sm text-[#0F172A] block mt-0.5">
                    {fmtMoney(selectedOrder.realProductCostCRC)}
                  </span>
                  <span className="text-[10px] font-mono text-[#64748B]">
                    {isEs ? "Proy:" : "Proj:"} {fmtMoney(selectedOrder.projectedProductCostCRC)}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[11px] text-[#64748B] block">
                    {isEs ? "Envío Real Pagado" : "Real Shipping Paid"}
                  </span>
                  <span className="font-mono font-bold text-sm text-[#0F172A] block mt-0.5">
                    {fmtMoney(selectedOrder.realShippingCostCRC)}
                  </span>
                  <span className="text-[10px] font-mono text-[#64748B]">
                    {selectedOrder.realWeightLb > 0
                      ? `${selectedOrder.realWeightLb} lb`
                      : `${isEs ? "Proy:" : "Proj:"} ${fmtMoney(
                          selectedOrder.projectedShippingCostCRC
                        )}`}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
                  <span className="text-[11px] text-[#065F46] font-semibold block">
                    {isEs ? "IVA 13% a Favor (Envío)" : "13% VAT Credit (Shipping)"}
                  </span>
                  <span className="font-mono font-bold text-sm text-[#065F46] block mt-0.5">
                    +{fmtMoney(selectedOrder.shippingTaxInFavorCRC)}
                  </span>
                  <span className="text-[10px] text-[#065F46]">
                    {isEs ? "Acreditado a favor" : "Credited in favor"}
                  </span>
                </div>
              </div>

              {/* Per-Item Quick Breakdown (in Product Cost Tab) */}
              {drawerTab === "PRODUCT_COST" && selectedOrder.items.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold text-[#0F172A] block">
                    {isEs
                      ? "Artículos del Pedido (haz clic en Abonar para pre-llenar):"
                      : "Order Items (click Log Payment to pre-fill):"}
                  </span>
                  <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden bg-white">
                    {selectedOrder.items.map((it) => {
                      const isDone =
                        it.realProductCostCRC > 0 &&
                        it.realProductCostCRC >= it.projectedProductCostCRC * 0.9;
                      return (
                        <div
                          key={it.itemKey}
                          className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                        >
                          <div className="flex-1 min-w-0">
                            <span className="font-semibold text-[#0F172A] block break-words whitespace-normal leading-snug">
                              {it.quantity}x {getLocalizedItemName(it, lang)}
                            </span>
                            <span className="text-[11px] font-mono text-[#64748B]">
                              SKU: {it.sku} • {isEs ? "Proy:" : "Proj:"} $
                              {it.projectedProductCostUSD.toFixed(2)} (
                              {fmtMoney(it.projectedProductCostCRC)})
                            </span>
                            {it.parametersSummary && (
                              <span className="block text-[10px] text-[#0284C7] font-medium mt-0.5">
                                {it.parametersSummary}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                            <div className="text-left sm:text-right font-mono">
                              <span
                                className={`font-bold block ${
                                  isDone ? "text-[#065F46]" : "text-[#0F172A]"
                                }`}
                              >
                                ${it.realProductCostUSD.toFixed(2)}
                              </span>
                              <span className="text-[10px] text-[#64748B]">
                                {fmtMoney(it.realProductCostCRC)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handlePrefillRemainingItem(it)}
                              className="zxz-btn-secondary !min-h-8 !px-2.5 !py-1 !text-xs"
                            >
                              <Plus className="w-3 h-3" />
                              <span>{isEs ? "Abonar" : "Pay"}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Registration / Correction Form */}
              <form
                onSubmit={handleSubmitEntry}
                className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A]">
                    {editingEntryId
                      ? isEs
                        ? "Corregir Registro Existente"
                        : "Correct Existing Entry"
                      : drawerTab === "SHIPPING_COST"
                      ? isEs
                        ? "Registrar / Corregir Envío Real (con Impuesto a Favor)"
                        : "Register / Correct Real Shipping (with Tax Credit)"
                      : isEs
                      ? "Registrar Pago Real de Producto (Parcial o Total)"
                      : "Register Real Product Payment (Partial or Full)"}
                  </span>
                  {editingEntryId && (
                    <button
                      type="button"
                      onClick={() => resetEntryForm(drawerTab, selectedOrder)}
                      className="text-xs font-semibold text-[#C02030] hover:underline cursor-pointer"
                    >
                      {isEs ? "Cancelar edición" : "Cancel edit"}
                    </button>
                  )}
                </div>

                {formError && (
                  <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-medium">
                    {formError}
                  </div>
                )}
                {formSuccess && (
                  <div className="p-2.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs font-medium">
                    {formSuccess}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="zxz-label">
                      {isEs ? "Asociar a Artículo (opcional):" : "Link to Item (optional):"}
                    </label>
                    <BackdoorSelect
                      value={selectedItemKey}
                      onChange={setSelectedItemKey}
                      className="w-full"
                      options={[
                        {
                          value: "__ORDER_GENERAL__",
                          label: isEs
                            ? "Consolidado de toda la orden / paquete general"
                            : "Consolidated for entire order / general package",
                        },
                        ...selectedOrder.items.map((it) => ({
                          value: it.itemKey,
                          label: `${it.quantity}x ${getLocalizedItemName(it, lang)}`,
                          sublabel: `SKU: ${it.sku}`,
                        })),
                      ]}
                    />
                  </div>

                  {drawerTab === "SHIPPING_COST" && (
                    <>
                      <div>
                        <label className="zxz-label flex items-center gap-1">
                          <Scale className="w-3.5 h-3.5 text-[#64748B]" />
                          <span>{isEs ? "Peso Real (Libras - lb):" : "Real Weight (lbs):"}</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={weightLbInput}
                          onChange={(e) => handleWeightChange(e.target.value)}
                          placeholder={
                            selectedOrder.projectedWeightLb > 0
                              ? String(selectedOrder.projectedWeightLb)
                              : "ej. 14.5"
                          }
                          className="zxz-input"
                        />
                      </div>

                      <div>
                        <label className="zxz-label">
                          {isEs
                            ? "Tarifa por Libra ($ USD, IVA incl.):"
                            : "Rate per Lb ($ USD, tax incl.):"}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={ratePerLbInput}
                          onChange={(e) => {
                            setRatePerLbInput(e.target.value);
                            const w = parseFloat(weightLbInput);
                            const r = parseFloat(e.target.value);
                            if (Number.isFinite(w) && w > 0 && Number.isFinite(r) && r > 0) {
                              setAmountInput(
                                entryCurrency === "USD"
                                  ? (w * r).toFixed(2)
                                  : String(Math.round(w * r * rate))
                              );
                            }
                          }}
                          className="zxz-input"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label className="zxz-label">{isEs ? "Moneda Pagada:" : "Paid Currency:"}</label>
                    <div className="grid grid-cols-2 gap-1.5 h-10 p-1 rounded-xl bg-white border border-[#CBD5E1]">
                      <button
                        type="button"
                        onClick={() => setEntryCurrency("USD")}
                        className={`rounded-lg text-xs font-bold transition cursor-pointer ${
                          entryCurrency === "USD"
                            ? "bg-[#0F172A] text-white"
                            : "text-[#64748B] hover:text-[#0F172A]"
                        }`}
                      >
                        $ USD
                      </button>
                      <button
                        type="button"
                        onClick={() => setEntryCurrency("CRC")}
                        className={`rounded-lg text-xs font-bold transition cursor-pointer ${
                          entryCurrency === "CRC"
                            ? "bg-[#0F172A] text-white"
                            : "text-[#64748B] hover:text-[#0F172A]"
                        }`}
                      >
                        ₡ CRC
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="zxz-label">
                      {isEs
                        ? `Monto Real Pagado (${entryCurrency === "USD" ? "$" : "₡"}):`
                        : `Real Amount Paid (${entryCurrency === "USD" ? "$" : "₡"}):`}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      placeholder={entryCurrency === "USD" ? "0.00" : "0"}
                      className="zxz-input"
                    />
                  </div>

                  <div>
                    <label className="zxz-label">
                      {isEs ? "Fecha de Pago:" : "Payment Date:"}
                    </label>
                    <input
                      type="date"
                      value={paidAtInput}
                      onChange={(e) => setPaidAtInput(e.target.value)}
                      className="zxz-input"
                    />
                    <span className="text-[10px] font-mono text-[#0284C7] font-semibold block mt-1">
                      {paidDateRate?.loading
                        ? isEs
                          ? "Consultando T.C. de esa fecha..."
                          : "Fetching USD rate for date..."
                        : isEs
                        ? `T.C. retenido (${paidAtInput}): ₡${effectiveFormRate.toFixed(2)}/$`
                        : `Retained rate (${paidAtInput}): ₡${effectiveFormRate.toFixed(2)}/$`}
                    </span>
                  </div>

                  <div>
                    <label className="zxz-label">
                      {drawerTab === "SHIPPING_COST"
                        ? isEs
                          ? "Courier / Casillero:"
                          : "Courier / Carrier:"
                        : isEs
                        ? "Proveedor / Marca:"
                        : "Supplier / Brand:"}
                    </label>
                    <input
                      type="text"
                      value={supplierInput}
                      onChange={(e) => setSupplierInput(e.target.value)}
                      placeholder={
                        drawerTab === "SHIPPING_COST" ? "ej. Casillero CR" : "ej. EVP / DRT"
                      }
                      className="zxz-input"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="zxz-label">
                      {isEs
                        ? "Cuenta de Origen del Pago (Organización de Caja):"
                        : "Account Drawn From (Cash Organization):"}
                    </label>
                    <BackdoorSelect
                      value={sourceAccountInput}
                      onChange={setSourceAccountInput}
                      className="w-full"
                      options={[
                        {
                          value: "",
                          label: isEs
                            ? "Sin asignar (asignar después en Organización de Caja)"
                            : "Unassigned (assign later in Cash Organization)",
                        },
                        {
                          value: "COLONES_BANK",
                          label: isEs
                            ? "Cuenta Bancaria Colones (₡)"
                            : "Colones Bank Account (₡)",
                        },
                        {
                          value: "MERAKI_USA_BANK",
                          label: "Meraki Bank Account USA ($)",
                        },
                        {
                          value: "PAYPAL",
                          label: "PayPal ($)",
                        },
                      ]}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="zxz-label">
                      {isEs
                        ? "Tracking / # Factura o Referencia:"
                        : "Tracking / Invoice # or Reference:"}
                    </label>
                    <input
                      type="text"
                      value={referenceInput}
                      onChange={(e) => setReferenceInput(e.target.value)}
                      placeholder={
                        isEs
                          ? "Número de guía, orden del proveedor o factura electrónica..."
                          : "Tracking number, supplier order # or invoice key..."
                      }
                      className="zxz-input"
                    />
                  </div>
                </div>

                {/* Tax-in-Favor Live Calculation Box */}
                <div className="p-3 rounded-xl bg-white border border-[#E2E8F0] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 font-semibold text-[#0F172A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includesTaxInput}
                        onChange={(e) => setIncludesTaxInput(e.target.checked)}
                        className="rounded border-[#CBD5E1] text-[#C02030] focus:ring-[#C02030]"
                      />
                      <span>
                        {drawerTab === "SHIPPING_COST"
                          ? isEs
                            ? "El envío incluye impuestos (genera IVA 13% a favor)"
                            : "Shipping includes taxes (generates 13% VAT credit in favor)"
                          : isEs
                          ? "Compra local con Factura Electrónica CR (13% IVA a favor)"
                          : "Local CR purchase with Electronic Invoice (13% VAT credit)"}
                      </span>
                    </label>

                    {includesTaxInput && (
                      <button
                        type="button"
                        onClick={() => setUseCustomTax((v) => !v)}
                        className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
                      >
                        {useCustomTax
                          ? isEs
                            ? "Usar 13% automático"
                            : "Use automatic 13%"
                          : isEs
                          ? "Ajustar impuesto manual"
                          : "Adjust exact tax"}
                      </button>
                    )}
                  </div>

                  {useCustomTax && includesTaxInput && (
                    <div>
                      <label className="zxz-label">
                        {isEs
                          ? "Impuesto Exacto a Favor en Colones (₡):"
                          : "Exact Tax Credit in Favor (₡ CRC):"}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={customTaxCRCInput}
                        onChange={(e) => setCustomTaxCRCInput(e.target.value)}
                        placeholder={String(liveCalc.taxCRC)}
                        className="zxz-input"
                      />
                    </div>
                  )}

                  {liveCalc.grossCRC > 0 && (
                    <div className="pt-2 border-t border-[#E2E8F0] grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
                      <div>
                        <span className="text-[#64748B] font-sans block">
                          {isEs ? "Total Pagado" : "Total Paid"}
                        </span>
                        <strong className="text-[#0F172A]">
                          ₡{liveCalc.grossCRC.toLocaleString("en-US")}
                        </strong>
                        <span className="block text-[10px] text-[#64748B]">
                          (${liveCalc.grossUSD.toFixed(2)})
                        </span>
                      </div>
                      <div>
                        <span className="text-[#64748B] font-sans block">
                          {isEs ? "Costo Neto" : "Net Cost"}
                        </span>
                        <strong className="text-[#0F172A]">
                          ₡{liveCalc.netCRC.toLocaleString("en-US")}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#065F46] font-sans font-semibold block">
                          {isEs ? "IVA a Favor" : "Tax in Favor"}
                        </span>
                        <strong className="text-[#065F46]">
                          +₡{liveCalc.taxCRC.toLocaleString("en-US")}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="zxz-label">
                    {isEs ? "Notas internas (opcional):" : "Internal notes (optional):"}
                  </label>
                  <input
                    type="text"
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder={
                      isEs
                        ? "Ej. Pago 1 de 2 al proveedor, paquete #1..."
                        : "E.g. Payment 1 of 2 to supplier, package #1..."
                    }
                    className="zxz-input"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="zxz-btn-primary w-full sm:w-auto"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {submitting
                        ? isEs
                          ? "Guardando..."
                          : "Saving..."
                        : editingEntryId
                        ? isEs
                          ? "Guardar Corrección"
                          : "Save Correction"
                        : isEs
                        ? "Registrar Costo en Sistema"
                        : "Register Real Cost"}
                    </span>
                  </button>
                </div>
              </form>

              {/* Registered Entries Ledger for this Order */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-[#0F172A]">
                  {isEs
                    ? `Historial de Pagos y Envíos Registrados (${selectedOrder.entries.length})`
                    : `Registered Payments & Shipments Ledger (${selectedOrder.entries.length})`}
                </h3>

                {selectedOrder.entries.length === 0 ? (
                  <div className="p-5 rounded-xl border border-dashed border-[#CBD5E1] text-center text-xs text-[#64748B]">
                    {isEs
                      ? "Aún no se han registrado pagos reales ni envíos en esta orden."
                      : "No real product payments or shipments registered for this order yet."}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedOrder.entries.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-3 rounded-xl bg-white border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                entry.entryType === "SHIPPING_COST"
                                  ? "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]"
                                  : "bg-[#F1F5F9] text-[#0F172A] border-[#E2E8F0]"
                              }`}
                            >
                              {entry.entryType === "SHIPPING_COST"
                                ? isEs
                                  ? "ENVÍO"
                                  : "SHIPPING"
                                : isEs
                                ? "PRODUCTO"
                                : "PRODUCT"}
                            </span>
                            <span className="font-semibold text-[#0F172A] truncate">
                              {entry.itemTitle ||
                                (entry.entryType === "SHIPPING_COST"
                                  ? isEs
                                    ? "Envío Consolidado"
                                    : "Consolidated Shipment"
                                  : isEs
                                  ? "Pago General de Piezas"
                                  : "General Parts Payment")}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-2 font-mono">
                            <span>
                              {new Date(entry.paidAt).toLocaleDateString(
                                isEs ? "es-CR" : "en-US"
                              )}
                            </span>
                            {entry.weightLb ? <span>• {entry.weightLb} lb</span> : null}
                            {entry.supplierName ? (
                              <span className="font-sans">• {entry.supplierName}</span>
                            ) : null}
                            {entry.invoiceOrTrackingRef ? (
                              <span>• #{entry.invoiceOrTrackingRef}</span>
                            ) : null}
                            {entry.sourceAccountId ? (
                              <span className="font-sans font-semibold px-1.5 py-0.5 rounded-md bg-[#F1F5F9] text-[#0F172A] border border-[#CBD5E1]">
                                {entry.sourceAccountId === "COLONES_BANK"
                                  ? isEs
                                    ? "Banco Colones (₡)"
                                    : "Colones Bank (₡)"
                                  : entry.sourceAccountId === "MERAKI_USA_BANK"
                                  ? "Meraki USA ($)"
                                  : "PayPal ($)"}
                              </span>
                            ) : (
                              <span className="font-sans font-medium px-1.5 py-0.5 rounded-md bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]">
                                {isEs ? "Sin cuenta" : "Unassigned"}
                              </span>
                            )}
                          </div>
                          {entry.notes && (
                            <p className="text-[11px] text-[#64748B] italic">{entry.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="text-left sm:text-right font-mono tabular-nums">
                            <span className="font-bold text-[#0F172A] block">
                              ₡{Math.round(entry.amountCRC).toLocaleString("en-US")}{" "}
                              <span className="text-[11px] font-normal text-[#64748B]">
                                (${entry.amountUSD.toFixed(2)})
                              </span>
                            </span>
                            {entry.taxInFavorCRC > 0 && (
                              <span className="text-[11px] font-semibold text-[#065F46] block">
                                +₡{Math.round(entry.taxInFavorCRC).toLocaleString("en-US")} IVA a
                                favor
                              </span>
                            )}
                          </div>

                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditEntry(entry)}
                              className="w-8 h-8 rounded-lg border border-[#E2E8F0] hover:bg-[#F1F5F9] text-[#334155] flex items-center justify-center transition cursor-pointer"
                              aria-label={isEs ? "Editar" : "Edit"}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(entry)}
                              className="w-8 h-8 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-red-100 text-[#991B1B] flex items-center justify-center transition cursor-pointer"
                              aria-label={isEs ? "Eliminar" : "Delete"}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </BackdoorDrawer>

      {/* Custom Delete Confirm Dialog (Zero window.confirm) */}
      <BackdoorConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteEntry}
        loading={deleting}
        title={isEs ? "Eliminar Registro de Costo Real" : "Delete Real Cost Entry"}
        description={
          isEs
            ? "¿Deseas eliminar este registro de costo real? Los totales de la orden y el crédito fiscal de envío se recalcularán de inmediato."
            : "Do you want to delete this real cost entry? The order totals and shipping tax credit will be recalculated immediately."
        }
        confirmLabel={isEs ? "Sí, Eliminar" : "Yes, Delete"}
        cancelLabel={isEs ? "Cancelar" : "Cancel"}
      />
    </div>
  );
}
