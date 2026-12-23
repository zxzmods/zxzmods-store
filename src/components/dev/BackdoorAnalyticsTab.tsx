"use client";

import React, { useState, useMemo } from "react";
import {
  TrendingUp,
  BarChart3,
  Layers,
  DollarSign,
  Wrench,
  Truck,
  Package,
  ShoppingBag,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import {
  AnimatedStatNumber,
  VertixLineChart,
  MetalicSemiDonutGauge,
  MetalicGroupedBarChart,
  type LineChartDatum,
  type ComparisonBarItem,
} from "./BackdoorAnimatedPrimitives";
import {
  MetalicKpiCard,
  BackdoorSelect,
} from "./BackdoorDesignPrimitives";
import type { AnalyticsPayload } from "./BackdoorOverviewTab";
import type { TimeBucketStat } from "@/app/api/sys/analytics/route";

interface BackdoorAnalyticsTabProps {
  analytics: AnalyticsPayload | null;
  loading: boolean;
  currency: "CRC" | "USD";
  onToggleCurrency: () => void;
  onRefresh: () => void;
}

type TimeframeKey = "months" | "days" | "hours";

type StatMetricKey =
  | "total_profit"
  | "parts_cost_vs_profit"
  | "shipping_vs_tax"
  | "gross_orders"
  | "gross_install"
  | "gross_service"
  | "total_gross"
  | "orders_in_progress"
  | "units_sold";

function AnalyticsSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="zxz-skeleton h-7 w-56" />
          <div className="zxz-skeleton h-4 w-72" />
        </div>
        <div className="flex gap-2">
          <div className="zxz-skeleton h-10 w-36 rounded-xl" />
          <div className="zxz-skeleton h-10 w-28 rounded-xl" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="zxz-card p-5 space-y-3">
            <div className="zxz-skeleton h-4 w-28" />
            <div className="zxz-skeleton h-7 w-36" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 zxz-card p-5 space-y-4">
          <div className="zxz-skeleton h-6 w-52" />
          <div className="zxz-skeleton h-64 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-4 zxz-card p-5 space-y-4">
          <div className="zxz-skeleton h-6 w-40" />
          <div className="zxz-skeleton h-64 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function BackdoorAnalyticsTab({
  analytics,
  loading,
  currency,
  onRefresh,
}: BackdoorAnalyticsTabProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [timeframe, setTimeframe] = useState<TimeframeKey>("months");
  const [selectedStat, setSelectedStat] = useState<StatMetricKey>("total_profit");

  const exchangeRate = analytics?.exchangeRate || 455.21;
  const isUSD = currency === "USD";
  const prefix = isUSD ? "$" : "₡";
  const decimals = isUSD ? 2 : 0;

  const convertVal = (crc: number) => {
    if (isUSD) return Number(((crc || 0) / exchangeRate).toFixed(2));
    return Math.round(crc || 0);
  };

  const formatMoney = (crc: number) => {
    const val = convertVal(crc);
    return `${prefix}${val.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  };

  const kpis = analytics?.kpis;

  const statCatalog = useMemo(
    () => [
      {
        key: "total_profit" as StatMetricKey,
        labelEs: "Ganancia Total Real vs. Costo Base",
        labelEn: "Real Net Profit vs. Base Cost",
        isMonetary: true,
        getTotal: () => kpis?.totalProfitCRC || 0,
        getPrimary: (b: TimeBucketStat) => convertVal(b.totalProfitCRC),
        getSecondary: (b: TimeBucketStat) => convertVal(b.partsCostCRC),
        primaryNameEs: "Ganancia Neta Real",
        primaryNameEn: "Real Net Profit",
        secondaryNameEs: "Costo Piezas + Envío Neto",
        secondaryNameEn: "Parts + Net Shipping Cost",
      },
      {
        key: "parts_cost_vs_profit" as StatMetricKey,
        labelEs: "Utilidad de Órdenes vs. Costo Piezas",
        labelEn: "Orders Profit vs. Parts Cost",
        isMonetary: true,
        getTotal: () => kpis?.ordersProfitCRC || 0,
        getPrimary: (b: TimeBucketStat) => convertVal(b.ordersProfitCRC),
        getSecondary: (b: TimeBucketStat) => convertVal(b.partsCostCRC),
        primaryNameEs: "Utilidad Órdenes",
        primaryNameEn: "Orders Profit",
        secondaryNameEs: "Costo Piezas",
        secondaryNameEn: "Parts Cost",
      },
      {
        key: "shipping_vs_tax" as StatMetricKey,
        labelEs: "Envíos Reales Registrados vs. IVA 13% a Favor",
        labelEn: "Registered Real Shipping vs. 13% VAT Credit",
        isMonetary: true,
        getTotal: () => kpis?.totalRealShippingCostCRC || 0,
        getPrimary: (b: TimeBucketStat) => convertVal(b.realShippingCostCRC || 0),
        getSecondary: (b: TimeBucketStat) => convertVal(b.shippingTaxInFavorCRC || 0),
        primaryNameEs: "Envío Real Pagado",
        primaryNameEn: "Real Shipping Paid",
        secondaryNameEs: "IVA 13% a Favor",
        secondaryNameEn: "13% VAT in Favor",
      },
      {
        key: "total_gross" as StatMetricKey,
        labelEs: "Ingreso Bruto Consolidado vs. Ganancia",
        labelEn: "Consolidated Gross Revenue vs. Profit",
        isMonetary: true,
        getTotal: () => kpis?.totalConsolidatedGrossCRC || 0,
        getPrimary: (b: TimeBucketStat) => convertVal(b.totalGrossCRC),
        getSecondary: (b: TimeBucketStat) => convertVal(b.totalProfitCRC),
        primaryNameEs: "Facturación Confirmada",
        primaryNameEn: "Confirmed Revenue",
        secondaryNameEs: "Ganancia Neta",
        secondaryNameEn: "Net Profit",
      },
      {
        key: "gross_orders" as StatMetricKey,
        labelEs: "Ventas de Repuestos y Combos",
        labelEn: "Parts & Combos Sales",
        isMonetary: true,
        getTotal: () => kpis?.grossOrdersIncomeCRC || 0,
        getPrimary: (b: TimeBucketStat) => convertVal(b.grossOrdersCRC),
        getSecondary: (b: TimeBucketStat) => convertVal(b.ordersProfitCRC),
        primaryNameEs: "Ventas Repuestos",
        primaryNameEn: "Parts Sales",
        secondaryNameEs: "Utilidad Repuestos",
        secondaryNameEn: "Parts Profit",
      },
      {
        key: "gross_install" as StatMetricKey,
        labelEs: "Ingresos de Instalación y Mano de Obra",
        labelEn: "Workshop Installation & Labor Income",
        isMonetary: true,
        getTotal: () => kpis?.grossInstallationIncomeCRC || 0,
        getPrimary: (b: TimeBucketStat) => convertVal(b.grossInstallationCRC),
        getSecondary: (b: TimeBucketStat) => convertVal(b.grossServiceCRC),
        primaryNameEs: "Instalación",
        primaryNameEn: "Installation",
        secondaryNameEs: "Transporte / Pick-Up",
        secondaryNameEn: "Transport / Pick-Up",
      },
      {
        key: "gross_service" as StatMetricKey,
        labelEs: "Ingresos de Servicios y Transporte",
        labelEn: "Logistics & Transport Income",
        isMonetary: true,
        getTotal: () => kpis?.grossServiceIncomeCRC || 0,
        getPrimary: (b: TimeBucketStat) => convertVal(b.grossServiceCRC),
        getSecondary: (b: TimeBucketStat) => convertVal(b.pickupGasExpenseCRC),
        primaryNameEs: "Servicios Transporte",
        primaryNameEn: "Transport Services",
        secondaryNameEs: "Ref. Combustible Pick-Up",
        secondaryNameEn: "Pick-Up Fuel Ref.",
      },
      {
        key: "orders_in_progress" as StatMetricKey,
        labelEs: "Volumen de Órdenes (Activas vs. Completadas)",
        labelEn: "Order Volume (Active vs. Completed)",
        isMonetary: false,
        getTotal: () => kpis?.ordersInProgressCount || 0,
        getPrimary: (b: TimeBucketStat) => b.ordersInProgress,
        getSecondary: (b: TimeBucketStat) => b.ordersCompleted,
        primaryNameEs: "En Progreso",
        primaryNameEn: "In Progress",
        secondaryNameEs: "Completadas",
        secondaryNameEn: "Completed",
      },
      {
        key: "units_sold" as StatMetricKey,
        labelEs: "Unidades Vendidas por Periodo",
        labelEn: "Units Sold per Period",
        isMonetary: false,
        getTotal: () => kpis?.totalUnitsSold || 0,
        getPrimary: (b: TimeBucketStat) => b.unitsSold,
        getSecondary: (b: TimeBucketStat) => b.ordersCount,
        primaryNameEs: "Unidades Vendidas",
        primaryNameEn: "Units Sold",
        secondaryNameEs: "Órdenes",
        secondaryNameEn: "Orders",
      },
    ],
    [kpis, currency, exchangeRate]
  );

  const activeMetric =
    statCatalog.find((s) => s.key === selectedStat) || statCatalog[0];

  const activeBuckets = useMemo(() => {
    const raw = analytics?.series?.[timeframe] || [];
    if (timeframe === "hours") {
      return raw.filter(
        (h, i) => h.totalGrossCRC > 0 || h.ordersCount > 0 || (i >= 7 && i <= 22 && i % 2 === 1)
      );
    }
    return raw;
  }, [analytics?.series, timeframe]);

  const lineData: LineChartDatum[] = useMemo(() => {
    const pLbl = isEs ? activeMetric.primaryNameEs : activeMetric.primaryNameEn;
    const sLbl = isEs ? activeMetric.secondaryNameEs : activeMetric.secondaryNameEn;
    return activeBuckets.map((b) => ({
      key: b.key,
      label: isEs ? b.labelEs : b.labelEn,
      subLabel: b.subLabel,
      primaryValue: activeMetric.getPrimary(b),
      secondaryValue: activeMetric.getSecondary(b),
      tooltipPrimaryLabel: pLbl,
      tooltipSecondaryLabel: sLbl,
    }));
  }, [activeBuckets, activeMetric, isEs]);

  const monthlyCostVsProfitBars: ComparisonBarItem[] = useMemo(() => {
    return (analytics?.series?.months || []).map((m) => ({
      key: m.key,
      label: isEs ? m.labelEs : m.labelEn,
      firstValue: convertVal(m.totalProfitCRC),
      secondValue: convertVal(m.partsCostCRC + (m.realShippingCostCRC || 0)),
    }));
  }, [analytics?.series?.months, isEs, currency, exchangeRate]);

  if (loading && !analytics) {
    return <AnalyticsSkeleton />;
  }

  return (
    <div className="space-y-5 zxz-stage-enter">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[#0F172A]">
            {isEs ? "Estadísticas y Gráficas de Negocio" : "Business Statistics & Graphs"}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {isEs
              ? "Ingresos acreditados por fecha real de comprobante, costos reales registrados e impuestos a favor de envíos."
              : "Revenue bucketed by verified payment proof date, registered real costs, and shipping VAT credits."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border border-[#CBD5E1] rounded-xl p-1 h-10">
            {(
              [
                { id: "months", es: "Meses", en: "Months" },
                { id: "days", es: "14 Días", en: "14 Days" },
                { id: "hours", es: "Horas", en: "Hours" },
              ] as const
            ).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={`px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  timeframe === tf.id
                    ? "bg-[#0F172A] text-white"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {isEs ? tf.es : tf.en}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="zxz-btn-secondary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{isEs ? "Actualizar" : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* TOP 4 KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <MetalicKpiCard
          icon={BarChart3}
          label={isEs ? "Facturación Bruta Total" : "Total Gross Revenue"}
          value={convertVal(kpis?.totalConsolidatedGrossCRC || 0)}
          prefix={prefix}
          decimals={decimals}
          badgeText={`${(kpis?.monthGrowthPercent || 0) >= 0 ? "+" : ""}${
            kpis?.monthGrowthPercent || 0
          }%`}
          badgeTone={(kpis?.monthGrowthPercent || 0) >= 0 ? "positive" : "negative"}
          subtitle={`${isEs ? "Ticket promedio:" : "Avg order:"} ${formatMoney(
            kpis?.averageOrderValueCRC || 0
          )}`}
        />

        <MetalicKpiCard
          icon={TrendingUp}
          label={isEs ? "Ganancia Neta Real" : "Real Net Profit"}
          value={convertVal(kpis?.totalProfitCRC || 0)}
          prefix={prefix}
          decimals={decimals}
          badgeText={`${kpis?.profitMarginPercent || 0}%`}
          badgeTone="positive"
          subtitle={`${isEs ? "Órdenes:" : "Orders:"} ${formatMoney(
            kpis?.ordersProfitCRC || 0
          )} • ${isEs ? "Taller:" : "Labor:"} ${formatMoney(
            kpis?.grossInstallationIncomeCRC || 0
          )}`}
          accentLeft
        />

        <MetalicKpiCard
          icon={Package}
          label={isEs ? "Costo Piezas + Envíos Reales" : "Parts + Real Shipping Cost"}
          value={convertVal(
            (kpis?.totalPartsCostCRC || 0) + (kpis?.totalRealShippingCostCRC || 0)
          )}
          prefix={prefix}
          decimals={decimals}
          subtitle={`${isEs ? "Envío real:" : "Real ship:"} ${formatMoney(
            kpis?.totalRealShippingCostCRC || 0
          )}`}
        />

        <MetalicKpiCard
          icon={ShieldCheck}
          label={isEs ? "IVA 13% a Favor (Envíos)" : "13% VAT Credit (Shipping)"}
          value={convertVal(kpis?.totalShippingTaxInFavorCRC || 0)}
          prefix={prefix}
          decimals={decimals}
          badgeText="Crédito"
          badgeTone="positive"
          subtitle={`${isEs ? "IVA ventas Hacienda:" : "Hacienda sales VAT:"} ${formatMoney(
            kpis?.totalTaxCRC || 0
          )}`}
        />
      </div>

      {/* 8 / 4 INTERACTIVE CURVE EXPLORER + ORDER PIPELINE SEMI-DONUT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 zxz-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] block">
                {isEs ? "Métrica Seleccionada" : "Selected Metric"}
              </span>
              <AnimatedStatNumber
                value={
                  activeMetric.isMonetary
                    ? convertVal(activeMetric.getTotal())
                    : activeMetric.getTotal()
                }
                prefix={activeMetric.isMonetary ? prefix : ""}
                decimals={activeMetric.isMonetary ? decimals : 0}
                className="text-xl sm:text-2xl font-bold text-[#0F172A] block mt-0.5"
              />
            </div>

            <BackdoorSelect
              size="sm"
              value={selectedStat}
              onChange={(v) => setSelectedStat(v as StatMetricKey)}
              className="w-full sm:w-64"
              options={statCatalog.map((s) => ({
                value: s.key,
                label: isEs ? s.labelEs : s.labelEn,
              }))}
            />
          </div>

          <VertixLineChart
            data={lineData}
            primaryLegendLabel={
              isEs ? activeMetric.primaryNameEs : activeMetric.primaryNameEn
            }
            secondaryLegendLabel={
              isEs ? activeMetric.secondaryNameEs : activeMetric.secondaryNameEn
            }
            currencyPrefix={prefix}
            isCountMetric={!activeMetric.isMonetary}
            animTriggerKey={`${timeframe}-${selectedStat}-${currency}`}
            heightClass="h-56"
          />
        </div>

        <div className="lg:col-span-4 zxz-card p-4 sm:p-5 flex flex-col justify-between">
          <div className="mb-1">
            <h2 className="text-sm font-bold text-[#0F172A]">
              {isEs ? "Estado General de Órdenes" : "Order Pipeline Status"}
            </h2>
            <p className="text-xs text-[#64748B]">
              {isEs ? "Distribución actual en plataforma" : "Current pipeline breakdown"}
            </p>
          </div>

          <MetalicSemiDonutGauge
            centerLabel={isEs ? "Total Órdenes" : "Total Orders"}
            centerValue={kpis?.totalOrdersCount || 0}
            isCount
            segments={[
              {
                key: "completed",
                label: isEs ? "Completadas" : "Completed",
                value: kpis?.ordersCompletedCount || 0,
                color: "#059669",
              },
              {
                key: "active",
                label: isEs ? "En Progreso" : "In Progress",
                value: kpis?.ordersInProgressCount || 0,
                color: "#0284C7",
              },
              {
                key: "pending",
                label: isEs ? "Por Confirmar Pago" : "Pending Payment",
                value: kpis?.ordersPendingPaymentCount || 0,
                color: "#F59E0B",
              },
              {
                key: "cancelled",
                label: isEs ? "Canceladas" : "Cancelled",
                value: kpis?.ordersCancelledCount || 0,
                color: "#94A3B8",
              },
            ]}
          />
        </div>
      </div>

      {/* ANNUAL PROFIT VS COST GROUPED BAR COMPARATOR */}
      <div className="zxz-card p-4 sm:p-5 space-y-2">
        <div>
          <h2 className="text-sm font-bold text-[#0F172A]">
            {isEs
              ? "Comparativa Mensual: Ganancia Neta vs. Costos Totales (Piezas + Envíos)"
              : "Monthly Comparison: Net Profit vs. Total Costs (Parts + Shipping)"}
          </h2>
          <p className="text-xs text-[#64748B]">
            {isEs
              ? "Contraste directo mes a mes del año en curso"
              : "Direct month-by-month contrast for the current year"}
          </p>
        </div>
        <MetalicGroupedBarChart
          items={monthlyCostVsProfitBars}
          firstLabel={isEs ? "Ganancia Neta" : "Net Profit"}
          secondLabel={isEs ? "Costos (Piezas + Envíos)" : "Costs (Parts + Shipping)"}
          firstColor="#059669"
          secondColor="#0F172A"
          currencyPrefix={prefix}
        />
      </div>

      {/* DETAILED PERIOD DATA TABLE */}
      <div className="zxz-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E2E8F0] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A]">
              {isEs ? "Tabla Detallada por Periodo" : "Detailed Period Breakdown Table"}
            </h2>
            <p className="text-xs text-[#64748B]">
              {timeframe === "months"
                ? isEs
                  ? "Desglose mensual del año actual"
                  : "Monthly breakdown for current year"
                : timeframe === "days"
                ? isEs
                  ? "Últimos 14 días calendario (hora Costa Rica)"
                  : "Last 14 calendar days (Costa Rica time)"
                : isEs
                ? "Actividad por franja horaria"
                : "Hourly activity breakdown"}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold uppercase text-[#64748B]">
                <th className="py-3 px-4">{isEs ? "Periodo" : "Period"}</th>
                <th className="py-3 px-4 text-right">{isEs ? "Órdenes" : "Orders"}</th>
                <th className="py-3 px-4 text-right">{isEs ? "Facturación" : "Gross"}</th>
                <th className="py-3 px-4 text-right">{isEs ? "Costo Piezas" : "Parts Cost"}</th>
                <th className="py-3 px-4 text-right">{isEs ? "Envío Real" : "Real Ship"}</th>
                <th className="py-3 px-4 text-right">{isEs ? "IVA Envío (+)" : "Ship VAT (+)"}</th>
                <th className="py-3 px-4 text-right">{isEs ? "Ganancia Neta" : "Net Profit"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
              {activeBuckets.map((b) => (
                <tr key={b.key} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-4 font-sans font-semibold text-[#0F172A]">
                    {b.subLabel || (isEs ? b.labelEs : b.labelEn)}
                  </td>
                  <td className="py-2.5 px-4 text-right">{b.ordersCount}</td>
                  <td className="py-2.5 px-4 text-right">{formatMoney(b.totalGrossCRC)}</td>
                  <td className="py-2.5 px-4 text-right text-[#64748B]">
                    {formatMoney(b.partsCostCRC)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    {formatMoney(b.realShippingCostCRC || 0)}
                  </td>
                  <td className="py-2.5 px-4 text-right text-[#065F46] font-semibold">
                    +{formatMoney(b.shippingTaxInFavorCRC || 0)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-[#0F172A]">
                    {formatMoney(b.totalProfitCRC)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
