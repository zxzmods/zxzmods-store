"use client";

export const dynamic = "force-dynamic";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { COMPANY_CONFIG } from "@/config/company";
import { Printer, ArrowLeft, AlertCircle } from "lucide-react";

const ibmSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-zxz-sans",
  display: "swap",
});

const ibmMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-zxz-mono",
  display: "swap",
});

function FinancialReportPdfInner() {
  const searchParams = useSearchParams();
  const monthsQuery = searchParams?.get("months") || "";
  const currencyParam = searchParams?.get("currency") === "USD" ? "USD" : "CRC";
  const langParam = searchParams?.get("lang") === "en" ? "en" : "es";

  const [selectedLang, setSelectedLang] = useState<"es" | "en">(langParam);
  const [currency, setCurrency] = useState<"CRC" | "USD">(currencyParam);
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [companyInfo, setCompanyInfo] = useState({
    legalName: COMPANY_CONFIG.legalName,
    cedulaJuridica: COMPANY_CONFIG.cedulaJuridica,
    phone: COMPANY_CONFIG.contact.phone,
    addressEs: COMPANY_CONFIG.location.addressEs,
    addressEn: COMPANY_CONFIG.location.addressEn,
  });

  const isEs = selectedLang === "es";

  useEffect(() => {
    let mounted = true;
    const qs = monthsQuery
      ? `months=${encodeURIComponent(monthsQuery)}`
      : `month=${new Date().getMonth() + 1}&year=${new Date().getFullYear()}`;

    fetch(`/api/finances/monthly-status?${qs}`, { cache: "no-store" })
      .then(async (r) => {
        const json = await r.json();
        if (!mounted) return;
        if (r.ok && json.success) {
          setData(json);
        } else {
          setError(
            json.error ||
              (isEs
                ? "Acceso autorizado únicamente para sesión Master en Backdoor."
                : "Authorized for Master Backdoor session only.")
          );
        }
      })
      .catch(() => {
        if (mounted) {
          setError(
            isEs
              ? "Error de conexión al generar el reporte fiscal."
              : "Network error generating tax report."
          );
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    fetch("/api/location", { cache: "no-store" })
      .then((r) => r.json())
      .then((res) => {
        if (!mounted || !res?.success || !res?.data) return;
        const w = res.data;
        setCompanyInfo((prev) => ({
          legalName: w.legalName ? String(w.legalName).trim() : prev.legalName,
          cedulaJuridica:
            w.cedulaJuridica !== undefined && w.cedulaJuridica !== null
              ? String(w.cedulaJuridica).trim()
              : prev.cedulaJuridica,
          phone: w.phone ? String(w.phone).trim() : prev.phone,
          addressEs: w.addressEs ? String(w.addressEs).trim() : prev.addressEs,
          addressEn: w.addressEn ? String(w.addressEn).trim() : prev.addressEn,
        }));
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [monthsQuery, isEs]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] py-8 px-4">
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="zxz-skeleton h-10 w-48" />
          <div className="zxz-card p-8 space-y-5">
            <div className="zxz-skeleton h-14 w-full" />
            <div className="zxz-skeleton h-36 w-full" />
            <div className="zxz-skeleton h-48 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="zxz-card p-8 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#0F172A]">
            {isEs ? "Reporte No Disponible" : "Report Unavailable"}
          </h2>
          <p className="text-xs text-[#64748B]">{error}</p>
          <Link href="/sys-control" className="zxz-btn-obsidian">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isEs ? "Volver a Backdoor" : "Back to Backdoor"}</span>
          </Link>
        </div>
      </div>
    );
  }

  const rate = data.exchangeRate || 455.21;
  const isUSD = currency === "USD";
  const prefix = isUSD ? "$" : "₡";
  const fmt = (crc: number) => {
    const val = isUSD ? Number(((crc || 0) / rate).toFixed(2)) : Math.round(crc || 0);
    return `${prefix}${val.toLocaleString("en-US", {
      minimumFractionDigits: isUSD ? 2 : 0,
      maximumFractionDigits: isUSD ? 2 : 0,
    })}`;
  };

  const m = data.metrics;
  const tc = data.taxComparator;
  const breakdown: any[] = data.selectedMonthsBreakdown || [];
  const shippingEntries: any[] = data.shippingEntries || [];
  const transactions: any[] = data.transactions || [];

  const periodLabel =
    breakdown.length === 1
      ? isEs
        ? breakdown[0].labelEs
        : breakdown[0].labelEn
      : breakdown.length > 1
      ? `${isEs ? breakdown[0].labelEs : breakdown[0].labelEn} — ${
          isEs
            ? breakdown[breakdown.length - 1].labelEs
            : breakdown[breakdown.length - 1].labelEn
        } (${breakdown.length} ${isEs ? "meses" : "months"})`
      : m.monthYear;

  const generatedDateStr = new Date().toLocaleDateString(isEs ? "es-CR" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="min-h-screen bg-[#F8FAFC] print:bg-white py-6 px-3 sm:px-6 text-xs text-[#0F172A]">
      <style jsx global>{`
        @media print {
          .no-print {
            display: none !important;
          }
          body {
            background: #ffffff !important;
          }
        }
      `}</style>

      {/* Top Toolbar (Hidden when printing) */}
      <div className="max-w-4xl mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 no-print">
        <Link href="/sys-control" className="zxz-btn-secondary !min-h-9 !px-3">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isEs ? "Volver a Backdoor" : "Back to Backdoor"}</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border border-[#CBD5E1] rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setCurrency("CRC")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                currency === "CRC" ? "bg-[#0F172A] text-white" : "text-[#64748B]"
              }`}
            >
              ₡ CRC
            </button>
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                currency === "USD" ? "bg-[#0F172A] text-white" : "text-[#64748B]"
              }`}
            >
              $ USD
            </button>
          </div>

          <div className="inline-flex bg-white border border-[#CBD5E1] rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setSelectedLang("es")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                isEs ? "bg-[#0F172A] text-white" : "text-[#64748B]"
              }`}
            >
              ES
            </button>
            <button
              type="button"
              onClick={() => setSelectedLang("en")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                !isEs ? "bg-[#0F172A] text-white" : "text-[#64748B]"
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="zxz-btn-primary !min-h-9 !px-4"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isEs ? "Imprimir / Guardar PDF" : "Print / Save PDF"}</span>
          </button>
        </div>
      </div>

      {/* Printable Report Document */}
      <div className="max-w-4xl mx-auto bg-white border border-[#E2E8F0] rounded-2xl print:border-none print:rounded-none print:shadow-none shadow-sm overflow-hidden">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b-2 border-[#0F172A] flex flex-col sm:flex-row justify-between items-start gap-3">
          <div>
            <h1 className="text-lg font-bold tracking-tight uppercase text-[#0F172A]">
              ZXZ <span className="text-[#C02030]">MODS</span> COSTA RICA
            </h1>
            <p className="text-xs text-[#334155] font-medium mt-0.5">
              ZxZ Mods
              {companyInfo.cedulaJuridica ? ` • Cédula: ${companyInfo.cedulaJuridica}` : ""}
              {companyInfo.legalName ? (
                <span className="text-[11px] text-[#64748B]"> ({companyInfo.legalName})</span>
              ) : null}
            </p>
            <p className="text-[11px] text-[#64748B]">
              {isEs ? companyInfo.addressEs : companyInfo.addressEn} • {companyInfo.phone}
            </p>
          </div>

          <div className="sm:text-right">
            <span className="inline-block px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#F1F5F9] text-[#0F172A] border border-[#CBD5E1]">
              {isEs
                ? "Reporte Financiero y Comparador Fiscal"
                : "Financial & Tax Comparator Report"}
            </span>
            <div className="font-bold text-sm text-[#0F172A] mt-1">{periodLabel}</div>
            <div className="text-[10px] font-mono text-[#64748B]">
              {isEs ? "Emitido:" : "Generated:"} {generatedDateStr} • TC: ₡{rate}
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {/* Executive KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <span className="text-[10px] uppercase font-semibold text-[#64748B] block">
                {isEs ? "Ingresos Confirmados (Neto)" : "Confirmed Net Sales"}
              </span>
              <span className="text-base font-mono font-bold text-[#0F172A] block mt-0.5">
                {fmt(m.totalSalesSubtotal)}
              </span>
              <span className="text-[10px] font-mono text-[#64748B]">
                {isEs ? "Bruto:" : "Gross:"} {fmt(m.grossIncomeWithVat)}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <span className="text-[10px] uppercase font-semibold text-[#64748B] block">
                {isEs ? "Costos Reales + Gastos" : "Real Costs + Expenses"}
              </span>
              <span className="text-base font-mono font-bold text-[#0F172A] block mt-0.5">
                {fmt(m.totalCogsSubtotal)}
              </span>
              <span className="text-[10px] font-mono text-[#64748B]">
                {isEs ? "Envío Neto:" : "Net Ship:"} {fmt(m.realShippingNetCRC)}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
              <span className="text-[10px] uppercase font-semibold text-[#065F46] block">
                {isEs ? "Impuestos Positivos (A Favor)" : "Positive Taxes (In Favor)"}
              </span>
              <span className="text-base font-mono font-bold text-[#065F46] block mt-0.5">
                +{fmt(tc.positiveTaxesInFavor.totalPositiveTaxesCRC)}
              </span>
              <span className="text-[10px] font-mono text-[#065F46]">
                {isEs ? "Envíos:" : "Shipping:"}{" "}
                {fmt(tc.positiveTaxesInFavor.shippingTaxInFavorCRC)}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#F8FAFC] border-l-2 border-l-[#C02030] border border-[#E2E8F0]">
              <span className="text-[10px] uppercase font-semibold text-[#64748B] block">
                {isEs ? "Efectivo Distribuible Neto" : "Net Distributable Cash"}
              </span>
              <span className="text-base font-mono font-bold text-[#0F172A] block mt-0.5">
                {fmt(m.partnerDistributableCash)}
              </span>
              <span className="text-[10px] font-mono text-[#64748B]">
                {isEs ? "Utilidad post-impuestos" : "Post-tax net profit"}
              </span>
            </div>
          </div>

          {/* TAX COMPARATOR SECTION */}
          <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#0F172A] text-white flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider">
                {isEs
                  ? "1. Comparador de Impuestos (Por Pagar vs. Impuestos Positivos a Favor)"
                  : "1. Tax Comparator (Taxes to Pay vs. Positive Taxes in Favor)"}
              </span>
              <span className="text-[10px] font-mono text-slate-300">Hacienda Costa Rica</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
              {/* Left: Taxes to Pay */}
              <div className="p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase text-[#991B1B]">
                  {isEs ? "Impuestos Generados / Por Pagar" : "Generated Taxes / To Pay"}
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#334155]">
                    {isEs ? "IVA 13% sobre Ventas Hacienda:" : "13% VAT on Hacienda Sales:"}
                  </span>
                  <span className="font-mono font-semibold">
                    {fmt(tc.taxesToPay.salesIvaPayableCRC)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#334155]">
                    {isEs ? "Provisión Impuesto Renta (30%):" : "Income Tax Provision (30%):"}
                  </span>
                  <span className="font-mono font-semibold">
                    {fmt(tc.taxesToPay.incomeTaxRentaCRC)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#E2E8F0] flex justify-between font-bold text-xs text-[#991B1B]">
                  <span>
                    {isEs ? "Total Impuestos Brutos Generados:" : "Total Gross Taxes Generated:"}
                  </span>
                  <span className="font-mono">{fmt(tc.taxesToPay.totalTaxesGeneratedCRC)}</span>
                </div>
              </div>

              {/* Right: Positive Taxes in Favor */}
              <div className="p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase text-[#065F46]">
                  {isEs
                    ? "Impuestos Positivos / Créditos a Favor"
                    : "Positive Taxes / Credits in Favor"}
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#334155]">
                    {isEs
                      ? "IVA 13% a Favor por Envíos Reales (Shipping):"
                      : "13% VAT Credit from Real Shipping:"}
                  </span>
                  <span className="font-mono font-semibold text-[#065F46]">
                    +{fmt(tc.positiveTaxesInFavor.shippingTaxInFavorCRC)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#334155]">
                    {isEs
                      ? "IVA 13% Facturas de Gastos Registrados:"
                      : "13% VAT from Registered Expense Invoices:"}
                  </span>
                  <span className="font-mono font-semibold text-[#065F46]">
                    +{fmt(tc.positiveTaxesInFavor.expensesIvaInFavorCRC)}
                  </span>
                </div>
                {tc.positiveTaxesInFavor.productLocalTaxInFavorCRC > 0 && (
                  <div className="flex justify-between text-xs">
                    <span className="text-[#334155]">
                      {isEs ? "IVA Compras Locales CR:" : "Local CR Purchases VAT:"}
                    </span>
                    <span className="font-mono font-semibold text-[#065F46]">
                      +{fmt(tc.positiveTaxesInFavor.productLocalTaxInFavorCRC)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-[#E2E8F0] flex justify-between font-bold text-xs text-[#065F46]">
                  <span>
                    {isEs ? "Total Impuestos Positivos a Favor:" : "Total Positive Tax Credits:"}
                  </span>
                  <span className="font-mono">
                    +{fmt(tc.positiveTaxesInFavor.totalPositiveTaxesCRC)}
                  </span>
                </div>
              </div>
            </div>

            {/* Net Tax Resolution Footer */}
            <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <span className="text-[#64748B]">
                  {tc.netBalance.ivaCreditCarryoverCRC > 0
                    ? isEs
                      ? "Saldo de IVA a Favor Acumulado:"
                      : "Accumulated VAT Credit Carryover:"
                    : isEs
                    ? "IVA Neto por Cancelar (Ventas - Créditos):"
                    : "Net VAT Payable (Sales - Credits):"}{" "}
                </span>
                <strong
                  className={`font-mono ${
                    tc.netBalance.ivaCreditCarryoverCRC > 0
                      ? "text-[#065F46]"
                      : "text-[#0F172A]"
                  }`}
                >
                  {tc.netBalance.ivaCreditCarryoverCRC > 0
                    ? `+${fmt(tc.netBalance.ivaCreditCarryoverCRC)}`
                    : fmt(tc.netBalance.netIvaPayableCRC)}
                </strong>
              </div>

              <div className="font-bold text-sm text-[#0F172A]">
                {isEs
                  ? "TOTAL NETO A CANCELAR HACIENDA (IVA Neto + Renta): "
                  : "NET TOTAL DUE TO HACIENDA (Net VAT + Income Tax): "}
                <span className="font-mono text-[#C02030]">
                  {fmt(tc.netBalance.totalNetTaxToPayHaciendaCRC)}
                </span>
              </div>
            </div>
          </div>

          {/* MULTI-MONTH BREAKDOWN TABLE */}
          {breakdown.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                {isEs
                  ? "2. Desglose Comparativo por Mes Seleccionado"
                  : "2. Selected Months Comparative Breakdown"}
              </h3>
              <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase text-[10px]">
                      <th className="py-2 px-3">{isEs ? "Mes" : "Month"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "Ventas Netas" : "Net Sales"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "Costo Piezas" : "Parts Cost"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "Envío Real" : "Real Ship"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "Imp. a Pagar" : "Taxes Due"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "Imp. a Favor" : "Tax Credit"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "Efectivo Neto" : "Net Cash"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                    {breakdown.map((row) => (
                      <tr key={row.monthKey}>
                        <td className="py-2 px-3 font-sans font-semibold text-[#0F172A]">
                          {isEs ? row.labelEs : row.labelEn}
                        </td>
                        <td className="py-2 px-3 text-right">{fmt(row.totalSalesSubtotal)}</td>
                        <td className="py-2 px-3 text-right">{fmt(row.partsCostSubtotal)}</td>
                        <td className="py-2 px-3 text-right">{fmt(row.realShippingGrossCRC)}</td>
                        <td className="py-2 px-3 text-right text-[#991B1B]">
                          {fmt(row.totalTaxesToPayGeneratedCRC)}
                        </td>
                        <td className="py-2 px-3 text-right text-[#065F46]">
                          +{fmt(row.totalPositiveTaxesInFavorCRC)}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-[#0F172A]">
                          {fmt(row.partnerDistributableCash)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* REAL SHIPPING ENTRIES & TAX IN FAVOR TABLE */}
          {shippingEntries.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                {isEs
                  ? "3. Detalle de Envíos Reales Registrados e Impuesto a Favor"
                  : "3. Registered Real Shipments & Positive VAT Credit"}
              </h3>
              <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase text-[10px]">
                      <th className="py-2 px-3">{isEs ? "Fecha" : "Date"}</th>
                      <th className="py-2 px-3">{isEs ? "Orden" : "Order"}</th>
                      <th className="py-2 px-3">{isEs ? "Courier / Guía" : "Courier / Ref"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "Peso" : "Weight"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "Envío Total" : "Gross Ship"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "IVA a Favor" : "VAT Credit"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                    {shippingEntries.map((se) => (
                      <tr key={se.id}>
                        <td className="py-2 px-3">
                          {new Date(se.paidAt).toLocaleDateString(isEs ? "es-CR" : "en-US")}
                        </td>
                        <td className="py-2 px-3 font-bold">#{se.orderNumber}</td>
                        <td className="py-2 px-3 font-sans">
                          {se.supplierName || "Courier"}
                          {se.invoiceOrTrackingRef ? ` • ${se.invoiceOrTrackingRef}` : ""}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {se.weightLb ? `${se.weightLb} lb` : "—"}
                        </td>
                        <td className="py-2 px-3 text-right">{fmt(se.amountCRC)}</td>
                        <td className="py-2 px-3 text-right font-bold text-[#065F46]">
                          +{fmt(se.taxInFavorCRC)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* MANUAL EXPENSES TABLE */}
          {transactions.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                {isEs
                  ? "4. Facturas de Gastos Operativos y Logísticos"
                  : "4. Operational & Logistics Expense Invoices"}
              </h3>
              <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase text-[10px]">
                      <th className="py-2 px-3">{isEs ? "Fecha" : "Date"}</th>
                      <th className="py-2 px-3">{isEs ? "Descripción" : "Description"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "Total" : "Total"}</th>
                      <th className="py-2 px-3 text-right">{isEs ? "IVA a Favor" : "VAT Credit"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                    {transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2 px-3">
                          {new Date(tx.date).toLocaleDateString(isEs ? "es-CR" : "en-US")}
                        </td>
                        <td className="py-2 px-3 font-sans">
                          {tx.description || tx.type}
                          {tx.onlyVatCredit
                            ? isEs
                              ? " (Solo crédito IVA)"
                              : " (VAT credit only)"
                            : ""}
                        </td>
                        <td className="py-2 px-3 text-right">{fmt(tx.totalAmount)}</td>
                        <td className="py-2 px-3 text-right font-bold text-[#065F46]">
                          +{fmt(tx.ivaAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function FinancialReportPdfPage() {
  return (
    <div className={`${ibmSans.variable} ${ibmMono.variable} zxz-backdoor-root`}>
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#F8FAFC] py-8 px-4">
            <div className="max-w-4xl mx-auto zxz-card p-8 space-y-4">
              <div className="zxz-skeleton h-12 w-full" />
              <div className="zxz-skeleton h-48 w-full" />
            </div>
          </div>
        }
      >
        <FinancialReportPdfInner />
      </Suspense>
    </div>
  );
}
