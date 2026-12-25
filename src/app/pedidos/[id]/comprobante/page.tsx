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
import {
  extractReceiptItems,
  getServiceTypeLabel,
  isOrderPaymentConfirmed,
  isRemaining30PaymentConfirmed,
  isInstallationPaymentConfirmed,
  isServicePaymentConfirmed,
  hasAnyConfirmedPayment,
  canGenerateProformaReceipt,
  extractProformaConfig,
  extractElectronicInvoice,
  computeIncludedVatBreakdown,
  resolveDeliveryEstimateLabel,
  getProformaStatusLabel,
  generateProformaTextSummary,
  ReceiptPaymentType,
  ReceiptOrderData,
} from "@/lib/orderReceipt";
import {
  extractSplitPayment,
  extractLastPayment,
  isLastPaymentFinalConfirmed,
} from "@/lib/splitPayment";
import {
  computeOrderInstallationSummary,
  resolveEffectiveLastPaymentAmounts,
  resolveOrderDiscountCRC,
  formatOrderDiscountLabel,
} from "@/lib/orderFinancials";
import {
  Printer,
  ArrowLeft,
  CheckCircle2,
  Package,
  Calendar,
  CreditCard,
  Truck,
  Wrench,
  ShieldCheck,
  Building2,
  Mail,
  Phone,
  Tag,
  AlertCircle,
  FileCheck2,
  Copy,
  Link2,
  Check,
} from "lucide-react";

