"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/context/LanguageContext";
import {
  ReceiptOrderData,
  extractProformaConfig,
  resolveDeliveryEstimateLabel,
  generateProformaTextSummary,
} from "@/lib/orderReceipt";
import {
  FileText,
  ExternalLink,
  Copy,
  Link2,
  Mail,
  Check,
  Loader2,
  ShieldCheck,
  Clock,
} from "lucide-react";

interface OrderProformaCardProps {
  order: ReceiptOrderData;
  deliveryEstimate: string;
  onDeliveryEstimateChange: (val: string) => void;
  customConditions: string;
  onCustomConditionsChange: (val: string) => void;
  defaultRecipientEmail?: string;
  sellRate?: number;
  onOrderUpdated?: (updatedOrder: any) => void;
}

export function OrderProformaCard({
  order,
  deliveryEstimate,
  onDeliveryEstimateChange,
  customConditions,
  onCustomConditionsChange,
  defaultRecipientEmail,
  sellRate = 455.21,
  onOrderUpdated,
}: OrderProformaCardProps) {
  const { lang, t } = useLanguage();
  const isEs = lang === "es";

  const proformaCfg = extractProformaConfig(order);
  const autoDefaultDelivery = resolveDeliveryEstimateLabel(
    { ...order, serviceDocumentsJson: null },
    lang
  );

  const [recipientEmail, setRecipientEmail] = useState(
    defaultRecipientEmail || order.guestEmail || order.user?.email || ""
  );
  const [docLang, setDocLang] = useState<"es" | "en">(lang);
  const [copiedMode, setCopiedMode] = useState<"text" | "link" | null>(null);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    msg: string;
  } | null>(null);

  useEffect(() => {
    const nextEmail =
      defaultRecipientEmail || order.guestEmail || order.user?.email || "";
    if (nextEmail && !recipientEmail) {
      setRecipientEmail(nextEmail);
    }
  }, [defaultRecipientEmail, order.guestEmail, order.user?.email, recipientEmail]);

  const buildLiveOrderForPreview = (): ReceiptOrderData => {
    let baseDocs: Record<string, any> = {};
    try {
      baseDocs =
        typeof order.serviceDocumentsJson === "string"
          ? JSON.parse(order.serviceDocumentsJson)
          : order.serviceDocumentsJson || {};
    } catch {
      baseDocs = {};
    }
    return {
      ...order,
      serviceDocumentsJson: JSON.stringify({
        ...baseDocs,
        proforma: {
          ...(baseDocs.proforma || {}),
          deliveryEstimate: deliveryEstimate.trim() || null,
          customConditions: customConditions.trim() || null,
        },
      }),
    };
  };

  const buildShareUrl = () => {
    if (typeof window === "undefined") return "";
    const u = new URL(`/pedidos/${order.id}/comprobante`, window.location.origin);
    u.searchParams.set("type", "PROFORMA");
    u.searchParams.set("lang", docLang);
    return u.toString();
  };

  const persistProformaFieldsSilently = async () => {
    try {
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proformaDeliveryEstimate: deliveryEstimate.trim(),
          proformaCustomConditions: customConditions.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data.order && onOrderUpdated) {
        onOrderUpdated(data.order);
      }
    } catch {}
  };

  const handleOpenPdf = async () => {
    await persistProformaFieldsSilently();
    const url = buildShareUrl();
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleCopyText = async () => {
    try {
      const liveOrder = buildLiveOrderForPreview();
      const summary = generateProformaTextSummary(
        liveOrder,
        docLang,
        sellRate,
        buildShareUrl()
      );
      await navigator.clipboard.writeText(summary);
      setCopiedMode("text");
      setTimeout(() => setCopiedMode(null), 2400);
    } catch {}
  };

  const handleCopyLink = async () => {
    try {
      await persistProformaFieldsSilently();
      await navigator.clipboard.writeText(buildShareUrl());
      setCopiedMode("link");
      setTimeout(() => setCopiedMode(null), 2400);
    } catch {}
  };

  const handleSendEmail = async () => {
    const email = recipientEmail.trim();
    if (!email || !email.includes("@")) {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Ingresa un correo electrónico válido."
          : "Please enter a valid email address.",
      });
      return;
    }

    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sys/orders/${order.id}/send-proforma`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientEmail: email,
          lang: docLang,
          deliveryEstimate: deliveryEstimate.trim(),
          customConditions: customConditions.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error ||
            (isEs ? "Error al enviar correo." : "Failed to send email.")
        );
      }
      if (data.order && onOrderUpdated) {
        onOrderUpdated(data.order);
      }
      setFeedback({
        type: "success",
        msg: `${t.orderProformaSentSuccess} (${email})`,
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        msg: err?.message || (isEs ? "Error de red." : "Network error."),
      });
    } finally {
      setSending(false);
    }
  };

  if (String(order.status || "").toUpperCase() === "CANCELLED") {
    return null;
  }

  return (
    <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#1E3A8A]" />
          <span>{t.orderProformaSectionTitle}</span>
        </h3>

        <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 text-[10px] font-bold">
          <button
            type="button"
            onClick={() => setDocLang("es")}
            className={`px-2 py-0.5 rounded transition ${
              docLang === "es"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            ES
          </button>
          <button
            type="button"
            onClick={() => setDocLang("en")}
            className={`px-2 py-0.5 rounded transition ${
              docLang === "en"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            EN
          </button>
        </div>
      </div>

      {/* Included Guarantees Summary Pill */}
      <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 flex items-start gap-2 leading-snug">
        <ShieldCheck className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
        <div>
          <span className="font-bold text-slate-900">
            {isEs ? "Incluye automáticamente: " : "Automatically includes: "}
          </span>
          {isEs
            ? "Garantía 1 año producto • 3 meses instalación • Entrega 7-21 días (si excede 28 días se emite descuento) • Plan de pago activo (100% o 70%/30%)."
            : "1-year product warranty • 3-month installation warranty • 7-21 days delivery (discount issued if >28 days) • Active payment plan (100% or 70%/30%)."}
        </div>
      </div>

      {/* Editable Delivery Estimate & Custom Conditions */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
            {t.orderProformaDeliveryLabel}
          </label>
          <input
            type="text"
            value={deliveryEstimate}
            onChange={(e) => onDeliveryEstimateChange(e.target.value)}
            placeholder={`${t.orderProformaDeliveryPlaceholder} (Auto: ${autoDefaultDelivery})`}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900 transition"
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
            {t.orderProformaConditionsLabel}
          </label>
          <textarea
            rows={2}
            value={customConditions}
            onChange={(e) => onCustomConditionsChange(e.target.value)}
            placeholder={t.orderProformaConditionsPlaceholder}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900 transition resize-none"
          />
        </div>
      </div>

      {/* Quick Actions: View/Download PDF, Copy Text, Copy Link */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={handleOpenPdf}
          className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>{t.orderProformaViewPdf}</span>
        </button>

        <button
          type="button"
          onClick={handleCopyText}
          className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
        >
          {copiedMode === "text" ? (
            <Check className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-slate-500" />
          )}
          <span>
            {copiedMode === "text"
              ? t.orderProformaCopiedText
              : t.orderProformaCopyText}
          </span>
        </button>

        <button
          type="button"
          onClick={handleCopyLink}
          className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
        >
          {copiedMode === "link" ? (
            <Check className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <Link2 className="w-3.5 h-3.5 text-slate-500" />
          )}
          <span>
            {copiedMode === "link"
              ? t.orderProformaCopiedLink
              : t.orderProformaCopyLink}
          </span>
        </button>
      </div>

      {/* Send Formal Proforma Directly by Email */}
      <div className="pt-2.5 border-t border-slate-100 space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={recipientEmail}
            onChange={(e) => setRecipientEmail(e.target.value)}
            placeholder={
              isEs ? "Correo del cliente..." : "Customer email address..."
            }
            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900 transition"
          />
          <button
            type="button"
            disabled={sending}
            onClick={handleSendEmail}
            className="px-4 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-2xs disabled:opacity-50 cursor-pointer shrink-0"
          >
            {sending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mail className="w-3.5 h-3.5" />
            )}
            <span>
              {sending ? t.orderProformaSendingEmail : t.orderProformaSendEmail}
            </span>
          </button>
        </div>

        {proformaCfg.lastSentAt && (
          <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>
              {isEs ? "Último envío:" : "Last sent:"}{" "}
              {new Date(proformaCfg.lastSentAt).toLocaleString(
                isEs ? "es-CR" : "en-US"
              )}
              {proformaCfg.lastSentTo ? ` → ${proformaCfg.lastSentTo}` : ""}
            </span>
          </div>
        )}

        {feedback && (
          <div
            className={`px-3 py-2 rounded-xl text-[11px] font-semibold border ${
              feedback.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-rose-50 text-rose-800 border-rose-200"
            }`}
          >
            {feedback.msg}
          </div>
        )}
      </div>
    </div>
  );
}
