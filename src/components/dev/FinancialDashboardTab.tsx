"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  TrendingUp,
  PlusCircle,
  RefreshCw,
  Calendar,
  Receipt,
  Truck,
  Landmark,
  Wallet,
  Trash2,
  ShieldCheck,
  Package,
  Download,
  Scale,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import {
  VertixLineChart,
  MetalicSemiDonutGauge,
  MetalicGroupedBarChart,
  type LineChartDatum,
  type ComparisonBarItem,
} from "./BackdoorAnimatedPrimitives";
import {
  MetalicKpiCard,
  BackdoorModal,
  BackdoorConfirmDialog,
  BackdoorSelect,
} from "./BackdoorDesignPrimitives";
import { FinancialDashboardSkeleton } from "./FinancialDashboardSkeleton";

export interface TransactionItem {
  id: string;
  date: string;
  type: "EXPENSE_LOGISTICS" | "EXPENSE_OPERATIONAL" | "INCOME_SALE" | "INCOME_SERVICE";
  totalAmount: number;
  subtotal: number;
  ivaAmount: number;
  electronicInvoiceKey: string | null;
  description: string | null;
  incurredBy?: string | null;
  onlyVatCredit?: boolean;
  orderId?: string | null;
}

export interface MonthlyClosureData {
  monthYear: string;
  totalSalesSubtotal: number;
  totalCogsSubtotal: number;
  netIvaPayable: number;
  netProfitBeforeTax: number;
  incomeTaxProvision: number;
  partnerDistributableCash: number;
}

export interface DistributableHistoryItem {
  month: number;
  monthKey: string;
  labelEs: string;
  labelEn: string;
  partnerDistributableCash: number;
  grossProfit?: number;
  netProfitBeforeTax: number;
  incomeTaxProvision: number;
  totalSalesSubtotal: number;
  totalCogsSubtotal: number;
  taxesToPayCRC?: number;
  positiveTaxesCRC?: number;
  shippingTaxInFavorCRC?: number;
}

export interface OrderPartsBreakdownItem {
  orderId: string;
  orderNumber: string;
  monthKey?: string;
  customerName: string;
  itemsCount: number;
  firstItemTitle: string;
  partsSaleGrossCRC: number;
  partsSaleSubtotalCRC: number;
  partsCostCRC: number;
  realShippingCostCRC?: number;
  shippingTaxInFavorCRC?: number;
  isCustomCost: boolean;
  isRealRegisteredCost?: boolean;
  profitCRC: number;
  haciendaRegistered?: boolean;
  savedTaxProfitCRC?: number;
  createdAt: string;
}

export interface FinancialStatusPayload {
  success: boolean;
  exchangeRate?: number;
  closure: MonthlyClosureData;
  taxComparator?: {
    taxesToPay: {
      salesIvaPayableCRC: number;
      incomeTaxRentaCRC: number;
      totalTaxesGeneratedCRC: number;
    };
    positiveTaxesInFavor: {
      shippingTaxInFavorCRC: number;
      productLocalTaxInFavorCRC: number;
      expensesIvaInFavorCRC: number;
      totalPositiveTaxesCRC: number;
    };
    netBalance: {
      netIvaPayableCRC: number;
      ivaCreditCarryoverCRC: number;
      totalNetTaxToPayHaciendaCRC: number;
      nonHaciendaSavedTaxProfitCRC: number;
    };
  };
  selectedMonthsBreakdown?: Array<{
    monthKey: string;
    monthYear: string;
    month: number;
    year: number;
    labelEs: string;
    labelEn: string;
    totalSalesSubtotal: number;
    partsCostSubtotal: number;
    realShippingGrossCRC: number;
    realShippingNetCRC: number;
    shippingTaxInFavorCRC: number;
    manualExpensesSubtotal: number;
    totalTaxesToPayGeneratedCRC: number;
    totalPositiveTaxesInFavorCRC: number;
    totalNetTaxToPayHaciendaCRC: number;
    partnerDistributableCash: number;
  }>;
  shippingEntries?: Array<{
    id: string;
    orderId: string;
    orderNumber: string;
    paidAt: string;
    weightLb: number | null;
    ratePerLbUSD: number | null;
    amountCRC: number;
    amountUSD: number;
    taxInFavorCRC: number;
    netCostExclTaxCRC: number;
    supplierName: string | null;
    invoiceOrTrackingRef: string | null;
    registeredBy: string;
  }>;
  metrics: {
    monthYear: string;
    month: number;
    year: number;
    totalSalesSubtotal: number;
    totalCogsSubtotal: number;
    grossProfit?: number;
    partsCostSubtotal?: number;
    realPartsCostCRC?: number;
    projectedFallbackPartsCostCRC?: number;
    realShippingGrossCRC?: number;
    realShippingNetCRC?: number;
    shippingTaxInFavorCRC?: number;
    productTaxInFavorCRC?: number;
    manualExpensesSubtotal?: number;
    manualExpensesIvaCRC?: number;
    incomeIvaTotal: number;
    expenseIvaTotal: number;
    netIvaPayable: number;
    isTaxCredit: boolean;
    taxCreditAmount: number;
    netProfitBeforeTax: number;
    incomeTaxProvision: number;
    partnerDistributableCash: number;
    grossIncomeWithVat: number;
    grossExpenseWithVat: number;
    totalDiscountsCRC?: number;
    rawNetIva?: number;
    isCloseTo15th: boolean;
    daysUntil15th: number;
    totalPickupGasExpenseCRC?: number;
    shippingWeightLb?: number;
  };
  transactions: TransactionItem[];
  ordersPartsBreakdown?: OrderPartsBreakdownItem[];
  distributableCashHistory: DistributableHistoryItem[];
}

interface FinancialDashboardTabProps {
  currency?: "CRC" | "USD";
  onToggleCurrency?: () => void;
  currentUser?: {
    displayName?: string | null;
    email: string;
    role?: string;
  } | null;
}

const SHORT_MONTHS_ES = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];
const SHORT_MONTHS_EN = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function makeMonthKey(year: number, month1: number): string {
  return `${year}-${String(month1).padStart(2, "0")}`;
}