export default function OrderReceiptPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const orderId = (params?.id as string) || "";
  const queryLang = searchParams?.get("lang") as "es" | "en" | null;
  const queryType = searchParams?.get("type") as ReceiptPaymentType | null;
  const claimToken = searchParams?.get("token") || "";

  const { lang: appLang, t } = useLanguage();
  const [selectedLang, setSelectedLang] = useState<"es" | "en">(queryLang || appLang || "es");
  const [activeType, setActiveType] = useState<ReceiptPaymentType>(queryType || "ORDER");
  const [copiedMode, setCopiedMode] = useState<"text" | "link" | null>(null);

  const [order, setOrder] = useState<ReceiptOrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isEs = selectedLang === "es";

  useEffect(() => {
    if (!orderId) return;
    let isMounted = true;
    const tokenQuery = claimToken ? `?token=${encodeURIComponent(claimToken)}` : "";
    fetch(`/api/orders/${orderId}${tokenQuery}`)
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data.success && data.order) {
          setOrder(data.order);
        } else {
          setError(data.error || (isEs ? "No se pudo cargar el comprobante" : "Failed to load receipt"));
        }
      })
      .catch((err) => {
        console.error("Error fetching order for receipt:", err);
        if (isMounted) {
          setError(isEs ? "Error de conexión al cargar el comprobante" : "Network error loading receipt");
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [orderId, isEs, claimToken]);

  const orderPaid = useMemo(() => (order ? isOrderPaymentConfirmed(order) : false), [order]);
  const remaining30Paid = useMemo(() => (order ? isRemaining30PaymentConfirmed(order) : false), [order]);
  const installPaid = useMemo(() => (order ? isInstallationPaymentConfirmed(order) : false), [order]);
  const servicePaid = useMemo(() => (order ? isServicePaymentConfirmed(order) : false), [order]);
  const anyPaid = useMemo(() => (order ? hasAnyConfirmedPayment(order) : false), [order]);
  const canProforma = useMemo(() => (order ? canGenerateProformaReceipt(order) : false), [order]);
  const splitPayment = useMemo(() => (order ? extractSplitPayment(order) : null), [order]);
  const resolvedLastPayment = useMemo(
    () => (order ? resolveEffectiveLastPaymentAmounts(order) : null),
    [order]
  );
  const lastPayment = resolvedLastPayment?.lp || null;
  const lastPaymentFinalPaid = useMemo(() => (order ? isLastPaymentFinalConfirmed(order) : false), [order]);
  const proformaCfg = useMemo(() => (order ? extractProformaConfig(order) : {}), [order]);
  const facturaData = useMemo(() => (order ? extractElectronicInvoice(order) : null), [order]);
  const deliveryEstimate = useMemo(
    () => (order ? resolveDeliveryEstimateLabel(order, selectedLang) : ""),
    [order, selectedLang]
  );

  // Adjust activeType if requested type is not paid — fallback to PROFORMA for active unpaid quotes/orders
  useEffect(() => {
    if (!order) return;
    if (queryType === "PROFORMA" && canProforma) {
      setActiveType("PROFORMA");
      return;
    }
    if (!anyPaid && canProforma) {
      setActiveType("PROFORMA");
      return;
    }
    if (activeType === "ORDER" && !orderPaid) {
      if (installPaid) setActiveType("INSTALLATION");
      else if (servicePaid) setActiveType("SERVICE");
    }
  }, [order, queryType, activeType, orderPaid, installPaid, servicePaid, anyPaid, canProforma]);

  const items = useMemo(() => {
    return order ? extractReceiptItems(order) : [];
  }, [order]);

  const queryCurrency = String(searchParams?.get("currency") || "").toUpperCase();
  const isUnpaidQuotation = Boolean(
    order &&
      String(order.status || "").toUpperCase() === "COTIZACION" &&
      !anyPaid &&
      !(order.paymentProofUrl && String(order.paymentProofUrl).trim())
  );
  const [quoteCurrency, setQuoteCurrency] = useState<"CRC" | "USD">(
    queryCurrency === "USD" ? "USD" : "CRC"
  );
  const lockedCurrency = String(order?.paidCurrency || "CRC").toUpperCase() === "USD" ? "USD" : "CRC";
  const currency: "CRC" | "USD" = isUnpaidQuotation ? quoteCurrency : lockedCurrency;
  const [sellRate, setSellRate] = useState<number>(455.21);
  const [companyInfo, setCompanyInfo] = useState({
    legalName: COMPANY_CONFIG.legalName,
    cedulaJuridica: COMPANY_CONFIG.cedulaJuridica,
    phone: COMPANY_CONFIG.contact.phone,
    addressEs: COMPANY_CONFIG.location.addressEs,
    addressEn: COMPANY_CONFIG.location.addressEn,
    googleMapsLink: COMPANY_CONFIG.location.googleMapsLink,
  });

  useEffect(() => {
    let mounted = true;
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
          googleMapsLink: w.googleMapsLink ? String(w.googleMapsLink).trim() : prev.googleMapsLink,
        }));
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

  const formatPrice = (crcAmount: number) => {
    if (currency === "USD") {
      return formatUSD(convertCRCToUSD(crcAmount, sellRate));
    }
    return formatCRC(crcAmount);
  };

  const secondaryPrice = (crcAmount: number) => {
    if (currency === "USD") {
      return formatCRC(crcAmount);
    }
    return `≈ ${formatUSD(convertCRCToUSD(crcAmount, sellRate))}`;
  };

  // Rule 7: Animated Skeleton Screen while loading real backend data
  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-100 py-8 px-3">
        <div className="max-w-2xl mx-auto space-y-4">
          <Skeleton className="h-9 w-40 bg-neutral-200 rounded-xl" />
          <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4 shadow-sm">
            <div className="flex justify-between">
              <Skeleton className="h-10 w-48 bg-neutral-200 rounded-lg" />
              <Skeleton className="h-10 w-28 bg-neutral-200 rounded-lg" />
            </div>
            <Skeleton className="h-20 w-full bg-neutral-100 rounded-lg" />
            <Skeleton className="h-32 w-full bg-neutral-100 rounded-lg" />
            <Skeleton className="h-16 w-48 ml-auto bg-neutral-100 rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-neutral-100 flex items-center justify-center p-4">
        <div className="bg-white border border-neutral-200 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-sm">
          <h2 className="text-base font-bold text-neutral-900">
            {isEs ? "No se pudo generar el comprobante" : "Unable to generate receipt"}
          </h2>
          <p className="text-xs text-neutral-500">{error || (isEs ? "Orden no encontrada" : "Order not found")}</p>
          <Link
            href={`/pedidos/${orderId}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 text-white rounded-xl text-xs font-semibold hover:bg-neutral-800 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isEs ? "Volver a la orden" : "Back to order"}</span>
          </Link>
        </div>
      </div>
    );
  }

  // Block only if neither paid NOR eligible for Pre-Purchase / Proforma (e.g. CANCELLED order)
  const isProformaView = activeType === "PROFORMA";
  if (!anyPaid && !canProforma) {
    return (
      <div className="min-h-screen bg-neutral-100 flex items-center justify-center p-4 font-sans">
        <div className="bg-white border border-neutral-200 rounded-2xl p-8 sm:p-10 max-w-md w-full text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase bg-amber-50 text-amber-800 border border-amber-200">
            {isEs ? "Pago Pendiente de Confirmación" : "Payment Pending Confirmation"}
          </span>
          <h2 className="text-lg font-black text-neutral-900">
            {isEs ? "Comprobante Oficial No Disponible" : "Official Receipt Not Available Yet"}
          </h2>
          <p className="text-xs text-neutral-600 leading-relaxed">
            {isEs
              ? "El comprobante oficial de pago se genera automáticamente una vez que el taller valide y confirme la acreditación de tus fondos."
              : "The official payment receipt is generated automatically once our workshop verifies and confirms your payment."}
          </p>
          <div className="pt-2">
            <Link
              href={`/pedidos/${order.id}`}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-neutral-900 text-white rounded-xl text-xs font-bold hover:bg-neutral-800 transition shadow-2xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isEs ? "Volver a la orden" : "Back to order"}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const customerName =
    order.customerName ||
    order.user?.displayName ||
    (isEs ? "Cliente Estimado" : "Valued Customer");
  const customerEmail = order.guestEmail || order.user?.email || "N/A";
  const customerPhone = order.customerPhone || order.user?.phoneNumber || "N/A";
  const deliveryMode = getServiceTypeLabel(order.serviceType, selectedLang);

  let vehicleStr = "";
  let docsData: any = {};
  if (order.serviceDocumentsJson) {
    try {
      docsData =
        typeof order.serviceDocumentsJson === "string"
          ? JSON.parse(order.serviceDocumentsJson)
          : order.serviceDocumentsJson;
      if (docsData?.vehicle) {
        vehicleStr = `${docsData.vehicle.make || ""} ${docsData.vehicle.model || ""} ${docsData.vehicle.year || ""}`.trim();
      }
    } catch {}
  }

  // Date formatting
  const dateStr = new Date(order.createdAt).toLocaleDateString(isEs ? "es-CR" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  // Calculate totals and titles based on activeType
  let receiptTitle = isEs ? "COMPROBANTE OFICIAL DE COMPRA" : "OFFICIAL PURCHASE RECEIPT";
  let statusBadgeLabel = isEs ? "Pago Confirmado" : "Payment Confirmed";
  let displayTotalCRC = order.totalCRC;

  const orderDiscountCRC = resolveOrderDiscountCRC(order);
  const orderDiscountLabel = formatOrderDiscountLabel(order, selectedLang);
  const grossPartsDisplayCRC =
    order.partsSubtotalCRC && order.partsSubtotalCRC > 0
      ? order.partsSubtotalCRC
      : order.totalCRC + orderDiscountCRC;

  const baseLabor = docsData.installationPaymentLaborCRC || order.installationCostCRC || order.laborSubtotalCRC || 0;
  const ivaCost = docsData.installationPaymentIvaCRC !== undefined ? docsData.installationPaymentIvaCRC : Math.round(baseLabor * 0.13);
  const totalInstallAmount = docsData.installationPaymentPaidAmountCRC || (baseLabor + ivaCost);

  if (activeType === "PROFORMA") {
    receiptTitle = isEs
      ? "COMPROBANTE PREVIO DE COMPRA / COTIZACIÓN FORMAL"
      : "PRE-PURCHASE RECEIPT / FORMAL QUOTATION";
    statusBadgeLabel = getProformaStatusLabel(order, selectedLang);
    displayTotalCRC = lastPayment
      ? lastPayment.grandTotalCRC
      : splitPayment
      ? splitPayment.totalOrderCRC
      : order.totalCRC;
  } else if (activeType === "LAST_PAYMENT_FINAL" && lastPayment) {
    receiptTitle = isEs
      ? "COMPROBANTE OFICIAL DE PAGO FINAL CONSOLIDADO (100% CANCELADO)"
      : "OFFICIAL CONSOLIDATED FINAL PAYMENT RECEIPT (100% PAID)";
    statusBadgeLabel = isEs
      ? "Last Payment Final Confirmado • Cancelado 100%"
      : "Last Payment Final Confirmed • 100% Paid";
    displayTotalCRC = lastPayment.finalBalanceCRC;
  } else if (activeType === "REMAINING_30" && splitPayment) {
    receiptTitle = isEs
      ? "COMPROBANTE OFICIAL DE SALDO FINAL (30% — CANCELADO 100%)"
      : "OFFICIAL FINAL 30% BALANCE RECEIPT (100% PAID)";
    statusBadgeLabel = isEs
      ? "Saldo 30% Confirmado • Cancelado 100%"
      : "30% Balance Confirmed • 100% Paid";
    displayTotalCRC = splitPayment.remaining30AmountCRC;
  } else if (activeType === "INSTALLATION") {
    receiptTitle = isEs ? "COMPROBANTE DE INSTALACIÓN & MANO DE OBRA" : "LABOR & INSTALLATION RECEIPT";
    statusBadgeLabel = isEs ? "Pago de Instalación Confirmado" : "Installation Payment Confirmed";
    displayTotalCRC = totalInstallAmount;
  } else if (activeType === "SERVICE") {
    receiptTitle = isEs ? "COMPROBANTE DE SERVICIO DE TRANSPORTE" : "TRANSPORT SERVICE RECEIPT";
    statusBadgeLabel = isEs ? "Pago de Servicio Confirmado" : "Service Payment Confirmed";
    displayTotalCRC = order.shippingCostCRC || order.pickupCostCRC || 0;
  } else if (activeType === "COMPLETE") {
    receiptTitle = isEs ? "COMPROBANTE DE PAGO CONSOLIDADO" : "CONSOLIDATED PAYMENT RECEIPT";
    statusBadgeLabel = isEs ? "Pagos Confirmados por Taller" : "Payments Confirmed";
    displayTotalCRC = splitPayment
      ? remaining30Paid
        ? splitPayment.totalOrderCRC
        : splitPayment.initial70AmountCRC
      : order.totalCRC;
  } else if (lastPayment) {
    receiptTitle = isEs
      ? "COMPROBANTE OFICIAL DE PAGO INICIAL (LAST PAYMENT)"
      : "OFFICIAL INITIAL PAYMENT RECEIPT (LAST PAYMENT)";
    statusBadgeLabel = isEs
      ? "Pago Inicial Confirmado • Plan Last Payment"
      : "Initial Payment Confirmed • Last Payment Plan";
    displayTotalCRC = lastPayment.initialAmountCRC;
  } else if (splitPayment) {
    // ORDER with 70/30 split payment
    receiptTitle = isEs
      ? "COMPROBANTE OFICIAL DE ADELANTO (70%)"
      : "OFFICIAL 70% DEPOSIT RECEIPT";
    statusBadgeLabel = isEs
      ? "Adelanto 70% Confirmado • Plan 70/30"
      : "70% Deposit Confirmed • 70/30 Plan";
    displayTotalCRC = splitPayment.initial70AmountCRC;
  } else {
    // ORDER
    receiptTitle = isEs ? "COMPROBANTE OFICIAL DE COMPRA" : "OFFICIAL PURCHASE RECEIPT";
    statusBadgeLabel = isEs ? "Pago de Productos Confirmado" : "Products Payment Confirmed";
    displayTotalCRC = Math.max(0, grossPartsDisplayCRC - orderDiscountCRC);
  }

  const countConfirmedTypes = [orderPaid, remaining30Paid, lastPaymentFinalPaid, installPaid, servicePaid].filter(Boolean).length;

  const buildShareUrl = () => {
    if (typeof window === "undefined") return "";
    const u = new URL(`/pedidos/${order.id}/comprobante`, window.location.origin);
    u.searchParams.set("type", activeType);
    u.searchParams.set("lang", selectedLang);
    if (claimToken) u.searchParams.set("token", claimToken);
    return u.toString();
  };

  const handleCopySummary = async () => {
    try {
      const summary = generateProformaTextSummary(order, selectedLang, sellRate, buildShareUrl());
      await navigator.clipboard.writeText(summary);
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
    <div className="min-h-screen bg-neutral-100 text-neutral-900 py-4 sm:py-8 px-2 sm:px-4 font-sans antialiased text-xs">
      {/* Top Action Bar (Hidden when printing via CSS @media print) */}
      <div className="max-w-2xl mx-auto mb-3 flex flex-wrap items-center justify-between gap-2.5 no-print">
        <Link
          href={claimToken ? `/pedidos/reclamar/${claimToken}` : `/pedidos/${order.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-neutral-900 transition bg-white border border-neutral-200 px-3 py-1.5 rounded-lg shadow-2xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isEs ? "Volver a la orden" : "Back to order"}</span>
        </Link>

        {/* Multi-Payment & Proforma Category Tabs */}
        {(anyPaid || canProforma) && (countConfirmedTypes >= 1) && (
          <div className="flex flex-wrap items-center bg-white border border-neutral-200 rounded-lg p-0.5 text-[11px] font-bold shadow-2xs">
            {canProforma && (
              <button
                type="button"
                onClick={() => setActiveType("PROFORMA")}
                className={`px-2.5 py-1 rounded transition ${
                  activeType === "PROFORMA" ? "bg-[#1E3A8A] text-white" : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {isEs ? "Previo / Garantías" : "Pre-Purchase"}
              </button>
            )}
            {orderPaid && (
              <button
                type="button"
                onClick={() => setActiveType("ORDER")}
                className={`px-2.5 py-1 rounded transition ${
                  activeType === "ORDER" ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {splitPayment ? (isEs ? "Adelanto 70%" : "70% Deposit") : (isEs ? "Productos" : "Products")}
              </button>
            )}
            {lastPayment && lastPaymentFinalPaid && (
              <button
                type="button"
                onClick={() => setActiveType("LAST_PAYMENT_FINAL")}
                className={`px-2.5 py-1 rounded transition ${
                  activeType === "LAST_PAYMENT_FINAL" ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {isEs ? "Pago Final" : "Final Payment"}
              </button>
            )}
            {splitPayment && remaining30Paid && (
              <button
                type="button"
                onClick={() => setActiveType("REMAINING_30")}
                className={`px-2.5 py-1 rounded transition ${
                  activeType === "REMAINING_30" ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {isEs ? "Saldo 30%" : "30% Balance"}
              </button>
            )}
            {installPaid && (
              <button
                type="button"
                onClick={() => setActiveType("INSTALLATION")}
                className={`px-2.5 py-1 rounded transition ${
                  activeType === "INSTALLATION" ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {isEs ? "Instalación" : "Installation"}
              </button>
            )}
            {servicePaid && (
              <button
                type="button"
                onClick={() => setActiveType("SERVICE")}
                className={`px-2.5 py-1 rounded transition ${
                  activeType === "SERVICE" ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {isEs ? "Transporte" : "Transport"}
              </button>
            )}
            {countConfirmedTypes > 1 && (
              <button
                type="button"
                onClick={() => setActiveType("COMPLETE")}
                className={`px-2.5 py-1 rounded transition ${
                  activeType === "COMPLETE" ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {isEs ? "Consolidado" : "Consolidated"}
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {/* Quotation-Only Live Currency Switcher (CRC / USD) */}
          {isUnpaidQuotation && (
            <div className="flex items-center bg-white border border-neutral-200 rounded-lg p-0.5 text-xs font-semibold shadow-2xs">
              <button
                type="button"
                onClick={() => setQuoteCurrency("CRC")}
                className={`px-2 py-1 rounded transition cursor-pointer font-mono ${
                  currency === "CRC"
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                ₡ CRC
              </button>
              <button
                type="button"
                onClick={() => setQuoteCurrency("USD")}
                className={`px-2 py-1 rounded transition cursor-pointer font-mono ${
                  currency === "USD"
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                $ USD
              </button>
            </div>
          )}

          {/* Language Switcher */}
          <div className="flex items-center bg-white border border-neutral-200 rounded-lg p-0.5 text-xs font-semibold shadow-2xs">
            <button
              type="button"
              onClick={() => setSelectedLang("es")}
              className={`px-2 py-1 rounded transition ${
                isEs ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              ES
            </button>
            <button
              type="button"
              onClick={() => setSelectedLang("en")}
              className={`px-2 py-1 rounded transition ${
                !isEs ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              EN
            </button>
          </div>

          {/* Copy Text Summary Button */}
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 rounded-lg text-xs font-semibold transition shadow-2xs cursor-pointer"
          >
            {copiedMode === "text" ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-neutral-500" />
            )}
            <span>
              {copiedMode === "text"
                ? isEs ? "Copiado" : "Copied"
                : isEs ? "Copiar Texto" : "Copy Text"}
            </span>
          </button>

          {/* Copy Shareable Link Button */}
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 rounded-lg text-xs font-semibold transition shadow-2xs cursor-pointer"
          >
            {copiedMode === "link" ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Link2 className="w-3.5 h-3.5 text-neutral-500" />
            )}
            <span>
              {copiedMode === "link"
                ? isEs ? "Enlace Copiado" : "Link Copied"
                : isEs ? "Copiar Enlace" : "Copy Link"}
            </span>
          </button>

          {/* Direct link to Legal Last Payment Agreement when applicable */}
          {lastPayment && (
            <Link
              href={`/pedidos/${order.id}/acuerdo-pago-final?lang=${selectedLang}${claimToken ? `&token=${encodeURIComponent(claimToken)}` : ""}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-[#1E3A8A] border border-blue-200 rounded-lg text-xs font-bold transition shadow-2xs"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>{isEs ? "Acuerdo Legal" : "Legal Agreement"}</span>
            </Link>
          )}

          {/* Minimalist Print / PDF Button */}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isEs ? "Imprimir / PDF" : "Print / PDF"}</span>
          </button>
        </div>
      </div>

      {/* Printable Compact Receipt Card (Amazon Clean Neutral Style) */}
      <div className="receipt-container max-w-2xl mx-auto bg-white border border-neutral-200 rounded-xl overflow-hidden shadow-xs print:border-none print:shadow-none print:rounded-none">
        {/* Receipt Header */}
        <div className="p-4 sm:p-5 border-b-2 border-neutral-900 flex flex-col sm:flex-row justify-between items-start gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-black tracking-tight text-neutral-900 uppercase">
              ZXZ <span className="text-[#C02030]">MODS</span> COSTA RICA
            </h1>
            <p className="text-[11px] text-neutral-500 font-medium mt-0.5">
              ZxZ Mods
              {companyInfo.cedulaJuridica ? ` • Cédula: ${companyInfo.cedulaJuridica}` : ""}
              {companyInfo.legalName ? (
                <> <span className="text-[9.5px] text-neutral-400">({companyInfo.legalName})</span></>
              ) : null}
            </p>
            <p className="text-[10px] text-neutral-500">
              {isEs ? companyInfo.addressEs : companyInfo.addressEn}
            </p>
            <p className="text-[10px] text-neutral-500">
              {isEs ? "Email Oficial:" : "Official Email:"} ventas@zxzmods.com • {isEs ? "Tel / WhatsApp:" : "Phone / WhatsApp:"} {companyInfo.phone}
            </p>
          </div>

          <div className="text-left sm:text-right sm:self-start shrink-0">
            <span className={`inline-block px-2 py-0.5 rounded text-[9px] font-bold tracking-wider uppercase border mb-1 ${
              isProformaView
                ? "bg-blue-50 text-[#1E3A8A] border-blue-200"
                : "bg-emerald-50 text-emerald-800 border-emerald-200"
            }`}>
              {statusBadgeLabel}
            </span>
            <div className="text-xs sm:text-sm font-extrabold font-mono text-neutral-900">
              #{order.orderNumber}
            </div>
            <div className="text-[10px] text-neutral-500 mt-0.5">
              {dateStr}
            </div>
          </div>
        </div>

        {/* 2-Column Info: Buyer & Payment Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-neutral-200 bg-neutral-50/60 divide-y sm:divide-y-0 sm:divide-x divide-neutral-200">
          <div className="p-3 sm:p-4 space-y-1 text-[11px]">
            <h4 className="text-[9px] font-black uppercase tracking-wider text-neutral-400 mb-1">
              {isEs ? "Comprador / Facturado A" : "Billed To / Buyer"}
            </h4>
            <div>
              <span className="text-neutral-500">{isEs ? "Nombre: " : "Name: "}</span>
              <span className="font-bold text-neutral-900">{customerName}</span>
            </div>
            <div>
              <span className="text-neutral-500">{isEs ? "Correo: " : "Email: "}</span>
              <span className="font-semibold text-neutral-900">{customerEmail}</span>
            </div>
            <div>
              <span className="text-neutral-500">{isEs ? "Teléfono: " : "Phone: "}</span>
              <span className="font-semibold text-neutral-900">{customerPhone}</span>
            </div>
            {vehicleStr && (
              <div>
                <span className="text-neutral-500">{isEs ? "Vehículo: " : "Vehicle: "}</span>
                <span className="font-semibold text-neutral-900">{vehicleStr}</span>
              </div>
            )}
          </div>

          <div className="p-3 sm:p-4 space-y-1 text-[11px]">
            <h4 className="text-[9px] font-black uppercase tracking-wider text-neutral-400 mb-1">
              {isProformaView
                ? (isEs ? "Detalles de Cotización & Entrega" : "Quotation & Delivery Info")
                : (isEs ? "Detalles del Pago & Entrega" : "Payment & Delivery Info")}
            </h4>
            <div>
              <span className="text-neutral-500">{isEs ? "Estado: " : "Status: "}</span>
              <span className={`font-bold ${isProformaView ? "text-[#1E3A8A]" : "text-emerald-700"}`}>{statusBadgeLabel}</span>
            </div>
            <div>
              <span className="text-neutral-500">{isEs ? "Plan de Pago: " : "Payment Plan: "}</span>
              <span className="font-bold text-neutral-900">
                {lastPayment
                  ? (isEs ? "Last Payment (Pago Final Consolidado)" : "Last Payment (Consolidated Final Balance)")
                  : splitPayment
                  ? (isEs ? "Adelanto 70% / Saldo 30%" : "70% Upfront / 30% Balance")
                  : (isEs ? "Pago Único 100%" : "Single 100% Payment")}
              </span>
            </div>
            {isProformaView && (
              <div>
                <span className="text-neutral-500">{isEs ? "Entrega Estimada: " : "Estimated Delivery: "}</span>
                <span className="font-bold text-neutral-900">{deliveryEstimate}</span>
              </div>
            )}
            <div>
              <span className="text-neutral-500">{isEs ? "Método: " : "Method: "}</span>
              <span className="font-semibold text-neutral-900">
                {isEs ? "Transferencia Bancaria (IBAN)" : "Bank Wire Transfer (IBAN)"}
              </span>
            </div>
            <div>
              <span className="text-neutral-500">{isEs ? "Moneda: " : "Currency: "}</span>
              <span className="font-semibold text-neutral-900">
                {currency === "USD" ? "Dólares ($ USD)" : "Colones (₡ CRC)"}
              </span>
            </div>
            <div>
              <span className="text-neutral-500">{isEs ? "Modalidad: " : "Delivery Mode: "}</span>
              <span className="font-semibold text-neutral-900">{deliveryMode}</span>
            </div>
            {order.shippingAddress && (
              <div>
                <span className="text-neutral-500">{isEs ? "Dirección: " : "Address: "}</span>
                <span className="font-semibold text-neutral-900">{order.shippingAddress}</span>
              </div>
            )}
          </div>
        </div>

        {/* Factura Electrónica Block (Hacienda CR) */}
        {facturaData && (
          <div className="px-3 sm:px-4 py-2.5 border-b border-blue-200 bg-blue-50/70 text-[10.5px] text-slate-900">
            <div className="text-[9px] font-black uppercase tracking-wider text-[#1E3A8A] mb-1.5">
              {isEs
                ? "Factura Electrónica Solicitada (Hacienda CR • IVA 13% Incluido)"
                : "Electronic Invoice Requested (Hacienda CR • 13% VAT Included)"}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
              <div>
                <span className="text-slate-500">{isEs ? "Razón Social / Nombre: " : "Legal Name: "}</span>
                <span className="font-bold text-slate-900">{facturaData.companyName}</span>
              </div>
              <div>
                <span className="text-slate-500">
                  {isEs ? "Identificación" : "Tax ID"} ({facturaData.idType}):{" "}
                </span>
                <span className="font-bold font-mono text-slate-900">{facturaData.idNumber}</span>
              </div>
              {facturaData.email && (
                <div>
                  <span className="text-slate-500">{isEs ? "Correo Facturación: " : "Billing Email: "}</span>
                  <span className="font-semibold text-slate-900">{facturaData.email}</span>
                </div>
              )}
              {facturaData.phone && (
                <div>
                  <span className="text-slate-500">{isEs ? "Teléfono: " : "Phone: "}</span>
                  <span className="font-semibold font-mono text-slate-900">{facturaData.phone}</span>
                </div>
              )}
              {facturaData.economicActivity && (
                <div className="sm:col-span-2">
                  <span className="text-slate-500">{isEs ? "Actividad Económica: " : "Economic Activity: "}</span>
                  <span className="font-semibold text-slate-900">{facturaData.economicActivity}</span>
                </div>
              )}
              {facturaData.details && (
                <div className="sm:col-span-2">
                  <span className="text-slate-500">{isEs ? "Notas: " : "Notes: "}</span>
                  <span className="text-slate-800">{facturaData.details}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Itemized Table */}
        <div className="p-3 sm:p-4">
          <h4 className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-700 mb-2">
            {isProformaView
              ? (isEs ? "Detalle de Artículos Cotizados" : "Breakdown of Quoted Items")
              : (isEs ? "Detalle del Pago y Conceptos Acreditados" : "Breakdown of Paid & Confirmed Items")}
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead>
                <tr className="border-t border-b border-neutral-200 bg-neutral-50 text-neutral-600 uppercase text-[9px] tracking-wider">
                  <th className="py-1.5 px-2 font-bold">{isEs ? "Descripción" : "Description"}</th>
                  <th className="py-1.5 px-2 font-bold text-center w-12">{isEs ? "Cant." : "Qty"}</th>
                  <th className="py-1.5 px-2 font-bold text-right w-24">{isEs ? "Precio Unit." : "Unit Price"}</th>
                  <th className="py-1.5 px-2 font-bold text-right w-24">{isEs ? "Subtotal" : "Total"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {activeType === "INSTALLATION" ? (
                  <tr>
                    <td className="py-2 px-2">
                      <div className="font-bold text-neutral-900">
                        {isEs ? "Servicio Técnico Especializado - Instalación & Montaje" : "Specialized Technical Installation & Labor"}
                      </div>
                      <div className="text-[9px] font-mono text-neutral-400">
                        SKU: INST-SRV • {isEs ? "Garantía de Taller: 60 días" : "Workshop Warranty: 60 days"}
                      </div>
                      {vehicleStr && (
                        <div className="text-[9px] text-neutral-500 mt-0.5">{isEs ? "Vehículo:" : "Vehicle:"} {vehicleStr}</div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-center font-semibold text-neutral-800">1</td>
                    <td className="py-2 px-2 text-right font-mono text-neutral-700 font-semibold">{formatPrice(baseLabor)}</td>
                    <td className="py-2 px-2 text-right font-bold text-neutral-900">{formatPrice(baseLabor)}</td>
                  </tr>
                ) : activeType === "SERVICE" ? (
                  <tr>
                    <td className="py-2 px-2">
                      <div className="font-bold text-neutral-900">{deliveryMode}</div>
                      <div className="text-[9px] font-mono text-neutral-400">
                        SKU: LOG-SRV • {isEs ? "Logística Oficial ZxZ" : "Official ZxZ Logistics"}
                      </div>
                      {order.shippingAddress && (
                        <div className="text-[9px] text-neutral-500 mt-0.5">{order.shippingAddress}</div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-center font-semibold text-neutral-800">1</td>
                    <td className="py-2 px-2 text-right font-mono text-neutral-700 font-semibold">{formatPrice(displayTotalCRC)}</td>
                    <td className="py-2 px-2 text-right font-bold text-neutral-900">{formatPrice(displayTotalCRC)}</td>
                  </tr>
                ) : (
                  <>
                    {items.map((it, idx) => {
                      const itemName = isEs
                        ? it.nameEs || it.title || it.name || it.nameEn || "Artículo"
                        : it.nameEn || it.title || it.name || it.nameEs || "Item";
                      const rawSku = it.sku || it.slug || (it.id ? String(it.id).slice(0, 10) : `ITM-${idx + 1}`);
                      const itemSku = trimDocSku(rawSku, 22);
                      const qty = Math.max(1, Number(it.quantity) || 1);
                      const unitCost = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
                      const origUnit = Number((it as any).originalUnitPriceCRC || 0);
                      const itemDisc = Number((it as any).itemDiscountCRC || 0);
                      const lineSubtotal = unitCost * qty;
                      const paramsText = Array.isArray(it.selectedParameters) && it.selectedParameters.length > 0
                        ? it.selectedParameters.map((p) => `${p.name}: ${p.value}`).join(" | ")
                        : "";

                      return (
                        <tr key={idx} className="hover:bg-neutral-50/50">
                          <td className="py-2 px-2">
                            <div className="font-bold text-neutral-900">{itemName}</div>
                            <div className="text-[9px] font-mono text-neutral-400 max-w-[240px] truncate" title={rawSku}>SKU: {itemSku}</div>
                            {itemDisc > 0 && (
                              <div className="text-[9px] font-bold text-emerald-700 mt-0.5">
                                {isEs ? "Descuento producto:" : "Item discount:"} -{formatPrice(itemDisc)}
                              </div>
                            )}
                            {paramsText && (
                              <div className="text-[9px] text-neutral-500 mt-0.5">{paramsText}</div>
                            )}
                          </td>
                          <td className="py-2 px-2 text-center font-semibold text-neutral-800">{qty}</td>
                          <td className="py-2 px-2 text-right font-mono text-neutral-700 font-semibold">
                            {origUnit > unitCost && (
                              <span className="block text-[9px] line-through text-neutral-400 font-normal">
                                {formatPrice(origUnit)}
                              </span>
                            )}
                            {formatPrice(unitCost)}
                          </td>
                          <td className="py-2 px-2 text-right font-bold text-neutral-900">{formatPrice(lineSubtotal)}</td>
                        </tr>
                      );
                    })}

                    {activeType === "COMPLETE" && installPaid && (order.installationCostCRC || order.laborSubtotalCRC) ? (
                      <tr className="bg-neutral-50/60">
                        <td className="py-2 px-2">
                          <div className="font-bold text-neutral-900">{isEs ? "Mano de Obra de Instalación (Confirmado)" : "Installation Labor (Confirmed)"}</div>
                          <div className="text-[9px] font-mono text-neutral-400">SKU: INST-SRV</div>
                        </td>
                        <td className="py-2 px-2 text-center font-semibold text-neutral-800">1</td>
                        <td className="py-2 px-2 text-right font-mono text-neutral-700 font-semibold">{formatPrice(order.installationCostCRC || order.laborSubtotalCRC || 0)}</td>
                        <td className="py-2 px-2 text-right font-bold text-neutral-900">{formatPrice(order.installationCostCRC || order.laborSubtotalCRC || 0)}</td>
                      </tr>
                    ) : null}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Financial Breakdown */}
        <div className="p-3 sm:p-4 pt-0">
          <div className="max-w-xs ml-auto border-t border-neutral-200 pt-2 space-y-1 text-[11px] text-neutral-600">
            {activeType === "INSTALLATION" ? (
              <>
                <div className="flex justify-between">
                  <span>{isEs ? "Mano de Obra Neta:" : "Net Labor:"}</span>
                  <span className="font-semibold text-neutral-800">{formatPrice(baseLabor)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{isEs ? "IVA (13%):" : "VAT (13%):"}</span>
                  <span className="font-semibold text-neutral-800">{formatPrice(ivaCost)}</span>
                </div>
              </>
            ) : activeType === "SERVICE" ? (
              <div className="flex justify-between">
                <span>{isEs ? "Servicio de Logística:" : "Logistics Service:"}</span>
                <span className="font-semibold text-neutral-800">{formatPrice(displayTotalCRC)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span>{isEs ? "Subtotal de Partes:" : "Parts Subtotal:"}</span>
                  <span className="font-semibold text-neutral-800">{formatPrice(grossPartsDisplayCRC)}</span>
                </div>
                {isProformaView && resolvedLastPayment && resolvedLastPayment.extraPayableInstallationCRC > 0 && (
                  <div className="flex justify-between">
                    <span>{isEs ? "Instalación Adicional:" : "Additional Installation:"}</span>
                    <span className="font-semibold text-neutral-800">
                      {formatPrice(resolvedLastPayment.extraPayableInstallationCRC)}
                    </span>
                  </div>
                )}
                {(activeType === "COMPLETE" || (isProformaView && !resolvedLastPayment)) && (order.laborSubtotalCRC || 0) > 0 && (
                  <div className="flex justify-between">
                    <span>{isEs ? "Subtotal de Mano de Obra:" : "Labor Subtotal:"}</span>
                    <span className="font-semibold text-neutral-800">{formatPrice(order.laborSubtotalCRC)}</span>
                  </div>
                )}
                {(activeType === "COMPLETE" || isProformaView) && (order.shippingCostCRC || 0) > 0 && (
                  <div className="flex justify-between">
                    <span>{isEs ? "Logística / Envío:" : "Shipping:"}</span>
                    <span className="font-semibold text-neutral-800">{formatPrice(order.shippingCostCRC || 0)}</span>
                  </div>
                )}
                {isProformaView && (order.pickupCostCRC || 0) > 0 && (
                  <div className="flex justify-between">
                    <span>{isEs ? "Transporte UTV:" : "UTV Transport:"}</span>
                    <span className="font-semibold text-neutral-800">{formatPrice(order.pickupCostCRC || 0)}</span>
                  </div>
                )}
                {orderDiscountCRC > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold gap-2">
                    <span>{orderDiscountLabel}:</span>
                    <span className="shrink-0">-{formatPrice(orderDiscountCRC)}</span>
                  </div>
                )}
                {splitPayment && activeType === "REMAINING_30" && (
                  <>
                    <div className="flex justify-between font-semibold text-neutral-800">
                      <span>{isEs ? "Total del Pedido (100%):" : "Full Order Total (100%):"}</span>
                      <span>{formatPrice(splitPayment.totalOrderCRC)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>{isEs ? "Adelanto Previo (70% Confirmado):" : "Prior Deposit (70% Confirmed):"}</span>
                      <span>-{formatPrice(splitPayment.initial70AmountCRC)}</span>
                    </div>
                  </>
                )}
                {splitPayment && activeType === "ORDER" && (
                  <div className="flex justify-between font-semibold text-neutral-800">
                    <span>{isEs ? "Total del Pedido (100%):" : "Full Order Total (100%):"}</span>
                    <span>{formatPrice(splitPayment.totalOrderCRC)}</span>
                  </div>
                )}
                {splitPayment && activeType === "COMPLETE" && (
                  <>
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>{isEs ? "Pago #1 (Adelanto 70%):" : "Payment #1 (70% Deposit):"}</span>
                      <span>{formatPrice(splitPayment.initial70AmountCRC)}</span>
                    </div>
                    <div className={`flex justify-between font-semibold ${remaining30Paid ? "text-emerald-700" : "text-amber-700"}`}>
                      <span>
                        {remaining30Paid
                          ? isEs ? "Pago #2 (Saldo 30% Confirmado):" : "Payment #2 (30% Confirmed):"
                          : isEs ? "Saldo 30% Pendiente:" : "30% Balance Pending:"}
                      </span>
                      <span>{formatPrice(splitPayment.remaining30AmountCRC)}</span>
                    </div>
                  </>
                )}
              </>
            )}

            <div className="flex justify-between text-xs sm:text-sm font-black text-neutral-900 border-t-2 border-neutral-900 pt-2 mt-1">
              <span>
                {isProformaView
                  ? isEs ? "TOTAL COTIZADO (100%):" : "QUOTED TOTAL (100%):"
                  : lastPayment && activeType === "LAST_PAYMENT_FINAL"
                  ? isEs ? "PAGO FINAL CONFIRMADO:" : "FINAL PAYMENT CONFIRMED:"
                  : lastPayment && activeType === "ORDER"
                  ? isEs ? "PAGO INICIAL CONFIRMADO:" : "INITIAL PAYMENT CONFIRMED:"
                  : splitPayment && activeType === "ORDER"
                  ? isEs ? "ADELANTO PAGADO (70%):" : "DEPOSIT PAID (70%):"
                  : splitPayment && activeType === "REMAINING_30"
                  ? isEs ? "SALDO 30% PAGADO:" : "30% BALANCE PAID:"
                  : isEs ? "TOTAL PAGADO:" : "TOTAL PAID:"}
              </span>
              <span>{formatPrice(displayTotalCRC)}</span>
            </div>
            <div className="text-[10px] text-neutral-500 text-right font-medium">
              {secondaryPrice(displayTotalCRC)}
            </div>
            {resolvedLastPayment && lastPayment && (isProformaView || activeType === "ORDER") && (() => {
              const lpInstall = resolvedLastPayment.installSummary;
              return (
              <div className="mt-2 p-2.5 rounded-lg border bg-blue-50/80 border-blue-200 text-slate-900 text-[10px] space-y-1">
                <div className="text-[9px] font-black uppercase tracking-wider text-[#1E3A8A]">
                  {isEs ? "Modalidad Seleccionada: Last Payment (Pago Final)" : "Selected Payment Plan: Last Payment (Final Balance)"}
                </div>
                <div className="border-b border-blue-200/70 pb-1 space-y-0.5">
                  <div className="flex justify-between font-bold text-slate-700">
                    <span>{isEs ? "Instalación Total y Horas Estimadas:" : "Total Installation & Est. Hours:"}</span>
                    <span className="font-mono">
                      {formatPrice(lpInstall.installationPriceCRC)} • {isEs ? lpInstall.formattedHoursEs : lpInstall.formattedHoursEn}
                    </span>
                  </div>
                  {lpInstall.includedInstallationValueCRC > 0 && (
                    <div className="text-[9px] text-slate-600 text-right">
                      {isEs
                        ? `Incluye ${formatPrice(lpInstall.includedInstallationValueCRC)} en combos/productos • Adicional: ${formatPrice(lpInstall.extraPayableInstallationCRC)}`
                        : `Includes ${formatPrice(lpInstall.includedInstallationValueCRC)} in combos/items • Additional: ${formatPrice(lpInstall.extraPayableInstallationCRC)}`}
                    </div>
                  )}
                </div>
                <div className="flex justify-between font-bold text-emerald-800">
                  <span>{isEs ? "Pago Inicial Acordado:" : "Agreed Initial Payment:"}</span>
                  <span className="font-mono">{formatPrice(resolvedLastPayment.initialAmountCRC)}</span>
                </div>
                <div className="flex justify-between font-extrabold text-[#1E3A8A]">
                  <span>{isEs ? "Saldo Final Consolidado:" : "Consolidated Final Balance:"}</span>
                  <span className="font-mono">{formatPrice(resolvedLastPayment.finalBalanceCRC)}</span>
                </div>
                <div className="text-[9px] text-[#991B1B] font-semibold pt-0.5 leading-snug">
                  {lastPaymentFinalPaid
                    ? isEs
                      ? "✓ Saldo final confirmado — Pedido cancelado al 100%."
                      : "✓ Final balance confirmed — Order 100% paid in full."
                    : isEs
                    ? "Se cancela al concluir instalación e inspección (incluye partes restantes, instalación y servicios). Vehículo sujeto a retención hasta pago total."
                    : "Due upon installation & inspection completion (includes remaining parts, installation & services). Vehicle subject to retention/impoundment until paid in full."}
                </div>
              </div>
              );
            })()}
            {lastPayment && activeType === "LAST_PAYMENT_FINAL" && (
              <div className="mt-2 p-2 rounded-lg border bg-emerald-50 border-emerald-200 text-emerald-800 text-[10px] font-bold text-center">
                ✓ {isEs ? "ACUERDO LAST PAYMENT 100% CANCELADO — Saldo pendiente: ₡0" : "LAST PAYMENT AGREEMENT 100% PAID IN FULL — Remaining balance: ₡0"}
              </div>
            )}
            {facturaData && activeType !== "INSTALLATION" && (() => {
              const { netCRC, vatCRC } = computeIncludedVatBreakdown(displayTotalCRC);
              return (
                <div className="mt-2 pt-1.5 border-t border-dashed border-slate-300 space-y-0.5 text-[10px] text-slate-600">
                  <div className="flex justify-between">
                    <span>{isEs ? "Base Imponible (sin IVA):" : "Net Taxable Base (excl. VAT):"}</span>
                    <span className="font-mono font-semibold text-slate-800">{formatPrice(netCRC)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-[#1E3A8A]">
                    <span>{isEs ? "IVA (13% incluido):" : "VAT (13% included):"}</span>
                    <span className="font-mono">{formatPrice(vatCRC)}</span>
                  </div>
                </div>
              );
            })()}
            {isProformaView && splitPayment && (
              <div className="mt-2 p-2.5 rounded-lg border bg-slate-50 border-slate-200 text-slate-900 text-[10px] space-y-1">
                <div className="text-[9px] font-black uppercase tracking-wider text-[#1E3A8A]">
                  {isEs ? "Modalidad Seleccionada: Plan 70% / 30%" : "Selected Payment Plan: 70% / 30% Split"}
                </div>
                <div className="flex justify-between font-bold">
                  <span>{isEs ? "Adelanto Inicial (70%):" : "Initial Deposit (70%):"}</span>
                  <span className="font-mono">{formatPrice(splitPayment.initial70AmountCRC)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>{isEs ? "Saldo Restante (30%):" : "Remaining Balance (30%):"}</span>
                  <span className="font-mono">{formatPrice(splitPayment.remaining30AmountCRC)}</span>
                </div>
              </div>
            )}
            {isProformaView && !splitPayment && !lastPayment && (
              <div className="mt-1 text-[9.5px] text-neutral-500 text-right">
                {isEs ? "Modalidad de pago: Pago único 100% (IVA incluido)" : "Payment plan: Single 100% payment (VAT included)"}
              </div>
            )}
            {splitPayment && activeType === "ORDER" && (
              <div className={`mt-2 p-2 rounded-lg border text-[10px] ${remaining30Paid ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-amber-50 border-amber-200 text-amber-900"}`}>
                <div className="flex justify-between font-bold">
                  <span>{isEs ? "Saldo Restante (30%):" : "Remaining Balance (30%):"}</span>
                  <span>{formatPrice(splitPayment.remaining30AmountCRC)}</span>
                </div>
                <div className="mt-0.5">
                  {remaining30Paid
                    ? isEs ? "✓ Saldo 30% confirmado — Pedido cancelado al 100%." : "✓ 30% balance confirmed — Order 100% paid in full."
                    : isEs ? "Pendiente al emitirse el Certificado de Revisión ZxZ, antes de entrega/instalación." : "Due after ZxZ Check Certificate, prior to delivery/installation."}
                </div>
              </div>
            )}
            {splitPayment && activeType === "REMAINING_30" && (
              <div className="mt-2 p-2 rounded-lg border bg-emerald-50 border-emerald-200 text-emerald-800 text-[10px] font-bold text-center">
                ✓ {isEs ? "PEDIDO 100% CANCELADO — Saldo pendiente: ₡0" : "ORDER 100% PAID IN FULL — Remaining balance: ₡0"}
              </div>
            )}
          </div>
        </div>

        {/* Terms, Warranties & Conditions (Amazon Style Clean Box) */}
        {isProformaView ? (
          <div className="mx-3 sm:mx-4 mb-3 p-3 sm:p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-[10px] text-slate-700 space-y-1.5 leading-snug">
            <h5 className="font-black text-slate-900 uppercase tracking-wide text-[10px]">
              {isEs ? "CONFIRMACIÓN DE ENTREGA, GARANTÍAS Y CONDICIONES" : "DELIVERY CONFIRMATION, WARRANTIES & CONDITIONS"}
            </h5>
            <div>
              <strong className="text-slate-900">{isEs ? "1. Plazo de Entrega & Garantía de Puntualidad: " : "1. Delivery Time & Punctuality Guarantee: "}</strong>
              {isEs
                ? `Tiempo / fecha estimada de entrega: ${deliveryEstimate}. Si el tiempo de entrega excede los 28 días, se emitirá un descuento compensatorio.`
                : `Estimated delivery time / date: ${deliveryEstimate}. If delivery time exceeds 28 days, a compensatory discount will be issued.`}
            </div>
            <div>
              <strong className="text-slate-900">{isEs ? "2. Garantía de Productos (1 Año): " : "2. Product Warranty (1 Year): "}</strong>
              {isEs
                ? "Todos los productos cuentan con 1 año de garantía contra defectos de fabricación."
                : "All products include a 1-year warranty against manufacturing defects."}
            </div>
            <div>
              <strong className="text-slate-900">{isEs ? "3. Garantía de Instalación (3 Meses): " : "3. Installation Warranty (3 Months): "}</strong>
              {isEs
                ? "3 meses de garantía en mano de obra e instalación realizada en el taller ZxZ Mods."
                : "3-month warranty on labor and installation performed by ZxZ Mods workshop."}
            </div>
            <div>
              <strong className="text-slate-900">{isEs ? "4. Condiciones Comerciales y Validez: " : "4. Commercial Terms & Validity: "}</strong>
              {isEs
                ? "Precios con IVA (13%) incluido. Cotización válida por 5 días hábiles. Los pedidos de importación especial no son reembolsables una vez ordenados al proveedor."
                : "Prices include 13% VAT. Quotation valid for 5 business days. Special import orders are non-refundable once placed with the supplier."}
            </div>
            {proformaCfg.customConditions && proformaCfg.customConditions.trim() && (
              <div className="pt-1.5 mt-1 border-t border-dashed border-slate-300 whitespace-pre-line">
                <strong className="text-slate-900">{isEs ? "5. Condiciones Adicionales Acordadas: " : "5. Additional Agreed Conditions: "}</strong>
                {proformaCfg.customConditions.trim()}
              </div>
            )}
          </div>
        ) : (
          <div className="mx-3 sm:mx-4 mb-3 p-2.5 sm:p-3 bg-neutral-50 border border-neutral-200 rounded-lg text-[9.5px] text-neutral-600 space-y-1 leading-snug">
            <h5 className="font-black text-neutral-900 uppercase tracking-wide text-[9.5px]">
              {isEs ? "TÉRMINOS, GARANTÍAS Y CONDICIONES GENERALES" : "TERMS & CONDITIONS"}
            </h5>
            <div>
              <strong className="text-neutral-800">{isEs ? "1. Garantía Oficial ZxZ: " : "1. Official Warranty: "}</strong>
              {isEs
                ? "1 año de garantía en productos contra defectos de fabricación y 3 meses en mano de obra e instalación en taller ZxZ Mods; soporte de por vida en software ECU ZxZ."
                : "1-year warranty on products against manufacturing defects and 3 months on ZxZ Mods workshop installation/labor; lifetime support on ZxZ ECU software."}
            </div>
            <div>
              <strong className="text-neutral-800">{isEs ? "2. Tiempos de Entrega & Importación: " : "2. Delivery & Import Times: "}</strong>
              {isEs
                ? `Entrega estimada: ${deliveryEstimate}. Si el tiempo de entrega excede los 28 días, se emitirá un descuento compensatorio.`
                : `Estimated delivery: ${deliveryEstimate}. If delivery time exceeds 28 days, a compensatory discount will be issued.`}
            </div>
            <div>
              <strong className="text-neutral-800">{isEs ? "3. Atención al Cliente y Facturación: " : "3. Customer Support & Billing: "}</strong>
              {isEs
                ? `Consultas a ventas@zxzmods.com o WhatsApp al ${companyInfo.phone}. Ubicación: ${companyInfo.addressEs}.`
                : `Queries to ventas@zxzmods.com or WhatsApp at ${companyInfo.phone}. Workshop located at ${companyInfo.addressEn}.`}
            </div>
            <div>
              <strong className="text-neutral-800">{isEs ? "4. Política de No Devoluciones: " : "4. No Return Policy: "}</strong>
              {isEs
                ? "Todas las ventas son finales. No se aceptan devoluciones en componentes eléctricos, repuestos instalados ni órdenes especiales de importación una vez confirmados o entregados. Cobertura estricta bajo garantía por defectos de fábrica."
                : "All sales are final. No returns on electrical components, installed parts, or direct import orders once confirmed or delivered. Strictly covered by warranty for manufacturing defects."}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="p-3 border-t border-neutral-200 text-center text-[10px] text-neutral-500 space-y-0.5 bg-white">
          <p className="font-bold text-neutral-800">
            {isEs ? "¡Gracias por confiar en ZxZ Mods Costa Rica!" : "Thank you for shopping with ZxZ Mods Costa Rica!"}
          </p>
          <p className="text-[9.5px] text-neutral-400">
            {isProformaView
              ? (isEs
                  ? "Comprobante previo de compra y confirmación de garantías y condiciones. No constituye recibo de pago hasta la confirmación de fondos."
                  : "Pre-purchase receipt confirming delivery estimate, warranties, and terms. Does not constitute a payment receipt until funds are verified.")
              : (isEs
                  ? "Este documento constituye un comprobante formal de pago generado automáticamente para registros del cliente."
                  : "This document serves as a formal payment receipt generated automatically for customer records.")}
          </p>
          <div className="pt-1 flex items-center justify-center gap-2 text-[9.5px] font-semibold text-neutral-600">
            <span>{isEs ? "Soporte:" : "Support:"} {companyInfo.phone}</span>
            <span>•</span>
            <a
              href={COMPANY_CONFIG.contact.social.facebook}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-neutral-900 transition underline-offset-2 hover:underline"
            >
              Facebook
            </a>
            <span>•</span>
            <a
              href={COMPANY_CONFIG.contact.social.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-neutral-900 transition underline-offset-2 hover:underline"
            >
              Instagram
            </a>
            <span>•</span>
            <a
              href={companyInfo.googleMapsLink}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-neutral-900 transition underline-offset-2 hover:underline"
            >
              Google Maps
            </a>
          </div>
        </div>
      </div>

      {/* Embedded Print CSS Rules */}
      <style jsx global>{`
        @media print {
          body {
            background-color: #ffffff !important;
            padding: 0 !important;
          }
          .no-print {
            display: none !important;
          }
          .receipt-container {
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
