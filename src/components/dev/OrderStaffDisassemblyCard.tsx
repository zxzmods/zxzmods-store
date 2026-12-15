"use client";

import React, { useState, useMemo } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { formatCRC, formatUSD } from "@/lib/i18n";
import { computeOrderFullDisassembly } from "@/lib/orderFinancials";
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
} from "lucide-react";

interface OrderStaffDisassemblyCardProps {
  order: any;
  catalogProducts: any[];
  catalogCombos?: any[];
  sellRate?: number;
  liveItems?: any[];
  liveTotalCRC?: number;
  liveCustomPartsCostCRC?: number | null;
  onOrderUpdated?: (updatedOrder: any) => void;
}

/**
 * BACKDOOR STAFF-ONLY COMPONENT (NEVER RENDERED TO CLIENTS)
 * Displays complete order price disassembly:
 * Pieces Cost (P_price), Shipping Cost (S_price), Total Installation Price & Estimated Hours,
 * Profit, Taxes (IVA 13% & Renta 30%), and the Hacienda Registration toggle.
 */
export function OrderStaffDisassemblyCard({
  order,
  catalogProducts,
  catalogCombos = [],
  sellRate = 455.21,
  liveItems,
  liveTotalCRC,
  liveCustomPartsCostCRC,
  onOrderUpdated,
}: OrderStaffDisassemblyCardProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [savingHacienda, setSavingHacienda] = useState(false);
  const [optimisticHacienda, setOptimisticHacienda] = useState<boolean | undefined>(undefined);
  const [feedback, setFeedback] = useState<string | null>(null);

  const d = useMemo(
    () =>
      computeOrderFullDisassembly(order, catalogProducts, catalogCombos, sellRate, {
        items: liveItems,
        totalCRC: liveTotalCRC,
        customPartsCostCRC: liveCustomPartsCostCRC,
        haciendaRegistered: optimisticHacienda,
      }),
    [
      order,
      catalogProducts,
      catalogCombos,
      sellRate,
      liveItems,
      liveTotalCRC,
      liveCustomPartsCostCRC,
      optimisticHacienda,
    ]
  );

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

  return (
    <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Calculator className="w-3.5 h-3.5" />
          </div>
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              {isEs ? "Desglose Interno de Costos (Solo Staff)" : "Internal Price Disassembly (Staff Only)"}
            </h3>
            <p className="text-[10px] text-slate-500">
              {isEs ? "Visible únicamente en Backdoor — oculto para clientes" : "Backdoor staff only — hidden from clients"}
            </p>
          </div>
        </div>
        <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
          STAFF
        </span>
      </div>

      {/* Hacienda Registration Toggle (Backdoor Only) */}
      <div
        className={`p-3 rounded-2xl border transition-all ${
          d.haciendaRegistered
            ? "bg-blue-50/70 border-blue-200"
            : "bg-emerald-50/70 border-emerald-200"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Landmark
              className={`w-4 h-4 shrink-0 ${
                d.haciendaRegistered ? "text-[#1E3A8A]" : "text-emerald-700"
              }`}
            />
            <div className="min-w-0">
              <span className="text-xs font-extrabold text-slate-900 block">
                {isEs ? "Registrar en Hacienda" : "Register with Hacienda"}
              </span>
              <span className="text-[10px] text-slate-600 block leading-snug">
                {d.haciendaRegistered
                  ? isEs
                    ? "Declarada: aplica IVA 13% y suma a Renta (30%)."
                    : "Declared: applies 13% VAT and adds to Income Tax (30%)."
                  : isEs
                  ? "No declarada: impuestos pasan 100% a ganancia y ₡0 a Renta."
                  : "Not declared: all taxes become full profit & ₡0 Income Tax."}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={savingHacienda}
            onClick={handleToggleHacienda}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
              d.haciendaRegistered ? "bg-[#1E3A8A]" : "bg-slate-300"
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

        {feedback && (
          <div className="mt-2 pt-1.5 border-t border-slate-200/70 text-[10px] font-bold text-slate-700 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}
      </div>

      {/* Disassembly Rows */}
      <div className="space-y-2 text-xs">
        {/* 1. Pieces Cost (P_price) */}
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Package className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            <div>
              <span className="font-bold text-slate-800 block">
                {isEs ? "Costo de Piezas (P_price)" : "Pieces Cost (P_price)"}
              </span>
              <span className="text-[10px] text-slate-500 font-mono">
                {formatUSD(d.piecesCostUSD)} USD
                {d.isCustomPartsCost ? (isEs ? " • Manual" : " • Manual") : ""}
              </span>
            </div>
          </div>
          <span className="font-mono font-extrabold text-slate-900">
            {formatCRC(d.piecesCostCRC)}
          </span>
        </div>

        {/* 2. Shipping Cost (S_price) */}
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Truck className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            <div>
              <span className="font-bold text-slate-800 block">
                {isEs ? "Costo de Envío / Flete (S_price)" : "Shipping / Freight Cost (S_price)"}
              </span>
              <span className="text-[10px] text-slate-500 font-mono">
                {formatUSD(d.shippingCostUSD)} USD
                {d.transportFeeClientCRC > 0
                  ? ` • ${isEs ? "Transporte cliente:" : "Client transport:"} ${formatCRC(d.transportFeeClientCRC)}`
                  : ""}
              </span>
            </div>
          </div>
          <span className="font-mono font-extrabold text-slate-900">
            {formatCRC(d.shippingCostCRC)}
          </span>
        </div>

        {/* 3. Total Installation Price & Estimated Hours */}
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Wrench className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            <div>
              <span className="font-bold text-slate-800 block">
                {isEs ? "Instalación Total y Horas" : "Total Installation & Hours"}
              </span>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 font-mono">
                <Clock className="w-3 h-3 text-slate-400" />
                <span>
                  {isEs ? d.formattedHoursEs : d.formattedHoursEn}
                  {d.estimatedInstallMinutes > 0 ? ` (${d.estimatedInstallMinutes} min)` : ""}
                </span>
              </span>
              {d.includedInstallationValueCRC > 0 && (
                <span className="text-[9.5px] text-slate-500 block mt-0.5">
                  {isEs
                    ? `Incluido en piezas/combos: ${formatCRC(d.includedInstallationValueCRC)} • Adicional: ${formatCRC(d.extraPayableInstallationCRC)}`
                    : `Included in items/combos: ${formatCRC(d.includedInstallationValueCRC)} • Additional: ${formatCRC(d.extraPayableInstallationCRC)}`}
                </span>
              )}
            </div>
          </div>
          <span className="font-mono font-extrabold text-slate-900">
            {formatCRC(d.installationPriceCRC)}
          </span>
        </div>

        {/* 4. Taxes (IVA 13% & Renta 30%) */}
        <div
          className={`p-2.5 rounded-xl border space-y-1 ${
            d.haciendaRegistered
              ? "bg-amber-50/70 border-amber-200"
              : "bg-emerald-50/60 border-emerald-200"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800">
              {isEs ? "Impuesto IVA (13%):" : "VAT Tax (13%):"}
            </span>
            <span
              className={`font-mono font-extrabold ${
                d.haciendaRegistered ? "text-amber-900" : "text-emerald-700"
              }`}
            >
              {d.haciendaRegistered
                ? formatCRC(d.ivaPayableCRC)
                : `₡0 (${isEs ? "+Ganancia" : "+Profit"} ${formatCRC(d.includedIvaCRC)})`}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-600">
              {isEs ? "Provisión Renta (30%):" : "Income Tax / Renta (30%):"}
            </span>
            <span
              className={`font-mono font-bold ${
                d.haciendaRegistered ? "text-amber-900" : "text-emerald-700"
              }`}
            >
              {d.haciendaRegistered ? formatCRC(d.rentaProvisionCRC) : "₡0 (No aplica)"}
            </span>
          </div>
        </div>

        {/* 5. Total Profit Highlight */}
        <div className="p-3 rounded-2xl bg-slate-900 text-white space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span>{isEs ? "Total Venta Cliente:" : "Client Gross Total:"}</span>
            <span className="font-mono font-bold">{formatCRC(d.grossClientTotalCRC)}</span>
          </div>
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-700">
            <span className="font-extrabold flex items-center gap-1.5 text-emerald-400">
              <TrendingUp className="w-4 h-4" />
              <span>
                {d.haciendaRegistered
                  ? isEs ? "Ganancia Bruta (antes Renta):" : "Gross Profit (pre-Renta):"
                  : isEs ? "Ganancia Total Real (con IVA):" : "Total Real Profit (incl. VAT):"}
              </span>
            </span>
            <span className="font-mono font-black text-sm text-emerald-400">
              {formatCRC(d.effectiveProfitCRC)}
            </span>
          </div>
          {d.haciendaRegistered && (
            <div className="flex items-center justify-between text-[11px] text-slate-300 pt-0.5">
              <span>{isEs ? "Efectivo Neto (después de Renta):" : "Net Cash (after Renta):"}</span>
              <span className="font-mono font-bold text-white">
                {formatCRC(d.netCashAfterTaxCRC)}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
