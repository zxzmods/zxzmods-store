"use client";

import React, { useState, useMemo } from "react";
import {
  Search,
  TrendingUp,
  Wallet,
  Truck,
  ShoppingBag,
  Layers,
  Plus,
  AlertTriangle,
  Calendar,
  ArrowRight,
  Users,
  Car,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import {
  AnimatedStatNumber,
  VertixLineChart,
  MetalicSemiDonutGauge,
  type LineChartDatum,
} from "./BackdoorAnimatedPrimitives";
import {
  MetalicKpiCard,
  BackdoorSelect,
} from "./BackdoorDesignPrimitives";
import type { TimeBucketStat } from "@/app/api/sys/analytics/route";

export interface AnalyticsPayload {
  exchangeRate: number;
  profitAlertProducts?: Array<{
    id: string;
    sku: string;
    slug: string;
    nameEs: string;
    nameEn: string;
    priceCRC?: number;
    lockedTPriceCRC?: number;
    effectiveProfitCRC: number;
    profitLossPercent: number;
    suggestedTPriceCRC: number;
    hasProfitAlert?: boolean;
  }>;
  kpis: {
    grossOrdersIncomeCRC: number;
    ordersProfitCRC: number;
    totalPartsCostCRC: number;
    totalRealProductCostCRC?: number;
    totalRealShippingCostCRC?: number;
    totalShippingTaxInFavorCRC?: number;
    grossServiceIncomeCRC: number;
    grossInstallationIncomeCRC: number;
    totalProfitCRC: number;
    totalConsolidatedGrossCRC: number;
    totalTaxCRC: number;
    totalDiscountCRC: number;
    averageOrderValueCRC: number;
    profitMarginPercent: number;
    monthGrowthPercent: number;
    ordersInProgressCount: number;
    ordersCompletedCount: number;
    ordersPendingPaymentCount: number;
    ordersCancelledCount: number;
    totalOrdersCount: number;
    scheduledServicesCount: number;
    electronicInvoicesCount: number;
    totalUnitsSold: number;
    usersCount: number;
    vehiclesCount: number;
    activeProductsCount: number;
    activeCombosCount: number;
    packagesCount: number;
    profitAlertCount?: number;
  };
  statusDistribution: Record<string, number>;
  serviceTypeDistribution: Record<string, { count: number; revenueCRC: number }>;
  series: {
    months: TimeBucketStat[];
    days: TimeBucketStat[];
    hours: TimeBucketStat[];
  };
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    status: string;
    serviceType: string;
    grossOrdersCRC: number;
    ordersProfitCRC: number;
    grossServiceCRC: number;
    grossInstallationCRC: number;
    totalGrossCRC: number;
    totalProfitCRC: number;
    itemsCount: number;
    firstItemTitle: string;
    createdAt: string;
    updatedAt: string;
    isInstallationPaymentConfirmed: boolean;
  }>;
  recentAuditLogs: any[];
}

type TimeframeOption = "months" | "days" | "hours";
type StatChartOption =
  | "profit_vs_gross"
  | "parts_vs_profit"
  | "gross_orders"
  | "shipping_vs_tax";

interface BackdoorOverviewTabProps {
  analytics: AnalyticsPayload | null;
  loading: boolean;
  currency: "CRC" | "USD";
  onToggleCurrency: () => void;
  onNavigateTab: (tab: any) => void;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="zxz-skeleton h-7 w-48" />
        <div className="flex gap-2">
          <div className="zxz-skeleton h-10 w-32 rounded-xl" />
          <div className="zxz-skeleton h-10 w-40 rounded-xl" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="zxz-card p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="zxz-skeleton w-9 h-9 rounded-xl" />
              <div className="space-y-2 flex-1">
                <div className="zxz-skeleton h-3.5 w-24" />
                <div className="zxz-skeleton h-6 w-32" />
              </div>
            </div>
            <div className="zxz-skeleton h-8 w-full rounded-lg" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 zxz-card p-5 space-y-4">
          <div className="zxz-skeleton h-6 w-52" />
          <div className="zxz-skeleton h-56 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-4 zxz-card p-5 space-y-4">
          <div className="zxz-skeleton h-6 w-40" />
          <div className="zxz-skeleton h-56 w-full rounded-xl" />
        </div>
      </div>

