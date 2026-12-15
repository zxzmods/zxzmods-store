"use client";

export const dynamic = "force-dynamic";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useLanguage } from "@/context/LanguageContext";
import { Skeleton } from "@/components/ui/Skeleton";
import { COMPANY_CONFIG } from "@/config/company";
import { formatCRC, formatUSD, convertCRCToUSD } from "@/lib/i18n";
import { trimDocSku } from "@/lib/utils";
import { extractLastPayment } from "@/lib/splitPayment";
import {
  extractReceiptItems,
  getServiceTypeLabel,
  resolveDeliveryEstimateLabel,
  ReceiptOrderData,
} from "@/lib/orderReceipt";
import { generateLastPaymentAgreementText } from "@/lib/lastPaymentAgreement";
import {
  computeOrderInstallationSummary,
  resolveEffectiveLastPaymentAmounts,
  resolveOrderDiscountCRC,
  formatOrderDiscountLabel,
} from "@/lib/orderFinancials";
import {
  Printer,
  ArrowLeft,
  Copy,
  Link2,
  Check,
  ShieldAlert,
  AlertCircle,
} from "lucide-react";

export default function LastPaymentAgreementPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const orderId = (params?.id as string) || "";
  const queryLang = searchParams?.get("lang") as "es" | "en" | null;
  const claimToken = searchParams?.get("token") || "";

  const { lang: appLang } = useLanguage();
  const [selectedLang, setSelectedLang] = useState<"es" | "en">(queryLang || appLang || "es");
  const isEs = selectedLang === "es";

  const [order, setOrder] = useState<ReceiptOrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedMode, setCopiedMode] = useState<"text" | "link" | null>(null);
  const [sellRate, setSellRate] = useState<number>(455.21);
  const [companyInfo, setCompanyInfo] = useState({
    legalName: COMPANY_CONFIG.legalName,
    cedulaJuridica: COMPANY_CONFIG.cedulaJuridica,
    phone: COMPANY_CONFIG.contact.phone,
    addressEs: COMPANY_CONFIG.location.addressEs,
    addressEn: COMPANY_CONFIG.location.addressEn,
  });

  useEffect(() => {
    if (!orderId) return;
    let mounted = true;
    const tokenQuery = claimToken ? `?token=${encodeURIComponent(claimToken)}` : "";
    fetch(`/api/orders/${orderId}${tokenQuery}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!mounted) return;
        if (data?.success && data.order) {
          setOrder(data.order);
        } else {
          setError(data?.error || (isEs ? "No se pudo cargar el acuerdo." : "Failed to load agreement."));
        }
      })
      .catch(() => {
        if (mounted) {
          setError(isEs ? "Error de conexión al cargar el acuerdo." : "Network error loading agreement.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    fetch("/api/exchange-rate", { cache: "no-store" })
      .then((r) => r.json())
      .then((res) => {
        if (mounted && res?.data?.rate && res.data.rate > 300) {
          setSellRate(Number(res.data.rate));
        }
      })
      .catch(() => {});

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
  }, [orderId, claimToken, isEs]);

  const resolvedLp = useMemo(
    () => (order ? resolveEffectiveLastPaymentAmounts(order) : null),
    [order]
  );
  const lp = resolvedLp?.lp || null;
  const lpInstall = resolvedLp?.installSummary || (order ? computeOrderInstallationSummary(order) : null);
  const items = useMemo(() => (order ? extractReceiptItems(order) : []), [order]);
  const deliveryEstimate = useMemo(
    () => (order ? resolveDeliveryEstimateLabel(order, selectedLang) : ""),
    [order, selectedLang]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 py-8 px-3">
        <div className="max-w-2xl mx-auto space-y-4">
          <Skeleton className="h-9 w-44 bg-slate-200 rounded-xl" />
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
            <Skeleton className="h-12 w-full bg-slate-200 rounded-lg" />
            <Skeleton className="h-24 w-full bg-slate-100 rounded-lg" />
            <Skeleton className="h-36 w-full bg-slate-100 rounded-lg" />
            <Skeleton className="h-28 w-full bg-slate-100 rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !order || !lp) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-black text-slate-900">
            {isEs ? "Acuerdo Last Payment No Disponible" : "Last Payment Agreement Unavailable"}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {error ||
              (isEs
                ? "Esta orden no se encuentra bajo la modalidad Last Payment (Pago Final)."
                : "This order is not configured under the Last Payment plan.")}
          </p>
          <Link
            href={claimToken ? `/pedidos/reclamar/${claimToken}` : `/pedidos/${orderId}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isEs ? "Volver a la orden" : "Back to order"}</span>
          </Link>
        </div>
      </div>
    );
  }

  const customerName =
    order.customerName || order.user?.displayName || (isEs ? "Cliente" : "Customer");
  const customerEmail = order.guestEmail || order.user?.email || "N/A";
  const customerPhone = order.customerPhone || order.user?.phoneNumber || "N/A";
  const deliveryMode = getServiceTypeLabel(order.serviceType, selectedLang);

  let vehicleStr = "";
  if (order.serviceDocumentsJson) {
    try {
      const docs =
        typeof order.serviceDocumentsJson === "string"
          ? JSON.parse(order.serviceDocumentsJson)
          : order.serviceDocumentsJson;
      if (docs?.vehicle) {
        vehicleStr = `${docs.vehicle.make || ""} ${docs.vehicle.model || ""} ${docs.vehicle.year || ""}`.trim();
      }
    } catch {}
  }

  const dateStr = new Date(order.createdAt).toLocaleDateString(isEs ? "es-CR" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const buildShareUrl = () => {
    if (typeof window === "undefined") return "";
    const u = new URL(`/pedidos/${order.id}/acuerdo-pago-final`, window.location.origin);
    u.searchParams.set("lang", selectedLang);
    if (claimToken) u.searchParams.set("token", claimToken);
    return u.toString();
  };

  const handleCopyText = async () => {
    try {
      const text = generateLastPaymentAgreementText(order, selectedLang, sellRate, buildShareUrl());
      await navigator.clipboard.writeText(text);
      setCopiedMode("text");
      setTimeout(() => setCopiedMode(null), 2400);
    } catch {}
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(buildShareUrl());
      setCopiedMode("link");
      setTimeout(() => setCopiedMode(null), 2400);
    } catch {}
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 py-4 sm:py-8 px-2 sm:px-4 font-sans antialiased text-xs">
      {/* Top Toolbar (Hidden on Print) */}
      <div className="max-w-2xl mx-auto mb-3 flex flex-wrap items-center justify-between gap-2 no-print">
        <Link
          href={claimToken ? `/pedidos/reclamar/${claimToken}` : `/pedidos/${order.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition bg-white border border-slate-200 px-3 py-1.5 rounded-lg shadow-2xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isEs ? "Volver a la orden" : "Back to order"}</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 text-xs font-semibold shadow-2xs">
            <button
              type="button"
              onClick={() => setSelectedLang("es")}
              className={`px-2 py-1 rounded transition ${
                isEs ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              ES
            </button>
            <button
              type="button"
              onClick={() => setSelectedLang("en")}
              className={`px-2 py-1 rounded transition ${
                !isEs ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 rounded-lg text-xs font-semibold transition shadow-2xs cursor-pointer"
          >
            {copiedMode === "text" ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>{copiedMode === "text" ? (isEs ? "Copiado" : "Copied") : (isEs ? "Copiar Texto" : "Copy Text")}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 rounded-lg text-xs font-semibold transition shadow-2xs cursor-pointer"
          >
            {copiedMode === "link" ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Link2 className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>{copiedMode === "link" ? (isEs ? "Enlace Copiado" : "Link Copied") : (isEs ? "Copiar Enlace" : "Copy Link")}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1E3A8A] hover:bg-[#172554] text-white rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isEs ? "Imprimir / PDF" : "Print / PDF"}</span>
          </button>
        </div>
      </div>

      {/* Printable Legal Agreement Card */}
      <div className="agreement-container max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs print:border-none print:shadow-none print:rounded-none">
        {/* Company Header */}
        <div className="p-4 sm:p-5 border-b-2 border-slate-900 flex flex-col sm:flex-row justify-between items-start gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-900 uppercase">
              ZXZ <span className="text-[#C02030]">MODS</span> COSTA RICA
            </h1>
            <p className="text-[11px] text-slate-600 font-medium mt-0.5">
              ZxZ Mods
              {companyInfo.cedulaJuridica ? ` • Cédula: ${companyInfo.cedulaJuridica}` : ""}
              {companyInfo.legalName ? (
                <> <span className="text-[9.5px] text-slate-400">({companyInfo.legalName})</span></>
              ) : null}
            </p>
            <p className="text-[10px] text-slate-500">
              {isEs ? companyInfo.addressEs : companyInfo.addressEn}
            </p>
            <p className="text-[10px] text-slate-500">
              ventas@zxzmods.com • {companyInfo.phone}
            </p>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <span className="inline-block px-2 py-0.5 rounded text-[9px] font-extrabold tracking-wider uppercase bg-blue-50 text-[#1E3A8A] border border-blue-200 mb-1">
              {isEs ? "Acuerdo Last Payment" : "Last Payment Agreement"}
            </span>
            <div className="text-sm font-extrabold font-mono text-slate-900">#{order.orderNumber}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">{dateStr}</div>
          </div>
        </div>

        {/* Title Banner */}
        <div className="px-4 sm:px-5 py-3 bg-slate-900 text-white">
          <h2 className="text-xs sm:text-[13px] font-black uppercase tracking-wide">
            {isEs
              ? "ACUERDO DE PAGO FINAL CONSOLIDADO (LAST PAYMENT) Y DERECHO DE RETENCIÓN DE VEHÍCULO"
              : "CONSOLIDATED FINAL PAYMENT (LAST PAYMENT) & VEHICLE IMPOUNDMENT / RETENTION AGREEMENT"}
          </h2>
          <p className="text-[10px] text-slate-300 mt-0.5">
            {isEs
              ? "Documento formal que detalla los montos pactados, el saldo final al concluir instalación e inspección y las cláusulas de garantía y retención."
              : "Formal agreement detailing agreed amounts, consolidated final balance upon installation & inspection completion, and vehicle retention terms."}
          </p>
        </div>

        {/* Parties Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-slate-200 bg-slate-50/70 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-[11px]">
          <div className="p-3.5 space-y-1">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
              {isEs ? "Datos del Cliente" : "Customer Details"}
            </div>
            <div><span className="text-slate-500">{isEs ? "Nombre: " : "Name: "}</span><strong className="text-slate-900">{customerName}</strong></div>
            <div><span className="text-slate-500">{isEs ? "Correo: " : "Email: "}</span><strong className="text-slate-900">{customerEmail}</strong></div>
            <div><span className="text-slate-500">{isEs ? "Teléfono: " : "Phone: "}</span><strong className="text-slate-900 font-mono">{customerPhone}</strong></div>
            {vehicleStr && (
              <div><span className="text-slate-500">{isEs ? "Vehículo: " : "Vehicle: "}</span><strong className="text-slate-900">{vehicleStr}</strong></div>
            )}
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
              {isEs ? "Condiciones del Acuerdo" : "Agreement Terms"}
            </div>
            <div><span className="text-slate-500">{isEs ? "Modalidad: " : "Mode: "}</span><strong className="text-[#1E3A8A]">Last Payment ({isEs ? "Pago Final" : "Final Payment"})</strong></div>
            <div><span className="text-slate-500">{isEs ? "Servicio: " : "Service: "}</span><strong className="text-slate-900">{deliveryMode}</strong></div>
            <div><span className="text-slate-500">{isEs ? "Entrega Estimada: " : "Est. Delivery: "}</span><strong className="text-slate-900">{deliveryEstimate}</strong></div>
            {lpInstall && (
              <div>
                <span className="text-slate-500">{isEs ? "Instalación y Horas Estimadas: " : "Installation & Est. Hours: "}</span>
                <strong className="text-slate-900 font-mono">
                  {formatCRC(lpInstall.installationPriceCRC)} ({isEs ? lpInstall.formattedHoursEs : lpInstall.formattedHoursEn})
                </strong>
              </div>
            )}
            <div>
              <span className="text-slate-500">{isEs ? "Comprobantes: " : "Proofs: "}</span>
              <strong className="text-slate-900">
                {lp.initialAmountCRC > 0
                  ? isEs ? "Pago Inicial + Pago Final Consolidado" : "Initial + Consolidated Final Payment"
                  : isEs ? "Único Pago Final Consolidado" : "Single Consolidated Final Payment"}
              </strong>
            </div>
          </div>
        </div>

        {/* Itemized Table & Financial Deal Summary */}
        <div className="p-4 sm:p-5 space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead>
                <tr className="border-t border-b border-slate-200 bg-slate-50 text-slate-600 uppercase text-[9px] tracking-wider">
                  <th className="py-1.5 px-2 font-bold">{isEs ? "Descripción" : "Description"}</th>
                  <th className="py-1.5 px-2 font-bold text-center w-12">{isEs ? "Cant." : "Qty"}</th>
                  <th className="py-1.5 px-2 font-bold text-right w-24">{isEs ? "Unitario" : "Unit"}</th>
                  <th className="py-1.5 px-2 font-bold text-right w-24">{isEs ? "Subtotal" : "Total"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((it, idx) => {
                  const name = isEs
                    ? it.nameEs || it.title || it.name || it.nameEn || "Artículo"
                    : it.nameEn || it.title || it.name || it.nameEs || "Item";
                  const sku = trimDocSku(it.sku || it.slug || `ITM-${idx + 1}`, 22);
                  const qty = Math.max(1, Number(it.quantity) || 1);
                  const unit = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
                  const origUnit = Number((it as any).originalUnitPriceCRC || 0);
                  const itemDisc = Number((it as any).itemDiscountCRC || 0);
                  return (
                    <tr key={idx}>
                      <td className="py-2 px-2">
                        <div className="font-bold text-slate-900">{name}</div>
                        <div className="text-[9px] font-mono text-slate-400">SKU: {sku}</div>
                        {itemDisc > 0 && (
                          <div className="text-[9px] font-bold text-emerald-700">
                            {isEs ? "Descuento producto:" : "Item discount:"} -{formatCRC(itemDisc)}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-center font-semibold">{qty}</td>
                      <td className="py-2 px-2 text-right font-mono">
                        {origUnit > unit && (
                          <span className="block text-[9px] line-through text-slate-400">{formatCRC(origUnit)}</span>
                        )}
                        {formatCRC(unit)}
                      </td>
                      <td className="py-2 px-2 text-right font-bold font-mono">{formatCRC(unit * qty)}</td>
                    </tr>
                  );
                })}
                {lpInstall && lpInstall.installationPriceCRC > 0 && (
                  <tr className="bg-slate-50/50">
                    <td colSpan={3} className="py-2 px-2">
                      <div className="font-bold text-slate-900">
                        {isEs
                          ? `Mano de Obra / Instalación Especializada (${lpInstall.formattedHoursEs})`
                          : `Specialized Installation / Labor (${lpInstall.formattedHoursEn})`}
                      </div>
                      <div className="text-[9.5px] text-slate-500">
                        {lpInstall.includedInstallationValueCRC > 0
                          ? isEs
                            ? `Instalación total productos + combos: ${formatCRC(lpInstall.installationPriceCRC)} • Incluido en piezas/combos: ${formatCRC(lpInstall.includedInstallationValueCRC)} • Cargo adicional consolidado en Saldo Final`
                            : `Total products + combos installation: ${formatCRC(lpInstall.installationPriceCRC)} • Included in items/combos: ${formatCRC(lpInstall.includedInstallationValueCRC)} • Additional fee consolidated in Final Balance`
                          : isEs
                          ? "Consolidada en el Saldo Final al concluir la instalación e inspección"
                          : "Consolidated in Final Balance upon installation & inspection completion"}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right font-bold font-mono">
                      {lp.installationCostCRC > 0
                        ? formatCRC(lp.installationCostCRC)
                        : isEs ? "Incluida" : "Included"}
                    </td>
                  </tr>
                )}
                {lp.serviceCostCRC > 0 && (
                  <tr className="bg-slate-50/50">
                    <td colSpan={3} className="py-2 px-2 font-bold text-slate-900">
                      {isEs ? "Servicio de Transporte / Logística (consolidado en Saldo Final)" : "Transport / Logistics Service (consolidated in Final Balance)"}
                    </td>
                    <td className="py-2 px-2 text-right font-bold font-mono">{formatCRC(lp.serviceCostCRC)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Financial Deal Box */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
            {(() => {
              const orderDiscCRC = resolveOrderDiscountCRC(order);
              if (orderDiscCRC <= 0) return null;
              return (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>{formatOrderDiscountLabel(order, selectedLang)}:</span>
                  <span className="font-mono font-bold">-{formatCRC(orderDiscCRC)}</span>
                </div>
              );
            })()}
            <div className="flex justify-between">
              <span className="text-slate-600">{isEs ? "Total Consolidado del Acuerdo (IVA 13% incluido):" : "Consolidated Agreement Total (13% VAT included):"}</span>
              <span className="font-mono font-bold text-slate-900">
                {formatCRC(lp.grandTotalCRC)}{" "}
                <span className="text-[10px] text-slate-500 font-normal">
                  (≈ {formatUSD(convertCRCToUSD(lp.grandTotalCRC, sellRate))})
                </span>
              </span>
            </div>
            <div className="flex justify-between text-emerald-800">
              <span className="font-semibold">{isEs ? "Pago Inicial Acordado:" : "Agreed Initial Payment:"}</span>
              <span className="font-mono font-bold">
                {formatCRC(lp.initialAmountCRC)}{" "}
                <span className="text-[10px] font-normal">
                  ({lp.initialAmountCRC === 0
                    ? isEs ? "100% al finalizar" : "100% at completion"
                    : `≈ ${formatUSD(convertCRCToUSD(lp.initialAmountCRC, sellRate))}`})
                </span>
              </span>
            </div>
            <div className="flex justify-between items-baseline border-t-2 border-slate-900 pt-2 mt-1 text-xs sm:text-sm font-black text-[#1E3A8A]">
              <span>{isEs ? "SALDO FINAL AL TERMINAR INSTALACIÓN E INSPECCIÓN:" : "FINAL BALANCE DUE UPON COMPLETION & INSPECTION:"}</span>
              <span className="font-mono">{formatCRC(lp.finalBalanceCRC)}</span>
            </div>
            <div className="text-right text-[10px] text-slate-500 font-mono">
              ≈ {formatUSD(convertCRCToUSD(lp.finalBalanceCRC, sellRate))}
            </div>
          </div>

          {/* Legal & Vehicle Impoundment Clauses */}
          <div className="p-3.5 rounded-xl bg-red-50/80 border border-red-200 text-[10px] text-red-950 space-y-1.5 leading-relaxed">
            <div className="flex items-center gap-1.5 font-black uppercase tracking-wide text-[#991B1B] text-[10px]">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isEs
                  ? "CLÁUSULAS LEGALES DE CUMPLIMIENTO Y RETENCIÓN DE VEHÍCULO (COSTA RICA)"
                  : "BINDING LEGAL COMPLIANCE & VEHICLE IMPOUNDMENT / RETENTION CLAUSES (COSTA RICA)"}
              </span>
            </div>
            <p>
              <strong>1. {isEs ? "Liquidación Total al Finalizar Instalación e Inspección: " : "Full Settlement Upon Installation & Inspection: "}</strong>
              {isEs
                ? "El cliente se compromete a cancelar el 100% del Saldo Final Consolidado (repuestos pendientes, mano de obra de instalación y servicios de transporte/logística acordados) una vez concluidos los trabajos e inspeccionado el vehículo en el taller ZxZ Mods, previo a su retiro o entrega."
                : "The customer agrees to pay 100% of the Consolidated Final Balance (remaining parts, installation labor, and agreed transport/logistics services) once all work and technical inspection are completed at ZxZ Mods workshop, prior to vehicle release or delivery."}
            </p>
            <p>
              <strong>2. {isEs ? "Derecho de Retención y Custodia (Impoundment) por Falta de Pago: " : "Right of Retention & Vehicle Impoundment Upon Non-Payment: "}</strong>
              {isEs
                ? `En caso de que el pago final no sea realizado y verificado en firme en las cuentas oficiales de ${companyInfo.legalName || "ZxZ Mods"}, la empresa queda expresamente facultada y autorizada para retener, inmovilizar y mantener en custodia (impound) el vehículo del cliente dentro de sus instalaciones —al amparo del derecho de retención previsto en el Código de Comercio y Código Civil de la República de Costa Rica— hasta la cancelación total de lo adeudado.`
                : `If the final payment is not realized and verified in cleared funds in the official accounts of ${companyInfo.legalName || "ZxZ Mods"}, the company is expressly authorized to retain and impound the customer's vehicle at its facility—under the statutory right of retention (derecho de retención) of the Commercial and Civil Codes of Costa Rica—until the full balance is paid in full.`}
            </p>
            <p>
              <strong>3. {isEs ? "Custodia Prolongada y Mora: " : "Extended Storage & Late Settlement: "}</strong>
              {isEs
                ? "Transcurridos cinco (5) días hábiles desde la notificación oficial de finalización del vehículo sin recibirse el pago final, la empresa podrá aplicar cargos diarios razonables de custodia/bodegaje y emprender las acciones legales de cobro correspondientes."
                : "After five (5) business days from official completion notice without receipt of full final payment, the company may apply reasonable daily storage/impoundment fees and pursue applicable legal collection remedies."}
            </p>
            <p>
              <strong>4. {isEs ? "Comprobantes Únicos Requeridos: " : "Single Consolidated Payment Flow: "}</strong>
              {isEs
                ? "Bajo la modalidad Last Payment únicamente se requiere comprobante del pago inicial pactado (si es mayor a ₡0) y un único comprobante del saldo final consolidado al terminar la instalación."
                : "Under Last Payment mode, only the agreed initial payment proof (if greater than ₡0) and one consolidated final payment proof upon completion of installation are required."}
            </p>
            <p>
              <strong>5. {isEs ? "Garantías y Plazo de Entrega: " : "Warranties & Delivery Guarantee: "}</strong>
              {isEs
                ? `Entrega estimada: ${deliveryEstimate} (si excede 28 días se emitirá un descuento compensatorio). Garantía oficial: 1 año en productos contra defectos de fabricación y 3 meses en mano de obra de instalación.`
                : `Estimated delivery: ${deliveryEstimate} (compensatory discount issued if >28 days). Official warranty: 1 year on products against manufacturing defects and 3 months on workshop installation labor.`}
            </p>
          </div>

          {/* Signature Block */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6">
            <div>
              <div className="border-t border-slate-900 pt-1.5 text-[10px]">
                <div className="font-bold text-slate-900">
                  {isEs ? "Firma del Cliente / Propietario" : "Customer / Vehicle Owner Signature"}
                </div>
                <div className="text-slate-500 mt-0.5">
                  {customerName} • {isEs ? "Cédula:" : "ID:"} ___________________
                </div>
              </div>
            </div>
            <div>
              <div className="border-t border-slate-900 pt-1.5 text-[10px]">
                <div className="font-bold text-slate-900">
                  {isEs ? "Autorizado por ZxZ Mods Costa Rica" : "Authorized by ZxZ Mods Costa Rica"}
                </div>
                <div className="text-slate-500 mt-0.5">
                  {companyInfo.legalName || "ZxZ Mods"}{companyInfo.cedulaJuridica ? ` • ${companyInfo.cedulaJuridica}` : ""}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style jsx global>{`
        @media print {
          body {
            background-color: #ffffff !important;
            padding: 0 !important;
          }
          .no-print {
            display: none !important;
          }
          .agreement-container {
            border: none !important;
            box-shadow: none !important;
            max-width: 100% !important;
            margin: 0 !important;
          }
        }
      `}</style>
    </div>
  );
}
