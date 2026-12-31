"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { formatCRC, formatUSD, convertCRCToUSD } from "@/lib/i18n";
import { getLocalizedItemName } from "@/lib/itemLocalization";
import { computeOrderFullDisassembly } from "@/lib/orderFinancials";
import { TrancheHaciendaFlags } from "@/lib/staffOrderControls";
import {
  Calculator,
  Package,
  Truck,
  Wrench,
  TrendingUp,
  Landmark,
  Clock,
  Loader2,
  ShieldCheck,
  UserCheck,
  PieChart,
  ChevronDown,
  ChevronUp,
  Tag,
  Banknote,
  RotateCcw,
  Check,
} from "lucide-react";

interface OrderStaffDisassemblyCardProps {
  order: any;
  catalogProducts: any[];
  catalogCombos?: any[];
  sellRate?: number;
  currency?: "CRC" | "USD";
  onCurrencyChange?: (c: "CRC" | "USD") => void;
  liveItems?: any[];
  liveTotalCRC?: number;
  liveCustomPartsCostCRC?: number | null;
  onOrderUpdated?: (updatedOrder: any) => void;
}

/**
 * BACKDOOR STAFF-ONLY COMPONENT (NEVER RENDERED TO CLIENTS)
 * Displays complete internal price & profit disassembly:
 * - Hacienda Registration switch & Installation 100% Profit switch (default ON)
 * - Proportional revenue distribution bar
 * - Detailed cost breakdown (Pieces, Shipping, Installation/Labour/Consumables, Discounts, Taxes)
 * - Exact Profit Origin Breakdown (Products Margin, Installation Profit, Transport, Tax Saved)
 * - Collapsible Per-Item Profit Breakdown
 * - Executive Total Profit & Margin Summary
 */