      <div className="zxz-card p-5 space-y-3">
        <div className="zxz-skeleton h-10 w-full rounded-xl" />
        {[0, 1, 2, 3].map((r) => (
          <div key={r} className="zxz-skeleton h-12 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

function getOrderStatusMeta(status: string, isEs: boolean) {
  const s = String(status || "").toUpperCase();
  if (s === "COMPLETED" || s === "DELIVERED") {
    return {
      label: isEs ? "Completado" : "Completed",
      cls: "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]",
    };
  }
  if (s === "COTIZACION") {
    return {
      label: isEs ? "Cotización" : "Quotation",
      cls: "bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]",
    };
  }
  if (s.includes("REJECT") || s === "CANCELLED") {
    return {
      label: isEs ? "Rechazado" : "Rejected",
      cls: "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
    };
  }
  if (s.includes("CONFIRM") || s.includes("PAYMENT")) {
    return {
      label: isEs ? "Por Validar" : "Pending Review",
      cls: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
    };
  }
  return {
    label: isEs ? "En Proceso" : "In Progress",
    cls: "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]",
  };
}

export function BackdoorOverviewTab({
  analytics,
  loading,
  currency,
  onNavigateTab,
}: BackdoorOverviewTabProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [timeframe, setTimeframe] = useState<TimeframeOption>("months");
  const [chartMetric, setChartMetric] = useState<StatChartOption>("profit_vs_gross");
  const [activitySearch, setActivitySearch] = useState("");
  const [activityStatusFilter, setActivityStatusFilter] = useState<string>("ALL");

  const rate = analytics?.exchangeRate || 455.21;
  const isUSD = currency === "USD";
  const prefix = isUSD ? "$" : "₡";
  const decimals = isUSD ? 2 : 0;

  const convertVal = (crc: number): number => {
    if (!isUSD) return Math.round(crc || 0);
    return Number(((crc || 0) / rate).toFixed(2));
  };

  const fmtMoney = (crc: number): string => {
    const val = convertVal(crc);
    return `${prefix}${val.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  };

  const kpis = analytics?.kpis;

  const chartConfig = useMemo(() => {
    const rawSeries = analytics?.series?.[timeframe] || [];
    let sliced = rawSeries;
    if (timeframe === "months") {
      sliced = rawSeries;
    } else if (timeframe === "days") {
      sliced = rawSeries.slice(-10);
    } else {
      const activeHours = rawSeries.filter(
        (h, i) => h.totalGrossCRC > 0 || h.ordersCount > 0 || (i >= 8 && i <= 22 && i % 2 === 0)
      );
      sliced = activeHours.slice(0, 9);
    }

    let primaryLegend = isEs ? "Ingresos Confirmados" : "Confirmed Revenue";
    let secondaryLegend = isEs ? "Ganancia Neta" : "Net Profit";
    let headlineCRC = kpis?.totalConsolidatedGrossCRC || 0;

    const data: LineChartDatum[] = sliced.map((b) => {
      const label = isEs ? b.labelEs : b.labelEn;
      if (chartMetric === "parts_vs_profit") {
        primaryLegend = isEs ? "Ganancia Órdenes" : "Orders Profit";
        secondaryLegend = isEs ? "Costo Piezas" : "Parts Cost";
        headlineCRC = kpis?.ordersProfitCRC || 0;
        return {
          key: b.key,
          label,
          subLabel: b.subLabel,
          primaryValue: convertVal(b.ordersProfitCRC),
          secondaryValue: convertVal(b.partsCostCRC),
          tooltipPrimaryLabel: primaryLegend,
          tooltipSecondaryLabel: secondaryLegend,
        };
      }
      if (chartMetric === "gross_orders") {
        primaryLegend = isEs ? "Ventas Repuestos" : "Parts Sales";
        secondaryLegend = isEs ? "Instalación + Servicios" : "Install + Services";
        headlineCRC = kpis?.grossOrdersIncomeCRC || 0;
        return {
          key: b.key,
          label,
          subLabel: b.subLabel,
          primaryValue: convertVal(b.grossOrdersCRC),
          secondaryValue: convertVal(b.grossInstallationCRC + b.grossServiceCRC),
          tooltipPrimaryLabel: primaryLegend,
          tooltipSecondaryLabel: secondaryLegend,
        };
      }
      if (chartMetric === "shipping_vs_tax") {
        primaryLegend = isEs ? "Envío Real Pagado" : "Real Shipping Paid";
        secondaryLegend = isEs ? "IVA 13% a Favor" : "13% VAT Credit";
        headlineCRC = kpis?.totalRealShippingCostCRC || 0;
        return {
          key: b.key,
          label,
          subLabel: b.subLabel,
          primaryValue: convertVal(b.realShippingCostCRC || 0),
          secondaryValue: convertVal(b.shippingTaxInFavorCRC || 0),
          tooltipPrimaryLabel: primaryLegend,
          tooltipSecondaryLabel: secondaryLegend,
        };
      }
      return {
        key: b.key,
        label,
        subLabel: b.subLabel,
        primaryValue: convertVal(b.totalGrossCRC),
        secondaryValue: convertVal(b.totalProfitCRC),
        tooltipPrimaryLabel: primaryLegend,
        tooltipSecondaryLabel: secondaryLegend,
      };
    });

    return { data, primaryLegend, secondaryLegend, headlineCRC };
  }, [analytics?.series, timeframe, chartMetric, isEs, kpis, currency, rate]);

  const filteredRecentOrders = useMemo(() => {
    const list = analytics?.recentOrders || [];
    const q = activitySearch.trim().toLowerCase();
    return list.filter((ord) => {
      const s = String(ord.status || "").toUpperCase();
      if (activityStatusFilter === "COMPLETED" && s !== "COMPLETED" && s !== "DELIVERED") {
        return false;
      }
      if (
        activityStatusFilter === "ACTIVE" &&
        (s === "COMPLETED" || s === "DELIVERED" || s === "COTIZACION" || s === "CANCELLED")
      ) {
        return false;
      }
      if (activityStatusFilter === "COTIZACION" && s !== "COTIZACION") {
        return false;
      }
      if (!q) return true;
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ord.customerName.toLowerCase().includes(q) ||
        ord.customerEmail.toLowerCase().includes(q) ||
        ord.firstItemTitle.toLowerCase().includes(q)
      );
    });
  }, [analytics?.recentOrders, activitySearch, activityStatusFilter]);

  if (loading && !analytics) {
    return <OverviewSkeleton />;
  }

  const profitAlertsCount = analytics?.profitAlertProducts?.length || 0;

  return (
    <div className="space-y-5 zxz-stage-enter">
      {/* Page Title & Quick Toolbar (Matches Metalic Dashboard Header) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[#0F172A]">
            {isEs ? "Resumen Ejecutivo" : "Executive Dashboard"}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {isEs
              ? `Tipo de cambio BCCR activo: ₡${rate} • ${
                  kpis?.activeProductsCount || 0
                } productos y ${kpis?.activeCombosCount || 0} combos en catálogo`
              : `Active BCCR rate: ₡${rate} • ${kpis?.activeProductsCount || 0} products & ${
                  kpis?.activeCombosCount || 0
                } combos`}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <BackdoorSelect
            value={timeframe}
            onChange={(v) => setTimeframe(v as TimeframeOption)}
            className="w-full sm:w-40"
            options={[
              { value: "months", label: isEs ? "Vista Mensual" : "Monthly View" },
              { value: "days", label: isEs ? "Últimos 14 Días" : "Last 14 Days" },
              { value: "hours", label: isEs ? "Por Horas Hoy" : "Hourly View" },
            ]}
          />

          <button
            type="button"
            onClick={() => onNavigateTab("create_order")}
            className="zxz-btn-primary w-full sm:w-auto"
          >
            <Plus className="w-4 h-4" />
            <span>{isEs ? "Nueva Cotización" : "New Quotation"}</span>
          </button>
        </div>
      </div>

      {/* Profit Drop Alert Strip (Only if real DB products lost >= 15% margin due to USD rate) */}
      {profitAlertsCount > 0 && (
        <div className="p-3.5 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2.5 text-[#92400E]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>
                {profitAlertsCount}{" "}
                {isEs ? "productos con alerta de margen" : "products with margin alert"}:
              </strong>{" "}
              {isEs
                ? "la variación del dólar redujo su ganancia inicial en ≥ 15%."
                : "exchange rate movement reduced initial profit by ≥ 15%."}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab("catalog")}
            className="inline-flex items-center gap-1 font-bold text-[#92400E] hover:underline shrink-0 cursor-pointer"
          >
            <span>{isEs ? "Revisar en Catálogo" : "Review in Catalog"}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TOP 4 METALIC KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <MetalicKpiCard
          icon={ShoppingBag}
          label={isEs ? "Ingresos Confirmados" : "Confirmed Revenue"}
          value={convertVal(kpis?.totalConsolidatedGrossCRC || 0)}
          prefix={prefix}
          decimals={decimals}
          badgeText={`${(kpis?.monthGrowthPercent || 0) >= 0 ? "+" : ""}${
            kpis?.monthGrowthPercent || 0
          }%`}
          badgeTone={(kpis?.monthGrowthPercent || 0) >= 0 ? "positive" : "negative"}
          actionLabel={isEs ? "Ver Estadísticas" : "See Details"}
          onAction={() => onNavigateTab("analytics")}
        />

        <MetalicKpiCard
          icon={Wallet}
          label={isEs ? "Ganancia Neta Real" : "Real Net Profit"}
          value={convertVal(kpis?.totalProfitCRC || 0)}
          prefix={prefix}
          decimals={decimals}
          badgeText={`${kpis?.profitMarginPercent || 0}%`}
          badgeTone="positive"
          actionLabel={isEs ? "Cierre Financiero" : "Financial Closure"}
          onAction={() => onNavigateTab("financial_dashboard")}
          accentLeft
        />

        <MetalicKpiCard
          icon={Layers}
          label={isEs ? "Órdenes Activas" : "Active Orders"}
          value={kpis?.ordersInProgressCount || 0}
          badgeText={`${kpis?.ordersCompletedCount || 0} ${
            isEs ? "completadas" : "done"
          }`}
          badgeTone="info"
          actionLabel={isEs ? "Gestionar Pedidos" : "Manage Orders"}
          onAction={() => onNavigateTab("orders")}
        />

        <MetalicKpiCard
          icon={Truck}
          label={isEs ? "IVA a Favor por Envíos" : "Shipping VAT in Favor"}
          value={convertVal(kpis?.totalShippingTaxInFavorCRC || 0)}
          prefix={prefix}
          decimals={decimals}
          badgeText={
            (kpis?.totalRealShippingCostCRC || 0) > 0
              ? `${isEs ? "Env:" : "Ship:"} ${fmtMoney(kpis?.totalRealShippingCostCRC || 0)}`
              : "13% IVA"
          }
          badgeTone="positive"
          actionLabel={isEs ? "Costo Real Órdenes" : "Orders Real Cost"}
          onAction={() => onNavigateTab("orders_real_cost")}
        />
      </div>

      {/* 8 / 4 ANALYTICS SPLIT: REVENUE REPORT LINE CHART + REVENUE BY SOURCE SEMI-DONUT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 zxz-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">
                {isEs ? "Reporte de Ingresos y Rendimiento" : "Revenue & Performance Report"}
              </h2>
              <div className="flex items-baseline gap-2 mt-1">
                <AnimatedStatNumber
                  value={convertVal(chartConfig.headlineCRC)}
                  prefix={prefix}
                  decimals={decimals}
                  className="text-xl sm:text-2xl font-bold text-[#0F172A]"
                />
                <span className="text-xs font-medium text-[#065F46]">
                  {(kpis?.monthGrowthPercent || 0) >= 0 ? "+" : ""}
                  {kpis?.monthGrowthPercent || 0}%{" "}
                  <span className="text-[#64748B]">
                    {isEs ? "vs mes anterior" : "vs last month"}
                  </span>
                </span>
              </div>
            </div>

            <BackdoorSelect
              size="sm"
              value={chartMetric}
              onChange={(v) => setChartMetric(v as StatChartOption)}
              className="w-full sm:w-52"
              options={[
                {
                  value: "profit_vs_gross",
                  label: isEs ? "Ingresos vs. Ganancia" : "Revenue vs. Profit",
                },
                {
                  value: "parts_vs_profit",
                  label: isEs ? "Ganancia vs. Costo Piezas" : "Profit vs. Parts Cost",
                },
                {
                  value: "gross_orders",
                  label: isEs ? "Repuestos vs. Taller" : "Parts vs. Workshop",
                },
                {
                  value: "shipping_vs_tax",
                  label: isEs ? "Envíos Reales vs. IVA (+)" : "Real Shipping vs. VAT",
                },
              ]}
            />
          </div>

          <VertixLineChart
            data={chartConfig.data}
            primaryLegendLabel={chartConfig.primaryLegend}
            secondaryLegendLabel={chartConfig.secondaryLegend}
            currencyPrefix={prefix}
            animTriggerKey={`${timeframe}-${chartMetric}-${currency}`}
            heightClass="h-52"
          />
        </div>

        <div className="lg:col-span-4 zxz-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">
                {isEs ? "Ingresos por Fuente" : "Revenue by Source"}
              </h2>
              <p className="text-xs text-[#64748B]">
                {isEs ? "Participación confirmada" : "Confirmed revenue share"}
              </p>
            </div>
          </div>

          <MetalicSemiDonutGauge
            centerLabel={isEs ? "Total Confirmado" : "Total Confirmed"}
            centerValue={convertVal(kpis?.totalConsolidatedGrossCRC || 0)}
            currencyPrefix={prefix}
            decimals={decimals}
            segments={[
              {
                key: "parts",
                label: isEs ? "Repuestos y Combos" : "Parts & Combos",
                value: convertVal(kpis?.grossOrdersIncomeCRC || 0),
                color: "#C02030",
              },
              {
                key: "install",
                label: isEs ? "Instalación Taller" : "Workshop Install",
                value: convertVal(kpis?.grossInstallationIncomeCRC || 0),
                color: "#0284C7",
              },
              {
                key: "service",
                label: isEs ? "Transporte y Pick-Up" : "Transport & Pick-Up",
                value: convertVal(kpis?.grossServiceIncomeCRC || 0),
                color: "#059669",
              },
            ]}
          />
        </div>
      </div>

      {/* QUICK ACCESS SECONDARY STATS STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab("services_agenda")}
          className="zxz-card p-3.5 text-left hover:border-[#94A3B8] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="text-[11px] text-[#64748B] block">
              {isEs ? "Citas Programadas" : "Scheduled Services"}
            </span>
            <span className="text-base font-mono font-bold text-[#0F172A]">
              {kpis?.scheduledServicesCount || 0}
            </span>
          </div>
          <Calendar className="w-4 h-4 text-[#64748B]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("vehicles")}
          className="zxz-card p-3.5 text-left hover:border-[#94A3B8] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="text-[11px] text-[#64748B] block">
              {isEs ? "Vehículos en Garaje" : "Garage Vehicles"}
            </span>
            <span className="text-base font-mono font-bold text-[#0F172A]">
              {kpis?.vehiclesCount || 0}
            </span>
          </div>
          <Car className="w-4 h-4 text-[#64748B]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("products_analysis")}
          className="zxz-card p-3.5 text-left hover:border-[#94A3B8] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="text-[11px] text-[#64748B] block">
              {isEs ? "Unidades Vendidas" : "Units Sold"}
            </span>
            <span className="text-base font-mono font-bold text-[#0F172A]">
              {kpis?.totalUnitsSold || 0}
            </span>
          </div>
          <TrendingUp className="w-4 h-4 text-[#64748B]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("user_bans")}
          className="zxz-card p-3.5 text-left hover:border-[#94A3B8] transition flex items-center justify-between cursor-pointer"
        >
          <div>
            <span className="text-[11px] text-[#64748B] block">
              {isEs ? "Clientes Registrados" : "Registered Clients"}
            </span>
            <span className="text-base font-mono font-bold text-[#0F172A]">
              {kpis?.usersCount || 0}
            </span>
          </div>
          <Users className="w-4 h-4 text-[#64748B]" />
        </button>
      </div>

      {/* RECENT ORDERS TABLE (METALIC LIST STYLE + MOBILE CARDS) */}
      <div className="zxz-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A]">
              {isEs ? "Actividad Reciente de Órdenes" : "Recent Orders Activity"}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isEs
                ? "Últimos pedidos y cotizaciones registrados en plataforma"
                : "Latest orders and quotations registered on the platform"}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative sm:w-60">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={activitySearch}
                onChange={(e) => setActivitySearch(e.target.value)}
                placeholder={isEs ? "Buscar orden o cliente..." : "Search order or client..."}
                className="zxz-input !pl-9 !h-9 !text-xs"
              />
            </div>

            <BackdoorSelect
              size="sm"
              value={activityStatusFilter}
              onChange={setActivityStatusFilter}
              className="w-full sm:w-40"
              options={[
                { value: "ALL", label: isEs ? "Todos" : "All" },
                { value: "ACTIVE", label: isEs ? "En Proceso" : "In Progress" },
                { value: "COMPLETED", label: isEs ? "Completados" : "Completed" },
                { value: "COTIZACION", label: isEs ? "Cotizaciones" : "Quotations" },
              ]}
            />
          </div>
        </div>

        {filteredRecentOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">
            {isEs ? "Sin órdenes para mostrar." : "No orders to display."}
          </div>
        ) : (
          <>
            {/* Phone View (< 640px) */}
            <div className="sm:hidden divide-y divide-[#E2E8F0]">
              {filteredRecentOrders.slice(0, 12).map((ord) => {
                const badge = getOrderStatusMeta(ord.status, isEs);
                return (
                  <div
                    key={ord.id}
                    onClick={() => onNavigateTab("orders")}
                    className="p-4 space-y-2 active:bg-[#F8FAFC]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-xs text-[#0F172A]">
                          #{ord.orderNumber}
                        </span>
                        <span className="block text-xs font-semibold text-[#0F172A]">
                          {ord.customerName}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#64748B] truncate max-w-[190px]">
                        {ord.firstItemTitle}
                      </span>
                      <span className="font-mono font-bold text-[#0F172A]">
                        {fmtMoney(ord.totalGrossCRC)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Tablet & Desktop Table (>= 640px) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold uppercase text-[#64748B]">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">{isEs ? "Cliente" : "Customer"}</th>
                    <th className="py-3 px-4">{isEs ? "Artículo Principal" : "Primary Item"}</th>
                    <th className="py-3 px-4">{isEs ? "Contacto" : "Contact"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Confirmado" : "Confirmed"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Ganancia" : "Profit"}</th>
                    <th className="py-3 px-4">{isEs ? "Estado" : "Status"}</th>
                    <th className="py-3 px-4 text-right">{isEs ? "Fecha" : "Date"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredRecentOrders.slice(0, 14).map((ord) => {
                    const badge = getOrderStatusMeta(ord.status, isEs);
                    const initials = ord.customerName.slice(0, 2).toUpperCase();
                    return (
                      <tr
                        key={ord.id}
                        onClick={() => onNavigateTab("orders")}
                        className="hover:bg-[#F8FAFC] transition cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-[#0F172A] whitespace-nowrap">
                          #{ord.orderNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A] font-bold text-[10px] flex items-center justify-center shrink-0">
                              {initials}
                            </div>
                            <span className="font-semibold text-[#0F172A] truncate max-w-[160px]">
                              {ord.customerName}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[#334155] max-w-[210px] truncate">
                          {ord.firstItemTitle}
                        </td>
                        <td className="py-3 px-4 text-[#64748B] font-mono text-[11px] max-w-[170px] truncate">
                          {ord.customerPhone || ord.customerEmail || "—"}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0F172A]">
                          {fmtMoney(ord.totalGrossCRC)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#065F46]">
                          {fmtMoney(ord.totalProfitCRC)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                          {new Date(ord.createdAt).toLocaleDateString(
                            isEs ? "es-CR" : "en-US"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