export function FinancialDashboardTab({
  currency = "CRC",
  currentUser,
}: FinancialDashboardTabProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";
  const now = useMemo(() => new Date(), []);

  const defaultIncurredBy = useMemo(() => {
    return (
      currentUser?.displayName?.trim() ||
      currentUser?.email?.split("@")[0] ||
      "Master Admin"
    );
  }, [currentUser]);

  // Multi-month selection state
  const [activeYear, setActiveYear] = useState<number>(now.getFullYear());
  const [selectedMonthKeys, setSelectedMonthKeys] = useState<string[]>(() => [
    makeMonthKey(now.getFullYear(), now.getMonth() + 1),
  ]);

  const [data, setData] = useState<FinancialStatusPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [detailTab, setDetailTab] = useState<"SHIPPING" | "ORDERS" | "EXPENSES">("SHIPPING");

  // New Expense Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalForm, setModalForm] = useState({
    type: "EXPENSE_LOGISTICS" as "EXPENSE_LOGISTICS" | "EXPENSE_OPERATIONAL",
    totalAmount: "",
    date: new Date().toISOString().slice(0, 10),
    electronicInvoiceKey: "",
    description: "",
    incurredBy: defaultIncurredBy,
    onlyVatCredit: false,
    currency: "CRC" as "CRC" | "USD",
  });
  const [modalDateRate, setModalDateRate] = useState<{
    sellRate: number;
    date: string;
    loading: boolean;
  } | null>(null);

  // Delete expense confirmation
  const [deleteTxTarget, setDeleteTxTarget] = useState<TransactionItem | null>(null);
  const [deletingTx, setDeletingTx] = useState(false);

  useEffect(() => {
    if (defaultIncurredBy) {
      setModalForm((prev) => ({
        ...prev,
        incurredBy:
          prev.incurredBy && prev.incurredBy !== "Master Admin"
            ? prev.incurredBy
            : defaultIncurredBy,
      }));
    }
  }, [defaultIncurredBy]);

  const monthsQueryParam = useMemo(
    () => [...selectedMonthKeys].sort().join(","),
    [selectedMonthKeys]
  );

  const fetchFinancialStatus = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetch(
          `/api/finances/monthly-status?months=${encodeURIComponent(
            monthsQueryParam
          )}&year=${activeYear}`,
          { cache: "no-store" }
        );
        const json: FinancialStatusPayload = await res.json();
        if (res.ok && json.success) {
          setData(json);
        }
      } catch (err) {
        console.error("Failed to fetch monthly financial report:", err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [monthsQueryParam, activeYear]
  );

  useEffect(() => {
    fetchFinancialStatus(false);
  }, [fetchFinancialStatus]);

  const rate = data?.exchangeRate || 455.21;
  const effectiveExpenseRate = modalDateRate?.sellRate || rate;

  useEffect(() => {
    if (!modalOpen || !modalForm.date || !/^\d{4}-\d{2}-\d{2}$/.test(modalForm.date)) {
      return;
    }
    let cancelled = false;
    setModalDateRate((prev) => ({
      sellRate: prev?.sellRate || rate,
      date: modalForm.date,
      loading: true,
    }));
    fetch(`/api/exchange-rate?date=${encodeURIComponent(modalForm.date)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const val = Number(json?.sellRate || json?.data?.rate);
        if (Number.isFinite(val) && val > 300) {
          setModalDateRate({ sellRate: val, date: json?.date || modalForm.date, loading: false });
        } else {
          setModalDateRate({ sellRate: rate, date: modalForm.date, loading: false });
        }
      })
      .catch(() => {
        if (!cancelled) setModalDateRate({ sellRate: rate, date: modalForm.date, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [modalOpen, modalForm.date, rate]);
  const isUSD = currency === "USD";
  const prefix = isUSD ? "$" : "₡";
  const decimals = isUSD ? 2 : 0;

  const toDisplay = useCallback(
    (crc: number) => {
      const safe = Number(crc) || 0;
      return isUSD ? Number((safe / rate).toFixed(2)) : Math.round(safe);
    },
    [isUSD, rate]
  );

  const fmtMoney = useCallback(
    (crc: number) => {
      const v = toDisplay(crc);
      return `${prefix}${v.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}`;
    },
    [toDisplay, prefix, decimals]
  );

  const handleToggleMonth = (month1: number) => {
    const key = makeMonthKey(activeYear, month1);
    setSelectedMonthKeys((prev) => {
      if (prev.includes(key)) {
        // Always keep at least 1 month selected
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      }
      return [...prev, key].sort();
    });
  };

  const handleApplyPreset = (preset: "CURRENT" | "LAST_3" | "LAST_6" | "FULL_YEAR") => {
    if (preset === "CURRENT") {
      const y = now.getFullYear();
      setActiveYear(y);
      setSelectedMonthKeys([makeMonthKey(y, now.getMonth() + 1)]);
      return;
    }
    if (preset === "FULL_YEAR") {
      setSelectedMonthKeys(
        Array.from({ length: 12 }, (_, idx) => makeMonthKey(activeYear, idx + 1))
      );
      return;
    }
    const count = preset === "LAST_3" ? 3 : 6;
    const keys: string[] = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      keys.push(makeMonthKey(d.getFullYear(), d.getMonth() + 1));
    }
    setActiveYear(now.getFullYear());
    setSelectedMonthKeys(keys);
  };

  const handleOpenPdfReport = () => {
    const url = `/admin/financial-report-pdf?months=${encodeURIComponent(
      monthsQueryParam
    )}&currency=${currency}&lang=${lang}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(modalForm.totalAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setModalError(
        isEs ? "Ingresa un monto total válido mayor a 0." : "Enter a valid amount greater than 0."
      );
      return;
    }
    setModalSubmitting(true);
    setModalError(null);
    try {
      const res = await fetch("/api/finances/monthly-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...modalForm,
          totalAmount: num,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setModalError(json.error || "Error");
        return;
      }
      setModalOpen(false);
      setModalForm((prev) => ({
        ...prev,
        totalAmount: "",
        electronicInvoiceKey: "",
        description: "",
        onlyVatCredit: false,
      }));
      await fetchFinancialStatus(true);
    } catch {
      setModalError(isEs ? "Error de red al guardar gasto." : "Network error saving expense.");
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleConfirmDeleteTx = async () => {
    if (!deleteTxTarget) return;
    setDeletingTx(true);
    try {
      const res = await fetch(
        `/api/finances/monthly-status?id=${encodeURIComponent(deleteTxTarget.id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setDeleteTxTarget(null);
        await fetchFinancialStatus(true);
      }
    } catch (err) {
      console.error("Failed to delete expense:", err);
    } finally {
      setDeletingTx(false);
    }
  };

  const yearOptions = useMemo(() => {
    const curY = now.getFullYear();
    return [curY - 2, curY - 1, curY, curY + 1].map((y) => ({
      value: String(y),
      label: String(y),
    }));
  }, [now]);

  // Tax Comparator Bar Chart items (either selectedMonthsBreakdown if >= 2, else 12 months of activeYear)
  const taxComparisonChartItems: ComparisonBarItem[] = useMemo(() => {
    const breakdown = data?.selectedMonthsBreakdown || [];
    if (breakdown.length >= 2) {
      return breakdown.map((b) => ({
        key: b.monthKey,
        label: isEs
          ? `${SHORT_MONTHS_ES[b.month - 1]} ${String(b.year).slice(-2)}`
          : `${SHORT_MONTHS_EN[b.month - 1]} ${String(b.year).slice(-2)}`,
        firstValue: toDisplay(b.totalTaxesToPayGeneratedCRC),
        secondValue: toDisplay(b.totalPositiveTaxesInFavorCRC),
      }));
    }
    return (data?.distributableCashHistory || []).map((h, idx) => ({
      key: h.monthKey,
      label: isEs ? SHORT_MONTHS_ES[idx] : SHORT_MONTHS_EN[idx],
      firstValue: toDisplay(h.taxesToPayCRC || 0),
      secondValue: toDisplay(h.positiveTaxesCRC || 0),
    }));
  }, [data?.selectedMonthsBreakdown, data?.distributableCashHistory, isEs, toDisplay]);

  // Annual Cash & Cost Line Chart
  const annualLineData: LineChartDatum[] = useMemo(() => {
    return (data?.distributableCashHistory || []).map((h, idx) => ({
      key: h.monthKey,
      label: isEs ? SHORT_MONTHS_ES[idx] : SHORT_MONTHS_EN[idx],
      subLabel: `${isEs ? h.labelEs : h.labelEn} ${activeYear}`,
      primaryValue: Math.max(0, toDisplay(h.partnerDistributableCash)),
      secondaryValue: Math.max(0, toDisplay(h.totalCogsSubtotal)),
      tooltipPrimaryLabel: isEs ? "Efectivo Distribuible" : "Distributable Cash",
      tooltipSecondaryLabel: isEs ? "Costos y Gastos" : "Costs & Expenses",
    }));
  }, [data?.distributableCashHistory, isEs, activeYear, toDisplay]);

  if (loading && !data) {
    return <FinancialDashboardSkeleton />;
  }

  const m = data?.metrics;
  const tc = data?.taxComparator || {
    taxesToPay: {
      salesIvaPayableCRC: m?.incomeIvaTotal || 0,
      incomeTaxRentaCRC: m?.incomeTaxProvision || 0,
      totalTaxesGeneratedCRC: (m?.incomeIvaTotal || 0) + (m?.incomeTaxProvision || 0),
    },
    positiveTaxesInFavor: {
      shippingTaxInFavorCRC: m?.shippingTaxInFavorCRC || 0,
      productLocalTaxInFavorCRC: m?.productTaxInFavorCRC || 0,
      expensesIvaInFavorCRC: m?.manualExpensesIvaCRC || 0,
      totalPositiveTaxesCRC: m?.expenseIvaTotal || 0,
    },
    netBalance: {
      netIvaPayableCRC: m?.netIvaPayable || 0,
      ivaCreditCarryoverCRC: m?.taxCreditAmount || 0,
      totalNetTaxToPayHaciendaCRC: (m?.netIvaPayable || 0) + (m?.incomeTaxProvision || 0),
      nonHaciendaSavedTaxProfitCRC: 0,
    },
  };

  const breakdownRows = data?.selectedMonthsBreakdown || [];
  const shippingEntries = data?.shippingEntries || [];
  const transactions = data?.transactions || [];
  const ordersBreakdown = data?.ordersPartsBreakdown || [];

  return (
    <div className="space-y-5 zxz-stage-enter">
      {/* Top Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[#0F172A]">
            {isEs
              ? "Cierre Financiero Mensual y Comparador Fiscal"
              : "Monthly Financial Closure & Tax Comparator"}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {isEs
              ? "Selecciona uno o múltiples meses para auditar ingresos, costos reales, crédito fiscal de envíos (IVA 13%) y obligaciones tributarias."
              : "Select one or multiple months to audit revenue, real costs, 13% shipping VAT credits, and tax liabilities."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fetchFinancialStatus(true)}
            disabled={refreshing}
            className="zxz-btn-secondary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{isEs ? "Sincronizar" : "Sync"}</span>
          </button>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="zxz-btn-obsidian"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>{isEs ? "Registrar Gasto" : "Add Expense"}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenPdfReport}
            className="zxz-btn-primary"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isEs ? "Descargar PDF Fiscal" : "Download Tax PDF"}</span>
          </button>
        </div>
      </div>

      {/* Hacienda 15th Reminder Alert (only when close to 15th) */}
      {m?.isCloseTo15th && (
        <div className="p-3.5 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] flex items-center gap-3 text-xs text-[#92400E]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {isEs
              ? `Recordatorio Fiscal: Faltan ${Math.max(0, m.daysUntil15th)} días para la fecha límite de declaración D-104 (día 15 del mes).`
              : `Tax Reminder: ${Math.max(0, m.daysUntil15th)} days remaining until D-104 VAT filing deadline (15th of the month).`}
          </span>
        </div>
      )}

      {/* MULTI-MONTH SELECTOR CARD */}
      <div className="zxz-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
            <Calendar className="w-4 h-4 text-[#C02030]" />
            <span>
              {isEs
                ? `Periodo Seleccionado (${selectedMonthKeys.length} ${
                    selectedMonthKeys.length === 1 ? "mes" : "meses"
                  })`
                : `Selected Period (${selectedMonthKeys.length} ${
                    selectedMonthKeys.length === 1 ? "month" : "months"
                  })`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleApplyPreset("CURRENT")}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0] cursor-pointer"
            >
              {isEs ? "Este Mes" : "This Month"}
            </button>
            <button
              type="button"
              onClick={() => handleApplyPreset("LAST_3")}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0] cursor-pointer"
            >
              {isEs ? "Últimos 3M" : "Last 3M"}
            </button>
            <button
              type="button"
              onClick={() => handleApplyPreset("LAST_6")}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0] cursor-pointer"
            >
              {isEs ? "Últimos 6M" : "Last 6M"}
            </button>
            <button
              type="button"
              onClick={() => handleApplyPreset("FULL_YEAR")}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0] cursor-pointer"
            >
              {isEs ? `Todo ${activeYear}` : `All ${activeYear}`}
            </button>

            <BackdoorSelect
              size="sm"
              value={String(activeYear)}
              onChange={(val) => setActiveYear(Number(val))}
              options={yearOptions}
              className="w-24"
            />
          </div>
        </div>

        {/* 12 Interactive Multi-Select Month Pills */}
        <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
          {Array.from({ length: 12 }, (_, idx) => {
            const mNum = idx + 1;
            const key = makeMonthKey(activeYear, mNum);
            const isSelected = selectedMonthKeys.includes(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleToggleMonth(mNum)}
                className={`h-9 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  isSelected
                    ? "bg-[#0F172A] text-white border-[#0F172A] shadow-2xs"
                    : "bg-white text-[#334155] border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-[#CBD5E1]"
                }`}
              >
                {isEs ? SHORT_MONTHS_ES[idx] : SHORT_MONTHS_EN[idx]}
              </button>
            );
          })}
        </div>
      </div>

      {/* TOP 4 EXECUTIVE KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <MetalicKpiCard
          icon={TrendingUp}
          label={isEs ? "Ingresos Confirmados (Neto)" : "Confirmed Sales (Net)"}
          value={toDisplay(m?.totalSalesSubtotal || 0)}
          prefix={prefix}
          decimals={decimals}
          badgeText={`${ordersBreakdown.length} ${isEs ? "órdenes" : "orders"}`}
          badgeTone="info"
          subtitle={`${isEs ? "Facturación bruta:" : "Gross billed:"} ${fmtMoney(
            m?.grossIncomeWithVat || 0
          )}`}
        />

        <MetalicKpiCard
          icon={Truck}
          label={isEs ? "Costos Reales + Gastos" : "Real Costs + Expenses"}
          value={toDisplay(m?.totalCogsSubtotal || 0)}
          prefix={prefix}
          decimals={decimals}
          badgeText={
            (m?.shippingWeightLb || 0) > 0 ? `${m?.shippingWeightLb} lb` : undefined
          }
          badgeTone="neutral"
          subtitle={`${isEs ? "Piezas:" : "Parts:"} ${fmtMoney(
            m?.partsCostSubtotal || 0
          )} • ${isEs ? "Envío neto:" : "Net ship:"} ${fmtMoney(
            m?.realShippingNetCRC || 0
          )}`}
        />

        <MetalicKpiCard
          icon={Landmark}
          label={
            tc.netBalance.ivaCreditCarryoverCRC > 0 && tc.taxesToPay.incomeTaxRentaCRC === 0
              ? isEs
                ? "Saldo Fiscal a Favor"
                : "Net Tax Credit in Favor"
              : isEs
              ? "Neto a Pagar Hacienda"
              : "Net Due to Hacienda"
          }
          value={toDisplay(
            tc.netBalance.ivaCreditCarryoverCRC > 0 && tc.taxesToPay.incomeTaxRentaCRC === 0
              ? tc.netBalance.ivaCreditCarryoverCRC
              : tc.netBalance.totalNetTaxToPayHaciendaCRC
          )}
          prefix={prefix}
          decimals={decimals}
          badgeText={
            tc.positiveTaxesInFavor.totalPositiveTaxesCRC > 0
              ? `+${fmtMoney(tc.positiveTaxesInFavor.totalPositiveTaxesCRC)} ${
                  isEs ? "a favor" : "credit"
                }`
              : undefined
          }
          badgeTone={
            tc.positiveTaxesInFavor.totalPositiveTaxesCRC >= tc.taxesToPay.salesIvaPayableCRC
              ? "positive"
              : "warning"
          }
          subtitle={`IVA Neto: ${fmtMoney(
            tc.netBalance.netIvaPayableCRC
          )} • Renta: ${fmtMoney(tc.taxesToPay.incomeTaxRentaCRC)}`}
        />

        <MetalicKpiCard
          icon={Wallet}
          label={isEs ? "Efectivo Distribuible Neto" : "Net Distributable Cash"}
          value={toDisplay(m?.partnerDistributableCash || 0)}
          prefix={prefix}
          decimals={decimals}
          badgeText={
            (m?.totalSalesSubtotal || 0) > 0
              ? `${Math.round(
                  ((m?.partnerDistributableCash || 0) / (m?.totalSalesSubtotal || 1)) * 100
                )}%`
              : undefined
          }
          badgeTone={(m?.partnerDistributableCash || 0) >= 0 ? "positive" : "negative"}
          subtitle={
            isEs
              ? "Utilidad libre después de costos y provisión Renta"
              : "Free cash after real costs & income tax provision"
          }
          accentLeft
        />
      </div>

      {/* DEDICATED TAX COMPARATOR SECTION: TO PAY VS. POSITIVE TAXES IN FAVOR */}
      <div className="zxz-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A] flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#C02030]" />
              <span>
                {isEs
                  ? "Comparador de Impuestos: Por Pagar vs. Impuestos Positivos (A Favor)"
                  : "Tax Comparator: Taxes to Pay vs. Positive Taxes (In Favor)"}
              </span>
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {isEs
                ? "Integra automáticamente el IVA 13% incluido en los envíos reales registrados más las facturas de gastos frente al IVA cobrado y Renta."
                : "Automatically contrasts 13% VAT from registered real shipping costs + expense invoices against sales VAT and Income Tax."}
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenPdfReport}
            className="zxz-btn-secondary !min-h-9 !px-3 !text-xs shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isEs ? "Exportar Comparativo PDF" : "Export PDF Comparison"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left 6 cols: Detailed To-Pay vs Positive Breakdown Cards */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Taxes to Pay Box */}
              <div className="p-4 rounded-xl bg-[#FEF2F2]/60 border border-[#FECACA] space-y-2 text-xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#991B1B]">
                  {isEs ? "Impuestos por Pagar" : "Taxes to Pay"}
                </div>
                <div className="flex justify-between">
                  <span className="text-[#334155]">
                    {isEs ? "IVA Ventas Hacienda (13%):" : "Hacienda Sales VAT (13%):"}
                  </span>
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {fmtMoney(tc.taxesToPay.salesIvaPayableCRC)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#334155]">
                    {isEs ? "Provisión Renta (30%):" : "Income Tax (30%):"}
                  </span>
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {fmtMoney(tc.taxesToPay.incomeTaxRentaCRC)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#FECACA] flex justify-between font-bold text-[#991B1B]">
                  <span>{isEs ? "Total Generado:" : "Total Generated:"}</span>
                  <span className="font-mono">
                    {fmtMoney(tc.taxesToPay.totalTaxesGeneratedCRC)}
                  </span>
                </div>
              </div>

              {/* Positive Taxes in Favor Box */}
              <div className="p-4 rounded-xl bg-[#ECFDF5]/70 border border-[#A7F3D0] space-y-2 text-xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#065F46]">
                  {isEs ? "Impuestos Positivos (A Favor)" : "Positive Taxes (In Favor)"}
                </div>
                <div className="flex justify-between">
                  <span className="text-[#334155]">
                    {isEs ? "IVA Envíos Reales (13%):" : "Real Shipping VAT (13%):"}
                  </span>
                  <span className="font-mono font-bold text-[#065F46]">
                    +{fmtMoney(tc.positiveTaxesInFavor.shippingTaxInFavorCRC)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#334155]">
                    {isEs ? "IVA Facturas Gastos:" : "Expense Invoices VAT:"}
                  </span>
                  <span className="font-mono font-semibold text-[#065F46]">
                    +{fmtMoney(tc.positiveTaxesInFavor.expensesIvaInFavorCRC)}
                  </span>
                </div>
                {tc.positiveTaxesInFavor.productLocalTaxInFavorCRC > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#334155]">
                      {isEs ? "IVA Compras CR:" : "Local CR VAT:"}
                    </span>
                    <span className="font-mono font-semibold text-[#065F46]">
                      +{fmtMoney(tc.positiveTaxesInFavor.productLocalTaxInFavorCRC)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-[#A7F3D0] flex justify-between font-bold text-[#065F46]">
                  <span>{isEs ? "Total a Favor:" : "Total Credit:"}</span>
                  <span className="font-mono">
                    +{fmtMoney(tc.positiveTaxesInFavor.totalPositiveTaxesCRC)}
                  </span>
                </div>
              </div>
            </div>

            {/* Net Tax Summary Banner */}
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#334155] font-medium">
                  {tc.netBalance.ivaCreditCarryoverCRC > 0
                    ? isEs
                      ? "Crédito Neto de IVA a Favor (remanente):"
                      : "Remaining Positive VAT Carryover:"
                    : isEs
                    ? "IVA Neto por Pagar (descontando envíos y gastos):"
                    : "Net VAT Payable (after shipping & expense credits):"}
                </span>
                <span
                  className={`font-mono font-bold ${
                    tc.netBalance.ivaCreditCarryoverCRC > 0
                      ? "text-[#065F46]"
                      : "text-[#0F172A]"
                  }`}
                >
                  {tc.netBalance.ivaCreditCarryoverCRC > 0
                    ? `+${fmtMoney(tc.netBalance.ivaCreditCarryoverCRC)}`
                    : fmtMoney(tc.netBalance.netIvaPayableCRC)}
                </span>
              </div>

              <div className="pt-1.5 border-t border-[#E2E8F0] flex items-center justify-between font-bold text-sm text-[#0F172A]">
                <span>
                  {isEs
                    ? "Total Neto a Pagar (IVA Neto + Renta):"
                    : "Total Net Taxes Payable (Net VAT + Income Tax):"}
                </span>
                <span className="font-mono text-[#C02030]">
                  {fmtMoney(tc.netBalance.totalNetTaxToPayHaciendaCRC)}
                </span>
              </div>
            </div>
          </div>

          {/* Right 6 cols: Grouped Bar Chart comparing Taxes to Pay vs Positive Taxes */}
          <div className="lg:col-span-6 p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col justify-between">
            <div className="text-xs font-bold text-[#0F172A] mb-1">
              {breakdownRows.length >= 2
                ? isEs
                  ? "Comparativa Mensual (Meses Seleccionados)"
                  : "Monthly Tax Comparison (Selected Months)"
                : isEs
                ? `Comparativa Anual de Impuestos (${activeYear})`
                : `Annual Tax Comparison (${activeYear})`}
            </div>
            <MetalicGroupedBarChart
              items={taxComparisonChartItems}
              firstLabel={isEs ? "Por Pagar" : "To Pay"}
              secondLabel={isEs ? "A Favor (Positivo)" : "In Favor (Credit)"}
              firstColor="#C02030"
              secondColor="#059669"
              currencyPrefix={prefix}
            />
          </div>
        </div>
      </div>

      {/* 8 / 4 BUSINESS ANALYTICS SPLIT: CASH FLOW LINE CHART + COST STRUCTURE GAUGE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 zxz-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="mb-2">
            <h2 className="text-sm font-bold text-[#0F172A]">
              {isEs
                ? `Flujo de Efectivo Distribuible vs. Costos (${activeYear})`
                : `Distributable Cash Flow vs. Business Costs (${activeYear})`}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isEs
                ? "Tendencia mensual de utilidad libre frente a costos de piezas, envíos reales y gastos"
                : "Monthly trend of free distributable cash vs. parts, real shipping, and expenses"}
            </p>
          </div>
          <VertixLineChart
            data={annualLineData}
            primaryLegendLabel={isEs ? "Efectivo Distribuible" : "Distributable Cash"}
            secondaryLegendLabel={isEs ? "Costos + Envíos + Gastos" : "Costs + Shipping + Expenses"}
            currencyPrefix={prefix}
            animTriggerKey={`${activeYear}-${currency}`}
            heightClass="h-52"
          />
        </div>

        <div className="lg:col-span-4 zxz-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="mb-1">
            <h2 className="text-sm font-bold text-[#0F172A]">
              {isEs ? "Distribución de Costos e Impuestos" : "Business Costs & Taxes Split"}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isEs ? "Estructura del periodo seleccionado" : "Selected period cost structure"}
            </p>
          </div>
          <MetalicSemiDonutGauge
            centerLabel={isEs ? "Egresos + Imp." : "Costs + Taxes"}
            centerValue={toDisplay(
              (m?.partsCostSubtotal || 0) +
                (m?.realShippingNetCRC || 0) +
                (m?.manualExpensesSubtotal || 0) +
                tc.netBalance.totalNetTaxToPayHaciendaCRC
            )}
            currencyPrefix={prefix}
            decimals={decimals}
            segments={[
              {
                key: "parts",
                label: isEs ? "Costo Piezas" : "Parts Cost",
                value: toDisplay(m?.partsCostSubtotal || 0),
                color: "#0F172A",
              },
              {
                key: "ship",
                label: isEs ? "Envío Real Neto" : "Net Real Shipping",
                value: toDisplay(m?.realShippingNetCRC || 0),
                color: "#0284C7",
              },
              {
                key: "exp",
                label: isEs ? "Gastos Operativos" : "Manual Expenses",
                value: toDisplay(m?.manualExpensesSubtotal || 0),
                color: "#64748B",
              },
              {
                key: "tax",
                label: isEs ? "Impuestos Netos" : "Net Taxes Due",
                value: toDisplay(tc.netBalance.totalNetTaxToPayHaciendaCRC),
                color: "#C02030",
              },
            ]}
          />
        </div>
      </div>

      {/* MULTI-MONTH COMPARISON TABLE (Displayed whenever >= 2 months are selected) */}
      {breakdownRows.length >= 2 && (
        <div className="zxz-card overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E2E8F0]">
            <h2 className="text-sm font-bold text-[#0F172A]">
              {isEs
                ? "Resumen Comparativo de Meses Seleccionados"
                : "Selected Months Comparative Summary"}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold uppercase text-[#64748B]">
                  <th className="py-3 px-4">{isEs ? "Mes" : "Month"}</th>
                  <th className="py-3 px-4 text-right">{isEs ? "Ventas Netas" : "Net Sales"}</th>
                  <th className="py-3 px-4 text-right">{isEs ? "Costo Piezas" : "Parts Cost"}</th>
                  <th className="py-3 px-4 text-right">{isEs ? "Envío Real" : "Real Ship"}</th>
                  <th className="py-3 px-4 text-right">{isEs ? "IVA Envío (+)" : "Ship VAT (+)"}</th>
                  <th className="py-3 px-4 text-right">{isEs ? "Imp. Neto" : "Net Tax"}</th>
                  <th className="py-3 px-4 text-right">{isEs ? "Efectivo Neto" : "Net Cash"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                {breakdownRows.map((row) => (
                  <tr key={row.monthKey} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 font-sans font-semibold text-[#0F172A]">
                      {isEs ? row.labelEs : row.labelEn}
                    </td>
                    <td className="py-3 px-4 text-right">{fmtMoney(row.totalSalesSubtotal)}</td>
                    <td className="py-3 px-4 text-right">{fmtMoney(row.partsCostSubtotal)}</td>
                    <td className="py-3 px-4 text-right">{fmtMoney(row.realShippingGrossCRC)}</td>
                    <td className="py-3 px-4 text-right text-[#065F46] font-semibold">
                      +{fmtMoney(row.shippingTaxInFavorCRC)}
                    </td>
                    <td className="py-3 px-4 text-right text-[#991B1B]">
                      {fmtMoney(row.totalNetTaxToPayHaciendaCRC)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-[#0F172A]">
                      {fmtMoney(row.partnerDistributableCash)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* EDITORIAL DETAIL TABS: SHIPPING CREDITS | CONFIRMED ORDERS | EXPENSE INVOICES */}
      <div className="zxz-card overflow-hidden">
        <div className="px-4 sm:px-5 pt-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC]">
          <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setDetailTab("SHIPPING")}
              className={`pb-3 text-xs font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                detailTab === "SHIPPING"
                  ? "border-[#C02030] text-[#0F172A]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {isEs
                  ? `Envíos Reales e IVA a Favor (${shippingEntries.length})`
                  : `Real Shipping & VAT Credits (${shippingEntries.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDetailTab("ORDERS")}
              className={`pb-3 text-xs font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                detailTab === "ORDERS"
                  ? "border-[#C02030] text-[#0F172A]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>
                {isEs
                  ? `Órdenes Confirmadas (${ordersBreakdown.length})`
                  : `Confirmed Orders (${ordersBreakdown.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDetailTab("EXPENSES")}
              className={`pb-3 text-xs font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                detailTab === "EXPENSES"
                  ? "border-[#C02030] text-[#0F172A]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>
                {isEs
                  ? `Facturas de Gastos (${transactions.length})`
                  : `Expense Invoices (${transactions.length})`}
              </span>
            </button>
          </div>
        </div>

        {/* TAB 1: REAL SHIPPING & TAX CREDITS */}
        {detailTab === "SHIPPING" && (
          <div className="overflow-x-auto">
            {shippingEntries.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                {isEs
                  ? "No hay envíos reales registrados en los meses seleccionados. Regístralos en la pantalla 'Costo Real de Órdenes'."
                  : "No real shipments registered in the selected months. Register them in the 'Orders Real Cost' screen."}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-white border-b border-[#E2E8F0] text-[11px] font-semibold uppercase text-[#64748B]">
                    <th className="py-3 px-4">{isEs ? "Fecha Pago" : "Paid Date"}</th>
                    <th className="py-3 px-4">{isEs ? "Orden" : "Order"}</th>
                    <th className="py-3 px-4">{isEs ? "Courier / Referencia" : "Courier / Ref"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Peso (lb)" : "Weight"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Total Envío" : "Gross Ship"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Neto (sin IVA)" : "Net Cost"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "IVA 13% a Favor" : "13% VAT Credit"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                  {shippingEntries.map((se) => (
                    <tr key={se.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        {new Date(se.paidAt).toLocaleDateString(isEs ? "es-CR" : "en-US")}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#0F172A]">#{se.orderNumber}</td>
                      <td className="py-3 px-4 font-sans text-[#334155]">
                        {se.supplierName || "Courier"}
                        {se.invoiceOrTrackingRef ? ` • ${se.invoiceOrTrackingRef}` : ""}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {se.weightLb ? `${se.weightLb} lb` : "—"}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-[#0F172A]">
                        {fmtMoney(se.amountCRC)}
                      </td>
                      <td className="py-3 px-4 text-right text-[#64748B]">
                        {fmtMoney(se.netCostExclTaxCRC)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#065F46]">
                        +{fmtMoney(se.taxInFavorCRC)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* TAB 2: CONFIRMED ORDERS BREAKDOWN */}
        {detailTab === "ORDERS" && (
          <div className="overflow-x-auto">
            {ordersBreakdown.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                {isEs
                  ? "No hay órdenes con pago confirmado en los meses seleccionados."
                  : "No confirmed paid orders in the selected months."}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-white border-b border-[#E2E8F0] text-[11px] font-semibold uppercase text-[#64748B]">
                    <th className="py-3 px-4">{isEs ? "Orden" : "Order"}</th>
                    <th className="py-3 px-4">{isEs ? "Cliente" : "Customer"}</th>
                    <th className="py-3 px-4">{isEs ? "Hacienda" : "Hacienda"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Venta Neta" : "Net Sale"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Costo Piezas" : "Parts Cost"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Utilidad" : "Profit"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                  {ordersBreakdown.map((ord, idx) => (
                    <tr key={`${ord.orderId}-${idx}`} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-bold text-[#0F172A]">#{ord.orderNumber}</td>
                      <td className="py-3 px-4 font-sans text-[#334155] max-w-[200px] truncate">
                        {ord.customerName}
                      </td>
                      <td className="py-3 px-4 font-sans">
                        {ord.haciendaRegistered ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                            Hacienda
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
                            {isEs ? "Exenta (100% Gan.)" : "Exempt"}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">{fmtMoney(ord.partsSaleSubtotalCRC)}</td>
                      <td className="py-3 px-4 text-right">
                        <span>{fmtMoney(ord.partsCostCRC)}</span>
                        {ord.isRealRegisteredCost && (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-sans font-bold bg-[#ECFDF5] text-[#065F46]">
                            REAL
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#065F46]">
                        {fmtMoney(ord.profitCRC)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* TAB 3: MANUAL EXPENSE INVOICES */}
        {detailTab === "EXPENSES" && (
          <div className="overflow-x-auto">
            {transactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                {isEs
                  ? "No hay facturas de gastos registradas en este periodo."
                  : "No manual expense invoices registered in this period."}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-white border-b border-[#E2E8F0] text-[11px] font-semibold uppercase text-[#64748B]">
                    <th className="py-3 px-4">{isEs ? "Fecha" : "Date"}</th>
                    <th className="py-3 px-4">{isEs ? "Descripción" : "Description"}</th>
                    <th className="py-3 px-4">{isEs ? "Responsable" : "By"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Total" : "Total"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "IVA a Favor" : "VAT Credit"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Acción" : "Action"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        {new Date(tx.date).toLocaleDateString(isEs ? "es-CR" : "en-US")}
                      </td>
                      <td className="py-3 px-4 font-sans text-[#0F172A]">
                        <span className="font-semibold block">
                          {tx.description ||
                            (tx.type === "EXPENSE_LOGISTICS"
                              ? isEs
                                ? "Gasto Logístico"
                                : "Logistics Expense"
                              : isEs
                              ? "Gasto Operativo"
                              : "Operational Expense")}
                        </span>
                        {tx.onlyVatCredit && (
                          <span className="text-[10px] text-[#0284C7] font-semibold">
                            {isEs
                              ? "Solo crédito IVA (no resta utilidad)"
                              : "VAT credit only (not deducted from profit)"}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-sans text-[#64748B]">
                        {tx.incurredBy || "Master"}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">
                        {fmtMoney(tx.totalAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#065F46]">
                        +{fmtMoney(tx.ivaAmount)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteTxTarget(tx)}
                          className="w-8 h-8 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-red-100 text-[#991B1B] inline-flex items-center justify-center transition cursor-pointer"
                          aria-label={isEs ? "Eliminar" : "Delete"}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* ADD EXPENSE INVOICE MODAL */}
      <BackdoorModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={isEs ? "Registrar Factura de Gasto" : "Register Expense Invoice"}
        subtitle={
          isEs
            ? "Calcula automáticamente el 13% de IVA a favor para el comparador fiscal."
            : "Automatically extracts 13% positive VAT credit for the tax comparator."
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="zxz-btn-secondary w-full sm:w-auto"
            >
              {isEs ? "Cancelar" : "Cancel"}
            </button>
            <button
              type="submit"
              form="zxz-add-expense-form"
              disabled={modalSubmitting}
              className="zxz-btn-primary w-full sm:w-auto"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {modalSubmitting
                  ? isEs
                    ? "Guardando..."
                    : "Saving..."
                  : isEs
                  ? "Guardar Gasto"
                  : "Save Expense"}
              </span>
            </button>
          </>
        }
      >
        <form id="zxz-add-expense-form" onSubmit={handleCreateExpense} className="space-y-3.5">
          {modalError && (
            <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-medium">
              {modalError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="zxz-label">{isEs ? "Categoría:" : "Category:"}</label>
              <BackdoorSelect
                value={modalForm.type}
                onChange={(v) =>
                  setModalForm((prev) => ({
                    ...prev,
                    type: v as "EXPENSE_LOGISTICS" | "EXPENSE_OPERATIONAL",
                  }))
                }
                className="w-full"
                options={[
                  {
                    value: "EXPENSE_LOGISTICS",
                    label: isEs ? "Logística / Combustible" : "Logistics / Fuel",
                  },
                  {
                    value: "EXPENSE_OPERATIONAL",
                    label: isEs ? "Operativo / Taller" : "Operational / Workshop",
                  },
                ]}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="zxz-label !mb-0">
                  {modalForm.currency === "USD"
                    ? isEs
                      ? "Monto Total con IVA ($ USD):"
                      : "Total Amount incl. VAT ($ USD):"
                    : isEs
                    ? "Monto Total con IVA (₡):"
                    : "Total Amount incl. VAT (₡):"}
                </label>
                <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setModalForm((prev) => ({ ...prev, currency: "CRC" }))}
                    className={`px-2 py-0.5 rounded-md cursor-pointer ${
                      modalForm.currency === "CRC"
                        ? "bg-[#0F172A] text-white"
                        : "text-[#64748B]"
                    }`}
                  >
                    ₡ CRC
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalForm((prev) => ({ ...prev, currency: "USD" }))}
                    className={`px-2 py-0.5 rounded-md cursor-pointer ${
                      modalForm.currency === "USD"
                        ? "bg-[#0F172A] text-white"
                        : "text-[#64748B]"
                    }`}
                  >
                    $ USD
                  </button>
                </div>
              </div>
              <input
                type="number"
                min="0.01"
                step={modalForm.currency === "USD" ? "0.01" : "1"}
                value={modalForm.totalAmount}
                onChange={(e) =>
                  setModalForm((prev) => ({ ...prev, totalAmount: e.target.value }))
                }
                placeholder={modalForm.currency === "USD" ? "ej. 85.00" : "ej. 45000"}
                className="zxz-input font-mono"
              />
              {modalForm.currency === "USD" && (
                <span className="text-[10px] font-mono text-[#0284C7] font-semibold block mt-1">
                  {modalDateRate?.loading
                    ? isEs
                      ? "Consultando T.C. de esa fecha..."
                      : "Fetching date rate..."
                    : `T.C. (${modalForm.date}): ₡${effectiveExpenseRate.toFixed(2)}/$ • ≈ ₡${Math.round(
                        (parseFloat(modalForm.totalAmount) || 0) * effectiveExpenseRate
                      ).toLocaleString("en-US")}`}
                </span>
              )}
            </div>

            <div>
              <label className="zxz-label">{isEs ? "Fecha Factura:" : "Invoice Date:"}</label>
              <input
                type="date"
                value={modalForm.date}
                onChange={(e) => setModalForm((prev) => ({ ...prev, date: e.target.value }))}
                className="zxz-input"
              />
            </div>

            <div>
              <label className="zxz-label">{isEs ? "Registrado por:" : "Incurred by:"}</label>
              <input
                type="text"
                value={modalForm.incurredBy}
                onChange={(e) =>
                  setModalForm((prev) => ({ ...prev, incurredBy: e.target.value }))
                }
                className="zxz-input"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="zxz-label">
                {isEs ? "Descripción del gasto:" : "Expense description:"}
              </label>
              <input
                type="text"
                value={modalForm.description}
                onChange={(e) =>
                  setModalForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder={
                  isEs
                    ? "Ej. Insumos de taller, electricidad, herramientas..."
                    : "E.g. Workshop supplies, electricity, tools..."
                }
                className="zxz-input"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="zxz-label">
                {isEs
                  ? "Clave Factura Electrónica Hacienda (opcional):"
                  : "Electronic Invoice Key (optional):"}
              </label>
              <input
                type="text"
                value={modalForm.electronicInvoiceKey}
                onChange={(e) =>
                  setModalForm((prev) => ({
                    ...prev,
                    electronicInvoiceKey: e.target.value,
                  }))
                }
                placeholder="506..."
                className="zxz-input font-mono"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={modalForm.onlyVatCredit}
              onChange={(e) =>
                setModalForm((prev) => ({ ...prev, onlyVatCredit: e.target.checked }))
              }
              className="mt-0.5 rounded border-[#CBD5E1] text-[#C02030]"
            />
            <div>
              <span className="font-semibold text-[#0F172A] block">
                {isEs
                  ? "Solo usar para Crédito Fiscal de IVA (13%)"
                  : "Use for 13% VAT Tax Credit Only"}
              </span>
              <span className="text-[11px] text-[#64748B]">
                {isEs
                  ? "Suma el 13% a impuestos positivos a favor sin descontarlo de la ganancia distribuible."
                  : "Adds 13% to positive tax credits without deducting from distributable cash."}
              </span>
            </div>
          </label>
        </form>
      </BackdoorModal>

      {/* DELETE EXPENSE CONFIRM DIALOG */}
      <BackdoorConfirmDialog
        isOpen={Boolean(deleteTxTarget)}
        onClose={() => setDeleteTxTarget(null)}
        onConfirm={handleConfirmDeleteTx}
        loading={deletingTx}
        title={isEs ? "Eliminar Factura de Gasto" : "Delete Expense Invoice"}
        description={
          isEs
            ? "¿Confirmas eliminar esta factura de gasto? Se actualizarán los costos y el comparador de impuestos."
            : "Confirm deleting this expense invoice? Costs and the tax comparator will update immediately."
        }
        confirmLabel={isEs ? "Eliminar" : "Delete"}
        cancelLabel={isEs ? "Cancelar" : "Cancel"}
      />
    </div>
  );
}