export function OrderStaffDisassemblyCard({
  order,
  catalogProducts,
  catalogCombos = [],
  sellRate,
  currency: controlledCurrency,
  onCurrencyChange,
  liveItems,
  liveTotalCRC,
  liveCustomPartsCostCRC,
  onOrderUpdated,
}: OrderStaffDisassemblyCardProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const isUnpaidQuotation = Boolean(
    order && String(order.status || "").toUpperCase() === "COTIZACION"
  );

  const [fetchedLiveRate, setFetchedLiveRate] = useState<number>(
    Number.isFinite(sellRate) && (sellRate || 0) > 300 ? (sellRate as number) : 455.21
  );
  const [internalCurrency, setInternalCurrency] = useState<"CRC" | "USD">("CRC");

  useEffect(() => {
    if (Number.isFinite(sellRate) && (sellRate || 0) > 300) {
      setFetchedLiveRate(sellRate as number);
      return;
    }
    let mounted = true;
    fetch("/api/exchange-rate", { cache: "no-store" })
      .then((r) => r.json())
      .then((res) => {
        if (mounted && res?.data?.rate && Number(res.data.rate) > 300) {
          setFetchedLiveRate(Number(res.data.rate));
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [sellRate]);

  const effectiveRate =
    Number.isFinite(sellRate) && (sellRate || 0) > 300 ? (sellRate as number) : fetchedLiveRate;

  // Currency switching is ONLY enabled when order is in unpaid COTIZACION state
  const activeCurrency: "CRC" | "USD" = isUnpaidQuotation
    ? controlledCurrency ?? internalCurrency
    : "CRC";

  const handleSelectCurrency = (next: "CRC" | "USD") => {
    if (!isUnpaidQuotation) return;
    setInternalCurrency(next);
    onCurrencyChange?.(next);
  };

  const fmtAmt = (crcAmount: number) =>
    activeCurrency === "USD"
      ? formatUSD(convertCRCToUSD(crcAmount, effectiveRate))
      : formatCRC(crcAmount);

  const [savingHacienda, setSavingHacienda] = useState(false);
  const [optimisticHacienda, setOptimisticHacienda] = useState<boolean | undefined>(undefined);
  const [optimisticTranches, setOptimisticTranches] = useState<TrancheHaciendaFlags | undefined>(
    undefined
  );

  const [savingInstallMode, setSavingInstallMode] = useState(false);
  const [optimisticInstallFullProfit, setOptimisticInstallFullProfit] = useState<
    boolean | undefined
  >(undefined);

  // Staff-only (*un) Final Payout Override (e.g., client pays ₡325,000 cash instead of ₡325,470)
  const [payoutInput, setPayoutInput] = useState<string>("");
  const [payoutNoteInput, setPayoutNoteInput] = useState<string>("");
  const [savingPayout, setSavingPayout] = useState(false);
  const [optimisticPayoutOverride, setOptimisticPayoutOverride] = useState<
    number | null | undefined
  >(undefined);

  const [showItemBreakdown, setShowItemBreakdown] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const d = useMemo(
    () =>
      computeOrderFullDisassembly(order, catalogProducts, catalogCombos, effectiveRate, {
        items: liveItems,
        totalCRC: liveTotalCRC,
        customPartsCostCRC: liveCustomPartsCostCRC,
        haciendaRegistered: optimisticHacienda,
        trancheHacienda: optimisticTranches,
        finalPayoutOverrideCRC: optimisticPayoutOverride,
        installationFullProfit: optimisticInstallFullProfit,
      }),
    [
      order,
      catalogProducts,
      catalogCombos,
      effectiveRate,
      liveItems,
      liveTotalCRC,
      liveCustomPartsCostCRC,
      optimisticHacienda,
      optimisticTranches,
      optimisticPayoutOverride,
      optimisticInstallFullProfit,
    ]
  );

  // Keep payout inputs synced when order changes
  useEffect(() => {
    setPayoutInput(
      d.hasFinalPayoutOverride && d.finalPayoutOverrideCRC !== null
        ? String(d.finalPayoutOverrideCRC)
        : ""
    );
    setPayoutNoteInput(d.finalPayoutNote || "");
  }, [order?.id, d.hasFinalPayoutOverride, d.finalPayoutOverrideCRC, d.finalPayoutNote]);

  const handleToggleTrancheHacienda = async (
    key: "initial70" | "remaining30" | "lpInitial" | "lpFinal",
    nextVal: boolean
  ) => {
    const nextFlags: TrancheHaciendaFlags = {
      initial70: d.trancheHacienda.initial70,
      remaining30: d.trancheHacienda.remaining30,
      lpInitial: d.trancheHacienda.lpInitial,
      lpFinal: d.trancheHacienda.lpFinal,
      [key]: nextVal,
    };
    setOptimisticTranches(nextFlags);
    setSavingHacienda(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trancheHacienda: nextFlags }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setOptimisticTranches(undefined);
        throw new Error(data?.error || "Error al actualizar Factura Electrónica por porcentaje");
      }
      setOptimisticTranches(undefined);
      if (data.order && onOrderUpdated) {
        onOrderUpdated(data.order);
      }
      setFeedback(
        isEs
          ? "Configuración de Factura Electrónica por tramo actualizada (*un)."
          : "Per-tranche Electronic Invoice setting updated (*un)."
      );
    } catch (err: any) {
      setFeedback(err?.message || "Error");
    } finally {
      setSavingHacienda(false);
    }
  };

  const handleSavePayoutOverride = async (clearOverride = false) => {
    if (!order?.id) return;
    let nextAmt: number | null = null;
    if (!clearOverride) {
      const cleaned = payoutInput.replace(/[^\d.]/g, "");
      const parsed = Math.round(Number(cleaned));
      if (!cleaned || !Number.isFinite(parsed) || parsed < 0) {
        setFeedback(
          isEs
            ? "Ingresa un monto final válido en colones (ej. 325000)."
            : "Enter a valid final payout amount in colones (e.g. 325000)."
        );
        return;
      }
      nextAmt = parsed;
    }

    setOptimisticPayoutOverride(nextAmt);
    setSavingPayout(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          finalPayoutOverrideCRC: nextAmt,
          finalPayoutNote: clearOverride ? null : payoutNoteInput.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setOptimisticPayoutOverride(undefined);
        throw new Error(data?.error || "Error al actualizar monto final pagado");
      }
      setOptimisticPayoutOverride(undefined);
      if (data.order && onOrderUpdated) {
        onOrderUpdated(data.order);
      }
      setFeedback(
        clearOverride
          ? isEs
            ? "Monto final restablecido al total original de la orden."
            : "Final payout reset to original order total."
          : isEs
          ? `Monto final real (*un) actualizado a ${formatCRC(nextAmt || 0)}. Ganancias y reportes sincronizados.`
          : `Staff final payout (*un) updated to ${formatCRC(nextAmt || 0)}. Profit & reports synced.`
      );
    } catch (err: any) {
      setFeedback(err?.message || "Error");
    } finally {
      setSavingPayout(false);
    }
  };

  const handleToggleHacienda = async () => {
    const nextVal = !d.haciendaRegistered;
    setOptimisticHacienda(nextVal);
    setSavingHacienda(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ haciendaRegistered: nextVal }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setOptimisticHacienda(undefined);
        throw new Error(data?.error || "Error al actualizar Hacienda");
      }
      setOptimisticHacienda(undefined);
      if (data.order && onOrderUpdated) {
        onOrderUpdated(data.order);
      }
      setFeedback(
        nextVal
          ? isEs
            ? "Orden marcada para declaración en Hacienda (IVA 13% + Renta 30%)."
            : "Order marked for Hacienda reporting (13% VAT + 30% Income Tax)."
          : isEs
          ? "Orden excluida de Hacienda: impuestos sumados a ganancia y ₡0 Renta."
          : "Order excluded from Hacienda: taxes added to full profit & ₡0 Income Tax."
      );
    } catch (err: any) {
      setFeedback(err?.message || "Error");
    } finally {
      setSavingHacienda(false);
    }
  };

  const handleToggleInstallFullProfit = async () => {
    const nextVal = !d.installationFullProfit;
    setOptimisticInstallFullProfit(nextVal);
    setSavingInstallMode(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ installationFullProfit: nextVal }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setOptimisticInstallFullProfit(undefined);
        throw new Error(
          data?.error ||
            (isEs
              ? "Error al actualizar modo de ganancia de instalación"
              : "Failed to update installation profit mode")
        );
      }
      setOptimisticInstallFullProfit(undefined);
      if (data.order && onOrderUpdated) {
        onOrderUpdated(data.order);
      }
      setFeedback(
        nextVal
          ? isEs
            ? "Instalación configurada como 100% ganancia (propietario — sin mano de obra descontada)."
            : "Installation set to 100% owner profit (₡0 workshop labour deducted)."
          : isEs
          ? "Instalación configurada descontando la mano de obra registrada de taller."
          : "Installation set to deduct registered workshop labour cost."
      );
    } catch (err: any) {
      setFeedback(err?.message || "Error");
    } finally {
      setSavingInstallMode(false);
    }
  };

  const pctOfGross = (amount: number) =>
    d.grossClientTotalCRC > 0
      ? Math.round((Math.max(0, amount) / d.grossClientTotalCRC) * 1000) / 10
      : 0;

  const pctOfProfit = (amount: number) =>
    d.effectiveProfitCRC > 0
      ? Math.round((Math.max(0, amount) / d.effectiveProfitCRC) * 1000) / 10
      : 0;

  const piecesPct = pctOfGross(d.piecesCostCRC);
  const shippingPct = pctOfGross(d.shippingCostCRC);
  const labourAndExtrasCRC =
    d.effectiveInstallLabourDeductedCRC + d.effectiveInstallExtraPartsCostCRC;
  const labourPct = pctOfGross(labourAndExtrasCRC);
  const taxesPct = pctOfGross(d.ivaPayableCRC + d.rentaProvisionCRC);
  const netProfitPct = Math.max(
    0,
    Math.round((100 - piecesPct - shippingPct - labourPct - taxesPct) * 10) / 10
  );

  const profitSources = [
    {
      id: "products",
      label: isEs ? "Margen de Piezas y Catálogo" : "Products & Catalog Markup",
      sublabel: isEs
        ? "Diferencia entre precio neto de venta y costo P_price + S_price"
        : "Net product sale minus P_price + S_price",
      amountCRC: d.productProfitContributionCRC,
      dotClass: "bg-[#0F172A]",
      badgeClass: "bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]",
    },
    {
      id: "installation",
      label: isEs ? "Ganancia por Instalación" : "Installation Profit",
      sublabel: d.installationFullProfit
        ? isEs
          ? `100% Propietario (${d.formattedHoursEs}${
              d.installHourlyRateCRC > 0 ? ` • ${formatCRC(d.installHourlyRateCRC)}/h` : ""
            })`
          : `100% Owner (${d.formattedHoursEn}${
              d.installHourlyRateCRC > 0 ? ` • ${formatCRC(d.installHourlyRateCRC)}/h` : ""
            })`
        : isEs
        ? `Descontando mano de obra (-${formatCRC(d.effectiveInstallLabourDeductedCRC)})`
        : `Deducting registered labour (-${formatCRC(d.effectiveInstallLabourDeductedCRC)})`,
      amountCRC: d.installationProfitContributionCRC,
      dotClass: "bg-[#0284C7]",
      badgeClass: "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]",
    },
    ...(d.transportProfitContributionCRC > 0
      ? [
          {
            id: "transport",
            label: isEs ? "Servicio de Transporte / Pick-Up" : "Client Transport / Pick-Up",
            sublabel: isEs ? "Tarifa de traslado cobrada al cliente" : "Transport fee billed to client",
            amountCRC: d.transportProfitContributionCRC,
            dotClass: "bg-indigo-600",
            badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
          },
        ]
      : []),
    ...(d.taxSavedProfitCRC > 0
      ? [
          {
            id: "tax_saved",
            label:
              d.haciendaMode === "PARTIAL"
                ? isEs
                  ? "IVA 13% Ahorrado (Tramo sin Factura)"
                  : "Saved 13% VAT (Non-Invoiced Tranche)"
                : isEs
                ? "IVA 13% Ahorrado (Sin Hacienda)"
                : "Saved 13% VAT (Non-Hacienda)",
            sublabel:
              d.haciendaMode === "PARTIAL"
                ? isEs
                  ? "IVA de la porción sin factura electrónica que pasa a ganancia"
                  : "VAT from the non-invoiced tranche retained as profit"
                : isEs
                ? "Impuesto incluido que pasa directo a ganancia"
                : "Included VAT retained as direct profit",
            amountCRC: d.taxSavedProfitCRC,
            dotClass: "bg-[#059669]",
            badgeClass: "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]",
          },
        ]
      : []),
  ];

  return (
    <div className="zxz-card p-4 sm:p-5 space-y-4 overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#0F172A] text-white flex items-center justify-center shrink-0">
            <Calculator className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0F172A] truncate">
              {isEs
                ? "Desglose Interno de Costos y Ganancias (Solo Staff)"
                : "Internal Price & Profit Disassembly (Staff Only)"}
            </h3>
            <p className="text-[11px] text-[#64748B]">
              {isEs
                ? "Visible únicamente en Backdoor — oculto para clientes"
                : "Backdoor staff only — hidden from clients"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {isUnpaidQuotation && (
            <>
              <span
                className="text-[10px] font-mono tabular-nums font-semibold px-2 py-1 rounded-lg bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]"
                title={
                  isEs
                    ? "Tipo de cambio vivo BCCR aplicado a precios en dólares y ganancias"
                    : "Live BCCR exchange rate applied to USD prices and profits"
                }
              >
                {isEs ? "T.C. Vivo:" : "Live USD:"} ₡{effectiveRate.toFixed(2)}
              </span>
              <div className="inline-flex items-center bg-[#F1F5F9] p-0.5 rounded-lg border border-[#E2E8F0] text-[10px] font-mono font-bold">
                <button
                  type="button"
                  onClick={() => handleSelectCurrency("CRC")}
                  className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                    activeCurrency === "CRC"
                      ? "bg-[#0F172A] text-white"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  ₡ CRC
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectCurrency("USD")}
                  className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                    activeCurrency === "USD"
                      ? "bg-[#0F172A] text-white"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  $ USD
                </button>
              </div>
            </>
          )}
          <span className="text-[10px] font-mono tabular-nums font-bold px-2.5 py-1 rounded-lg bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
            {isEs ? "Margen:" : "Margin:"} {d.profitMarginPercent}%
          </span>
          <span className="text-[9px] font-black uppercase tracking-wider px-2 py-1 rounded-lg bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0]">
            STAFF
          </span>
        </div>
      </div>

      {/* Control Switches Grid (Hacienda + Installation 100% Profit) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {/* Switch 1: Register with Hacienda (supports per-tranche Factura Electrónica on 70/30 & Last Payment) */}
        <div
          className={`p-3 rounded-2xl border transition-all space-y-2.5 ${
            d.haciendaMode === "FULL"
              ? "bg-[#EFF6FF]/70 border-[#BFDBFE]"
              : d.haciendaMode === "PARTIAL"
              ? "bg-[#FFFBEB]/80 border-[#FDE68A]"
              : "bg-[#ECFDF5]/70 border-[#A7F3D0]"
          }`}
        >
          {d.trancheHacienda.planType === "FULL_100" ? (
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-start gap-2 min-w-0">
                <Landmark
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    d.haciendaRegistered ? "text-[#1E40AF]" : "text-[#065F46]"
                  }`}
                />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-[#0F172A] block">
                    {isEs ? "Registrar en Hacienda" : "Register with Hacienda"}
                  </span>
                  <span className="text-[10px] text-[#475569] block leading-snug mt-0.5">
                    {d.haciendaRegistered
                      ? isEs
                        ? "Declarada: aplica IVA 13% y Renta 30%."
                        : "Declared: applies 13% VAT & 30% Renta."
                      : isEs
                      ? "No declarada: IVA pasa 100% a ganancia y ₡0 Renta."
                      : "Not declared: VAT becomes full profit & ₡0 Renta."}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={savingHacienda}
                onClick={handleToggleHacienda}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
                  d.haciendaRegistered ? "bg-[#1E40AF]" : "bg-slate-300"
                }`}
                title={isEs ? "Alternar registro en Hacienda" : "Toggle Hacienda registration"}
              >
                {savingHacienda ? (
                  <Loader2 className="w-3.5 h-3.5 text-white animate-spin mx-auto" />
                ) : (
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                      d.haciendaRegistered ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Landmark className="w-4 h-4 text-[#1E40AF] shrink-0" />
                  <span className="text-xs font-bold text-[#0F172A] truncate">
                    {isEs ? "Factura Electrónica por Tramo" : "Per-Tranche Electronic Invoice"}
                  </span>
                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#0F172A] text-white">
                    *un
                  </span>
                </div>
                <span
                  className={`text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                    d.haciendaMode === "FULL"
                      ? "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]"
                      : d.haciendaMode === "PARTIAL"
                      ? "bg-white text-[#92400E] border-[#FDE68A]"
                      : "bg-white text-[#065F46] border-[#A7F3D0]"
                  }`}
                >
                  {d.haciendaMode === "FULL"
                    ? isEs
                      ? "100% Facturado"
                      : "100% Invoiced"
                    : d.haciendaMode === "PARTIAL"
                    ? isEs
                      ? "Parcial"
                      : "Partial"
                    : isEs
                    ? "Sin Factura"
                    : "Non-Invoiced"}
                </span>
              </div>

              <div className="space-y-1.5">
                {d.trancheHacienda.planType === "SPLIT_70_30" ? (
                  <>
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0]">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-[#0F172A] block">
                          {isEs ? "70% Inicial — Factura Electrónica" : "Initial 70% — Electronic Invoice"}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          {d.trancheHacienda.initial70
                            ? isEs
                              ? "Con factura (aplica IVA 13%)"
                              : "Invoiced (13% VAT applies)"
                            : isEs
                            ? "Sin factura (IVA del 70% → ganancia)"
                            : "No invoice (70% VAT → profit)"}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={savingHacienda}
                        onClick={() =>
                          handleToggleTrancheHacienda("initial70", !d.trancheHacienda.initial70)
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                          d.trancheHacienda.initial70 ? "bg-[#1E40AF]" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                            d.trancheHacienda.initial70 ? "translate-x-4" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0]">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-[#0F172A] block">
                          {isEs ? "30% Restante — Factura Electrónica" : "Remaining 30% — Electronic Invoice"}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          {d.trancheHacienda.remaining30
                            ? isEs
                              ? "Con factura (aplica IVA 13%)"
                              : "Invoiced (13% VAT applies)"
                            : isEs
                            ? "Sin factura (IVA del 30% → ganancia)"
                            : "No invoice (30% VAT → profit)"}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={savingHacienda}
                        onClick={() =>
                          handleToggleTrancheHacienda("remaining30", !d.trancheHacienda.remaining30)
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                          d.trancheHacienda.remaining30 ? "bg-[#1E40AF]" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                            d.trancheHacienda.remaining30 ? "translate-x-4" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0]">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-[#0F172A] block">
                          {isEs ? "Pago Inicial — Factura Electrónica" : "Initial Payment — Electronic Invoice"}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          {d.trancheHacienda.lpInitial
                            ? isEs
                              ? "Con factura (aplica IVA 13%)"
                              : "Invoiced (13% VAT applies)"
                            : isEs
                            ? "Sin factura (IVA inicial → ganancia)"
                            : "No invoice (initial VAT → profit)"}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={savingHacienda}
                        onClick={() =>
                          handleToggleTrancheHacienda("lpInitial", !d.trancheHacienda.lpInitial)
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                          d.trancheHacienda.lpInitial ? "bg-[#1E40AF]" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                            d.trancheHacienda.lpInitial ? "translate-x-4" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#E2E8F0]">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-[#0F172A] block">
                          {isEs ? "Pago Final — Factura Electrónica" : "Final Payment — Electronic Invoice"}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          {d.trancheHacienda.lpFinal
                            ? isEs
                              ? "Con factura (aplica IVA 13%)"
                              : "Invoiced (13% VAT applies)"
                            : isEs
                            ? "Sin factura (IVA final → ganancia)"
                            : "No invoice (final VAT → profit)"}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={savingHacienda}
                        onClick={() =>
                          handleToggleTrancheHacienda("lpFinal", !d.trancheHacienda.lpFinal)
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                          d.trancheHacienda.lpFinal ? "bg-[#1E40AF]" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                            d.trancheHacienda.lpFinal ? "translate-x-4" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Switch 2: Installation = 100% Profit (Default ON) */}
        <div
          className={`p-3 rounded-2xl border transition-all ${
            d.installationFullProfit
              ? "bg-[#ECFDF5]/70 border-[#A7F3D0]"
              : "bg-[#FFFBEB]/80 border-[#FDE68A]"
          }`}
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <UserCheck
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  d.installationFullProfit ? "text-[#065F46]" : "text-[#92400E]"
                }`}
              />
              <div className="min-w-0">
                <span className="text-xs font-bold text-[#0F172A] block">
                  {isEs ? "Instalación 100% Ganancia" : "Installation 100% Profit"}
                </span>
                <span className="text-[10px] text-[#475569] block leading-snug mt-0.5">
                  {d.installationFullProfit
                    ? isEs
                      ? "Propietario instala: ₡0 mano de obra descontada (100% para ti)."
                      : "Owner installs: ₡0 worker labour deducted (100% yours)."
                    : isEs
                    ? `Contando mano de obra registrada: -${formatCRC(d.installLabourCostTotalCRC)}.`
                    : `Counting registered labour cost: -${formatCRC(d.installLabourCostTotalCRC)}.`}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={savingInstallMode}
              onClick={handleToggleInstallFullProfit}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
                d.installationFullProfit ? "bg-[#059669]" : "bg-[#D97706]"
              }`}
              title={
                isEs
                  ? "Alternar instalación 100% ganancia vs mano de obra registrada"
                  : "Toggle 100% installation profit vs registered labour cost"
              }
            >
              {savingInstallMode ? (
                <Loader2 className="w-3.5 h-3.5 text-white animate-spin mx-auto" />
              ) : (
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    d.installationFullProfit ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Staff-Only (*un) Final Payout Amount Adjustment (e.g. cash rounding ₡325,470 -> ₡325,000) */}
      <div
        className={`p-3 rounded-2xl border space-y-2.5 ${
          d.hasFinalPayoutOverride
            ? "bg-[#EFF6FF]/60 border-[#BFDBFE]"
            : "bg-[#F8FAFC] border-[#E2E8F0]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Banknote className="w-4 h-4 text-[#0F172A] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-[#0F172A]">
                  {isEs
                    ? "Monto Final Real Pagado (Ajuste Staff)"
                    : "Final Actual Payout Amount (Staff Adjustment)"}
                </span>
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#0F172A] text-white">
                  *un
                </span>
              </div>
              <span className="text-[10px] text-[#64748B] block">
                {isEs
                  ? `Ej. pago en efectivo redondeado (Original: ${formatCRC(d.originalClientTotalCRC)}). Actualiza ganancias, totales y reportes sin alterar el recibo del cliente.`
                  : `E.g. rounded cash payout (Original: ${formatCRC(d.originalClientTotalCRC)}). Updates profit, totals & reports without altering client receipt.`}
              </span>
            </div>
          </div>

          {d.hasFinalPayoutOverride && (
            <span
              className={`text-[10px] font-mono tabular-nums font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                d.payoutAdjustmentDeltaCRC < 0
                  ? "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]"
                  : "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]"
              }`}
            >
              {d.payoutAdjustmentDeltaCRC >= 0 ? "+" : ""}
              {formatCRC(d.payoutAdjustmentDeltaCRC)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <div className="sm:col-span-5 relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-[#64748B]">
              ₡
            </span>
            <input
              type="number"
              min={0}
              step={1}
              value={payoutInput}
              onChange={(e) => setPayoutInput(e.target.value)}
              placeholder={String(d.originalClientTotalCRC)}
              className="w-full h-10 pl-7 pr-3 rounded-xl bg-white border border-[#CBD5E1] text-xs font-mono tabular-nums font-bold text-[#0F172A] focus:outline-none focus:border-[#C02030]"
            />
          </div>
          <div className="sm:col-span-4">
            <input
              type="text"
              value={payoutNoteInput}
              onChange={(e) => setPayoutNoteInput(e.target.value)}
              placeholder={isEs ? "Motivo (ej. Efectivo)" : "Note (e.g. Cash)"}
              className="w-full h-10 px-3 rounded-xl bg-white border border-[#CBD5E1] text-xs text-[#0F172A] focus:outline-none focus:border-[#C02030]"
            />
          </div>
          <div className="sm:col-span-3 flex items-center gap-1.5">
            <button
              type="button"
              disabled={savingPayout || !payoutInput.trim()}
              onClick={() => handleSavePayoutOverride(false)}
              className="flex-1 h-10 px-3 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1 transition disabled:opacity-45 cursor-pointer"
            >
              {savingPayout ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>{isEs ? "Aplicar" : "Apply"}</span>
            </button>
            {d.hasFinalPayoutOverride && (
              <button
                type="button"
                disabled={savingPayout}
                onClick={() => handleSavePayoutOverride(true)}
                className="h-10 px-2.5 rounded-xl bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[#475569] inline-flex items-center justify-center transition disabled:opacity-45 cursor-pointer"
                title={isEs ? "Restablecer total original" : "Reset to original total"}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {feedback && (
        <div className="px-3 py-2 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[11px] font-semibold text-[#065F46] flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Visual Revenue Distribution Bar */}
      {d.grossClientTotalCRC > 0 && (
        <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#334155]">
              {isEs ? "Distribución del Total Cobrado al Cliente" : "Client Revenue Distribution"}
            </span>
            <span className="font-mono tabular-nums text-[#64748B]">
              100% = {formatCRC(d.grossClientTotalCRC)}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#E2E8F0]">
            {piecesPct > 0 && (
              <div
                style={{ width: `${Math.min(100, piecesPct)}%` }}
                className="bg-[#334155] h-full"
                title={`${isEs ? "Piezas" : "Pieces"}: ${piecesPct}%`}
              />
            )}
            {shippingPct > 0 && (
              <div
                style={{ width: `${Math.min(100, shippingPct)}%` }}
                className="bg-[#0284C7] h-full"
                title={`${isEs ? "Envío" : "Shipping"}: ${shippingPct}%`}
              />
            )}
            {labourPct > 0 && (
              <div
                style={{ width: `${Math.min(100, labourPct)}%` }}
                className="bg-[#D97706] h-full"
                title={`${isEs ? "Mano de Obra / Consumibles" : "Labour / Extras"}: ${labourPct}%`}
              />
            )}
            {taxesPct > 0 && (
              <div
                style={{ width: `${Math.min(100, taxesPct)}%` }}
                className="bg-[#C02030] h-full"
                title={`${isEs ? "Impuestos Hacienda" : "Hacienda Taxes"}: ${taxesPct}%`}
              />
            )}
            {netProfitPct > 0 && (
              <div
                style={{ width: `${Math.min(100, netProfitPct)}%` }}
                className="bg-[#059669] h-full"
                title={`${isEs ? "Ganancia Neta" : "Net Profit"}: ${netProfitPct}%`}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#475569] font-medium">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#334155]" />
              {isEs ? "Piezas" : "Pieces"} ({piecesPct}%)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#0284C7]" />
              {isEs ? "Envío" : "Shipping"} ({shippingPct}%)
            </span>
            {labourPct > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#D97706]" />
                {isEs ? "M.O. / Extras" : "Labour / Extras"} ({labourPct}%)
              </span>
            )}
            {taxesPct > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#C02030]" />
                {isEs ? "Impuestos" : "Taxes"} ({taxesPct}%)
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-bold text-[#065F46]">
              <span className="w-2 h-2 rounded-full bg-[#059669]" />
              {isEs ? "Ganancia Neta" : "Net Profit"} ({d.netMarginPercent}%)
            </span>
          </div>
        </div>
      )}

      {/* Detailed Cost Rows */}
      <div className="space-y-2 text-xs">
        {/* 1. Pieces Cost (P_price) */}
        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Package className="w-3.5 h-3.5 text-[#475569] shrink-0" />
            <div className="min-w-0">
              <span className="font-bold text-[#0F172A] block">
                {isEs ? "Costo de Piezas (P_price)" : "Pieces Cost (P_price)"}
              </span>
              <span className="text-[10px] text-[#64748B] font-mono tabular-nums">
                {formatUSD(d.piecesCostUSD)} USD • {piecesPct}% {isEs ? "de venta" : "of sale"}
                {d.isCustomPartsCost ? (isEs ? " • Manual" : " • Manual") : ""}
              </span>
            </div>
          </div>
          <span className="font-mono tabular-nums font-bold text-[#0F172A] shrink-0">
            {fmtAmt(d.piecesCostCRC)}
          </span>
        </div>

        {/* 2. Shipping Cost (S_price) */}
        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Truck className="w-3.5 h-3.5 text-[#475569] shrink-0" />
            <div className="min-w-0">
              <span className="font-bold text-[#0F172A] block">
                {isEs ? "Costo de Envío / Flete (S_price)" : "Shipping / Freight Cost (S_price)"}
              </span>
              <span className="text-[10px] text-[#64748B] font-mono tabular-nums">
                {formatUSD(d.shippingCostUSD)} USD • {shippingPct}% {isEs ? "de venta" : "of sale"}
                {d.transportFeeClientCRC > 0
                  ? ` • ${isEs ? "Transporte cliente:" : "Client transport:"} ${formatCRC(
                      d.transportFeeClientCRC
                    )}`
                  : ""}
              </span>
            </div>
          </div>
          <span className="font-mono tabular-nums font-bold text-[#0F172A] shrink-0">
            {fmtAmt(d.shippingCostCRC)}
          </span>
        </div>

        {/* 3. Total Installation, Hours & Labour Cost Breakdown */}
        <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Wrench className="w-3.5 h-3.5 text-[#475569] shrink-0" />
              <div className="min-w-0">
                <span className="font-bold text-[#0F172A] block">
                  {isEs ? "Instalación Total y Horas" : "Total Installation & Hours"}
                </span>
                <span className="text-[10px] text-[#64748B] flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#94A3B8]" />
                    {isEs ? d.formattedHoursEs : d.formattedHoursEn}
                    {d.estimatedInstallMinutes > 0 ? ` (${d.estimatedInstallMinutes} min)` : ""}
                  </span>
                  {d.installHourlyRateCRC > 0 && (
                    <span className="text-[#0284C7] font-semibold">
                      • {formatCRC(d.installHourlyRateCRC)}/{isEs ? "h" : "hr"}
                    </span>
                  )}
                </span>
              </div>
            </div>
            <span className="font-mono tabular-nums font-bold text-[#0F172A] shrink-0">
              {fmtAmt(d.installationPriceCRC)}
            </span>
          </div>

          <div className="pl-6 pt-1.5 border-t border-[#E2E8F0]/80 grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px] text-[#64748B]">
            {d.includedInstallationValueCRC > 0 && (
              <span>
                {isEs ? "Incluido en piezas/combos:" : "Included in items/combos:"}{" "}
                <strong className="font-mono text-[#334155]">
                  {formatCRC(d.includedInstallationValueCRC)}
                </strong>
              </span>
            )}
            {d.extraPayableInstallationCRC > 0 && (
              <span>
                {isEs ? "Cobro adicional instalación:" : "Additional install charge:"}{" "}
                <strong className="font-mono text-[#334155]">
                  {formatCRC(d.extraPayableInstallationCRC)}
                </strong>
              </span>
            )}
            <span>
              {isEs ? "Mano de obra registrada:" : "Registered worker labour:"}{" "}
              <strong
                className={`font-mono ${
                  d.installationFullProfit ? "line-through text-[#94A3B8]" : "text-[#92400E]"
                }`}
              >
                {formatCRC(d.installLabourCostTotalCRC)}
              </strong>{" "}
              {d.installationFullProfit && (
                <span className="text-[#065F46] font-semibold">
                  ({isEs ? "0% descontado" : "0% deducted"})
                </span>
              )}
            </span>
            {d.installExtraPartsCostTotalCRC > 0 && (
              <span>
                {isEs ? "Insumos / repuestos extra:" : "Consumables / extra parts:"}{" "}
                <strong className="font-mono text-[#92400E]">
                  -{formatCRC(d.installExtraPartsCostTotalCRC)}
                </strong>
              </span>
            )}
          </div>
        </div>

        {/* Optional Order Discount Row */}
        {d.discountCRC > 0 && (
          <div className="p-2.5 rounded-xl bg-[#FEF2F2]/60 border border-[#FECACA] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#991B1B]">
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span className="font-bold">
                {isEs ? "Descuento Aplicado a la Orden" : "Order-Level Discount Applied"}
              </span>
            </div>
            <span className="font-mono tabular-nums font-bold text-[#991B1B]">
              -{formatCRC(d.discountCRC)}
            </span>
          </div>
        )}

        {/* 4. Taxes (IVA 13% & Renta 30% — supports FULL, PARTIAL per-tranche, and NONE) */}
        <div
          className={`p-2.5 rounded-xl border space-y-1 ${
            d.haciendaMode === "FULL"
              ? "bg-[#FFFBEB]/80 border-[#FDE68A]"
              : d.haciendaMode === "PARTIAL"
              ? "bg-[#EFF6FF]/60 border-[#BFDBFE]"
              : "bg-[#ECFDF5]/60 border-[#A7F3D0]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#0F172A]">
              {isEs ? "Impuesto IVA (13%):" : "VAT Tax (13%):"}
            </span>
            <span
              className={`font-mono tabular-nums font-bold text-right ${
                d.haciendaMode === "NONE" ? "text-[#065F46]" : "text-[#92400E]"
              }`}
            >
              {d.haciendaMode === "FULL"
                ? formatCRC(d.ivaPayableCRC)
                : d.haciendaMode === "PARTIAL"
                ? `${formatCRC(d.ivaPayableCRC)} (${isEs ? "+Ganancia" : "+Profit"} ${formatCRC(d.taxSavedProfitCRC)})`
                : `₡0 (${isEs ? "+Ganancia" : "+Profit"} ${formatCRC(d.taxSavedProfitCRC)})`}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#475569]">
              {d.haciendaMode === "PARTIAL"
                ? isEs
                  ? `Provisión Renta (30% sobre ${Math.round(d.trancheHacienda.haciendaShareRatio * 100)}% facturado):`
                  : `Income Tax / Renta (30% on ${Math.round(d.trancheHacienda.haciendaShareRatio * 100)}% invoiced):`
                : isEs
                ? "Provisión Renta (30%):"
                : "Income Tax / Renta (30%):"}
            </span>
            <span
              className={`font-mono tabular-nums font-bold ${
                d.rentaProvisionCRC > 0 ? "text-[#92400E]" : "text-[#065F46]"
              }`}
            >
              {d.rentaProvisionCRC > 0
                ? formatCRC(d.rentaProvisionCRC)
                : isEs
                ? "₡0 (No aplica)"
                : "₡0 (N/A)"}
            </span>
          </div>
        </div>
      </div>

      {/* NEW: Profit Origin Breakdown ("Where the profit comes from") */}
      <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[#0F172A] flex items-center gap-1.5">
            <PieChart className="w-3.5 h-3.5 text-[#059669]" />
            <span>
              {isEs ? "¿De dónde viene tu ganancia?" : "Where Your Profit Comes From"}
            </span>
          </span>
          <span className="text-[10px] font-mono tabular-nums font-semibold text-[#64748B]">
            100% = {formatCRC(d.effectiveProfitCRC)}
          </span>
        </div>

        <div className="space-y-2">
          {profitSources.map((src) => {
            const share = pctOfProfit(src.amountCRC);
            return (
              <div
                key={src.id}
                className="bg-white rounded-xl p-2.5 border border-[#E2E8F0] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${src.dotClass}`} />
                    <div className="min-w-0">
                      <span className="font-bold text-[#0F172A] block leading-snug">
                        {src.label}
                      </span>
                      <span className="text-[10px] text-[#64748B] block leading-snug">
                        {src.sublabel}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono tabular-nums font-bold text-[#0F172A] block">
                      +{fmtAmt(src.amountCRC)}
                    </span>
                    <span
                      className={`inline-block text-[9.5px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded border mt-0.5 ${src.badgeClass}`}
                    >
                      {share}%
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${src.dotClass}`}
                    style={{ width: `${Math.min(100, share)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* NEW: Collapsible Per-Item Profit Breakdown */}
      {d.itemBreakdown.length > 0 && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setShowItemBreakdown((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-[#0F172A] hover:bg-[#F8FAFC] transition cursor-pointer"
          >
            <span>
              {isEs
                ? `Ver desglose por producto / combo (${d.itemBreakdown.length})`
                : `View per-item profit breakdown (${d.itemBreakdown.length})`}
            </span>
            {showItemBreakdown ? (
              <ChevronUp className="w-4 h-4 text-[#64748B]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#64748B]" />
            )}
          </button>

          {showItemBreakdown && (
            <div className="border-t border-[#E2E8F0] divide-y divide-[#E2E8F0] max-h-72 overflow-y-auto">
              {d.itemBreakdown.map((line, i) => (
                <div key={`${line.sku}-${i}`} className="p-3 text-[11px] space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-[#0F172A] block break-words leading-snug">
                        {line.quantity}× {getLocalizedItemName(line, lang)}
                      </span>
                      <span className="text-[10px] font-mono text-[#64748B]">
                        SKU: {line.sku}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono tabular-nums font-bold text-[#065F46] block">
                        +{formatCRC(line.estimatedProfitCRC)}
                      </span>
                      <span className="text-[9.5px] font-mono text-[#64748B]">
                        {line.marginPercent}% {isEs ? "margen" : "margin"}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono tabular-nums text-[#64748B]">
                    <span>
                      {isEs ? "Venta:" : "Sale:"} {formatCRC(line.saleTotalCRC)}
                    </span>
                    <span>P: {formatCRC(line.piecesCostCRC)}</span>
                    <span>S: {formatCRC(line.shippingCostCRC)}</span>
                    {line.installValueCRC > 0 && (
                      <span>
                        {isEs ? "Inst:" : "Inst:"} {formatCRC(line.installValueCRC)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. Executive Total Profit Summary */}
      <div className="p-4 rounded-2xl bg-[#0F172A] text-white space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-300 gap-2">
          <span>
            {d.hasFinalPayoutOverride
              ? isEs
                ? "Monto Final Real (*un):"
                : "Final Actual Payout (*un):"
              : isEs
              ? "Total Venta Cliente:"
              : "Client Gross Total:"}
          </span>
          <span className="font-mono tabular-nums font-bold text-white text-right">
            {d.hasFinalPayoutOverride && (
              <span className="text-[10px] text-slate-400 line-through font-normal mr-1.5">
                {fmtAmt(d.originalClientTotalCRC)}
              </span>
            )}
            {fmtAmt(d.grossClientTotalCRC)}{" "}
            <span className="text-[10px] text-slate-400 font-normal">
              ({activeCurrency === "USD" ? formatCRC(d.grossClientTotalCRC) : formatUSD(d.grossClientTotalUSD)})
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-300">
          <span>{isEs ? "Costos Directos Totales:" : "Total Direct Costs:"}</span>
          <span className="font-mono tabular-nums font-semibold text-slate-200">
            -{fmtAmt(d.totalDirectCostsCRC)}{" "}
            <span className="text-[10px] text-slate-400 font-normal">
              ({pctOfGross(d.totalDirectCostsCRC)}%)
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-700 gap-2">
          <span className="font-extrabold flex items-center gap-1.5 text-emerald-400 text-xs sm:text-sm">
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>
              {d.haciendaRegistered
                ? isEs
                  ? "Ganancia Bruta (antes Renta):"
                  : "Gross Profit (pre-Renta):"
                : isEs
                ? "Ganancia Total Real (con IVA):"
                : "Total Real Profit (incl. VAT):"}
            </span>
          </span>
          <div className="text-right shrink-0">
            <span className="font-mono tabular-nums font-black text-sm sm:text-base text-emerald-400 block">
              {fmtAmt(d.effectiveProfitCRC)}
            </span>
            <span className="text-[10px] font-mono tabular-nums text-emerald-300/80 block">
              {activeCurrency === "USD"
                ? formatCRC(d.effectiveProfitCRC)
                : `${formatUSD(d.effectiveProfitUSD)} USD`}{" "}
              • {d.profitMarginPercent}%
            </span>
          </div>
        </div>

        {d.haciendaRegistered && (
          <div className="flex items-center justify-between text-xs text-slate-200 pt-1.5 border-t border-slate-800">
            <span>{isEs ? "Efectivo Neto (después de Renta 30%):" : "Net Cash (after 30% Renta):"}</span>
            <span className="font-mono tabular-nums font-bold text-white">
              {fmtAmt(d.netCashAfterTaxCRC)}{" "}
              <span className="text-[10px] text-slate-400 font-normal">
                ({d.netMarginPercent}%)
              </span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
