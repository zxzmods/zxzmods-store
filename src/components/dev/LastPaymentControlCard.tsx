"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { formatCRC } from "@/lib/i18n";
import {
  LastPaymentInitialMode,
  computeLastPaymentAmounts,
  extractLastPayment,
} from "@/lib/splitPayment";
import { computeOrderInstallationSummary } from "@/lib/orderFinancials";
import { getPaymentDestinationForStage } from "@/lib/staffOrderControls";
import { PaymentDestinationSelector } from "@/components/dev/PaymentDestinationSelector";
import { uploadPaymentProof } from "@/lib/clientPaymentUpload";
import {
  FileText,
  ExternalLink,
  Link2,
  Mail,
  Check,
  CheckCircle2,
  Upload,
  Loader2,
  ShieldAlert,
  Clock,
  XCircle,
  Wrench,
  RotateCcw,
} from "lucide-react";

interface LastPaymentControlCardProps {
  order: any;
  partsNetCRC: number;
  installationCostCRC: number;
  serviceCostCRC: number;
  initialMode: LastPaymentInitialMode;
  onInitialModeChange: (mode: LastPaymentInitialMode) => void;
  initialValue: string;
  onInitialValueChange: (val: string) => void;
  catalogProducts?: any[];
  catalogCombos?: any[];
  liveItems?: any[];
  showFinalProofControls?: boolean;
  onOrderUpdated?: (updatedOrder: any) => void;
}

export function LastPaymentControlCard({
  order,
  partsNetCRC,
  installationCostCRC: _installationCostCRC,
  serviceCostCRC,
  initialMode,
  onInitialModeChange,
  initialValue,
  onInitialValueChange,
  catalogProducts = [],
  catalogCombos = [],
  liveItems,
  showFinalProofControls = false,
  onOrderUpdated,
}: LastPaymentControlCardProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const lp = extractLastPayment(order);
  const autoInstall = useMemo(
    () =>
      computeOrderInstallationSummary(
        liveItems ? { ...order, items: liveItems } : order,
        catalogProducts,
        catalogCombos
      ),
    [order, liveItems, catalogProducts, catalogCombos]
  );

  const [isManualOverride, setIsManualOverride] = useState<boolean>(
    Boolean(lp?.manualInstallOverride)
  );
  const [installPriceInput, setInstallPriceInput] = useState<string>(
    String(
      lp?.manualInstallOverride
        ? autoInstall.installationPriceCRC
        : autoInstall.autoTotalInstallationCRC
    )
  );
  const [estimatedHoursInput, setEstimatedHoursInput] = useState<string>(
    String(
      lp?.manualInstallOverride && autoInstall.estimatedHours > 0
        ? autoInstall.estimatedHours
        : autoInstall.autoEstimatedHours > 0
        ? autoInstall.autoEstimatedHours
        : ""
    )
  );

  // Keep installation price & estimated hours live-synced with items unless staff explicitly overrode them
  useEffect(() => {
    if (!isManualOverride) {
      setInstallPriceInput(String(autoInstall.autoTotalInstallationCRC));
      setEstimatedHoursInput(
        autoInstall.autoEstimatedHours > 0 ? String(autoInstall.autoEstimatedHours) : ""
      );
    }
  }, [
    isManualOverride,
    autoInstall.autoTotalInstallationCRC,
    autoInstall.autoEstimatedHours,
  ]);

  const effectiveTotalInstallCRC = Math.max(0, Math.round(Number(installPriceInput) || 0));
  const effectiveIncludedInstallCRC = Math.min(
    effectiveTotalInstallCRC,
    autoInstall.autoIncludedInstallationCRC
  );
  const effectivePayableInstallCRC = Math.max(
    0,
    effectiveTotalInstallCRC - effectiveIncludedInstallCRC
  );
  const effectiveEstHours = Math.max(0, Math.round((Number(estimatedHoursInput) || 0) * 10) / 10);

  const calc = computeLastPaymentAmounts({
    partsNetCRC,
    installationCostCRC: effectivePayableInstallCRC,
    serviceCostCRC,
    initialMode,
    initialInputValue: Math.max(0, parseFloat(initialValue) || 0),
  });

  const [recipientEmail, setRecipientEmail] = useState(
    order?.guestEmail || order?.user?.email || ""
  );
  const [sendingEmail, setSendingEmail] = useState(false);
  const [uploadingFinal, setUploadingFinal] = useState(false);
  const [confirmingFinal, setConfirmingFinal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  const agreementUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/pedidos/${order.id}/acuerdo-pago-final?lang=${lang}`
      : `/pedidos/${order.id}/acuerdo-pago-final?lang=${lang}`;

  const saveConfigSilently = async (opts?: {
    totalInstallCRC?: number;
    payableInstallCRC?: number;
    estHours?: number;
    manualOverride?: boolean;
  }) => {
    const useManual = opts?.manualOverride ?? isManualOverride;
    const totalCRC = opts?.totalInstallCRC ?? effectiveTotalInstallCRC;
    const payableCRC = opts?.payableInstallCRC ?? effectivePayableInstallCRC;
    const estH = opts?.estHours ?? effectiveEstHours;
    try {
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentPlan: "LAST_PAYMENT",
          lastPaymentInitialMode: initialMode,
          lastPaymentInitialValue: Math.max(0, parseFloat(initialValue) || 0),
          lastPaymentTotalInstallCRC: totalCRC,
          lastPaymentInstallCostCRC: payableCRC,
          lastPaymentEstimatedHours: estH,
          lastPaymentManualOverride: useManual,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data.order && onOrderUpdated) {
        onOrderUpdated(data.order);
      }
    } catch {}
  };

  const handleResetAutoInstall = async () => {
    setIsManualOverride(false);
    setInstallPriceInput(String(autoInstall.autoTotalInstallationCRC));
    setEstimatedHoursInput(
      autoInstall.autoEstimatedHours > 0 ? String(autoInstall.autoEstimatedHours) : ""
    );
    await saveConfigSilently({
      totalInstallCRC: autoInstall.autoTotalInstallationCRC,
      payableInstallCRC: autoInstall.autoExtraPayableInstallationCRC,
      estHours: autoInstall.autoEstimatedHours,
      manualOverride: false,
    });
  };

  const handleOpenAgreement = async () => {
    await saveConfigSilently();
    window.open(agreementUrl, "_blank", "noopener,noreferrer");
  };

  const handleCopyAgreementLink = async () => {
    await saveConfigSilently();
    try {
      await navigator.clipboard.writeText(agreementUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {}
  };

  const handleSendAgreementEmail = async () => {
    const email = recipientEmail.trim();
    if (!email || !email.includes("@")) {
      setFeedback({
        type: "error",
        msg: isEs ? "Ingresa un correo electrónico válido." : "Enter a valid email address.",
      });
      return;
    }
    setSendingEmail(true);
    setFeedback(null);
    try {
      await saveConfigSilently();
      const res = await fetch(`/api/sys/orders/${order.id}/send-last-payment-agreement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientEmail: email, lang }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Error al enviar acuerdo.");
      }
      if (data.order && onOrderUpdated) onOrderUpdated(data.order);
      setFeedback({
        type: "success",
        msg: isEs
          ? `Acuerdo Legal Last Payment enviado a ${email}`
          : `Last Payment Legal Agreement sent to ${email}`,
      });
    } catch (err: any) {
      setFeedback({ type: "error", msg: err?.message || "Error de conexión." });
    } finally {
      setSendingEmail(false);
    }
  };

  const handleUploadFinalProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFinal(true);
    setFeedback(null);
    try {
      const up = await uploadPaymentProof(file);
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentPlan: "LAST_PAYMENT",
          lastPaymentFinalProofUrl: up.url,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Error al guardar comprobante final.");
      }
      if (data.order && onOrderUpdated) onOrderUpdated(data.order);
      setFeedback({
        type: "success",
        msg: isEs
          ? "Comprobante de Pago Final adjuntado correctamente."
          : "Final Payment proof uploaded successfully.",
      });
    } catch (err: any) {
      setFeedback({ type: "error", msg: err?.message || "Error al subir comprobante." });
    } finally {
      setUploadingFinal(false);
      e.target.value = "";
    }
  };

  const handleConfirmFinalPayment = async () => {
    const hasFinalDest = Boolean(getPaymentDestinationForStage(order, "LAST_FINAL")?.accountId);
    if (calc.finalBalanceCRC > 0 && !hasFinalDest) {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Debes seleccionar primero el Destino del Pago (*un) antes de confirmar el Pago Final."
          : "You must select a Payment Destination (*un) before confirming the Final Payment.",
      });
      return;
    }
    setConfirmingFinal(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmLastPaymentFinal: true }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Error al confirmar pago final.");
      }
      if (data.order && onOrderUpdated) onOrderUpdated(data.order);
      setFeedback({
        type: "success",
        msg: isEs
          ? "Pago Final confirmado (100% cancelado) y comprobante enviado al cliente."
          : "Final Payment confirmed (100% paid) and receipt sent to customer.",
      });
    } catch (err: any) {
      setFeedback({ type: "error", msg: err?.message || "Error al confirmar." });
    } finally {
      setConfirmingFinal(false);
    }
  };

  const handleRejectFinalPayment = async () => {
    setConfirmingFinal(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rejectLastPaymentFinal: true,
          lastPaymentFinalRejectionReason: isEs
            ? "Comprobante final no verificado"
            : "Final payment proof not verified",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Error al rechazar comprobante.");
      }
      if (data.order && onOrderUpdated) onOrderUpdated(data.order);
      setFeedback({
        type: "success",
        msg: isEs ? "Comprobante final marcado como rechazado." : "Final proof marked as rejected.",
      });
    } catch (err: any) {
      setFeedback({ type: "error", msg: err?.message || "Error al rechazar." });
    } finally {
      setConfirmingFinal(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-3.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#1E3A8A] shrink-0" />
          <span className="font-extrabold text-[#1E3A8A] uppercase tracking-wider text-[11px]">
            Last Payment — {isEs ? "Configuración y Acuerdo Legal" : "Config & Legal Agreement"}
          </span>
        </div>
        {lp?.finalConfirmed && (
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-black">
            ✓ 100% {isEs ? "CANCELADO" : "PAID"}
          </span>
        )}
      </div>

      {/* Initial Payment Configuration */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
            {isEs ? "Tipo de Monto Inicial" : "Initial Amount Mode"}
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onInitialModeChange("AMOUNT")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition ${
                initialMode === "AMOUNT"
                  ? "bg-[#1E3A8A] text-white border-[#1E3A8A]"
                  : "bg-white text-slate-700 border-slate-300"
              }`}
            >
              {isEs ? "Monto (₡)" : "Amount (₡)"}
            </button>
            <button
              type="button"
              onClick={() => onInitialModeChange("PERCENTAGE")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition ${
                initialMode === "PERCENTAGE"
                  ? "bg-[#1E3A8A] text-white border-[#1E3A8A]"
                  : "bg-white text-slate-700 border-slate-300"
              }`}
            >
              {isEs ? "Porcentaje (%)" : "Percent (%)"}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
            {initialMode === "PERCENTAGE"
              ? isEs ? "Porcentaje Inicial (0-100%)" : "Initial % (0-100%)"
              : isEs ? "Monto Inicial en ₡ (0 permitido)" : "Initial CRC (0 allowed)"}
          </label>
          <input
            type="number"
            min="0"
            max={initialMode === "PERCENTAGE" ? 100 : calc.grandTotalCRC}
            value={initialValue}
            onChange={(e) => onInitialValueChange(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-[#1E3A8A]"
          />
        </div>
      </div>

      {/* Installation Price & Estimated Hours (Shown ONLY for Last Payment) */}
      <div className="p-3 rounded-xl bg-white border border-blue-200/90 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#1E3A8A] flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5" />
            <span>
              {isEs
                ? "Instalación y Horas Estimadas (reflejado en Proforma y Acuerdo Legal)"
                : "Installation & Estimated Hours (shown on Proforma & Legal Agreement)"}
            </span>
          </span>
          <div className="flex items-center gap-2">
            {isManualOverride && (
              <button
                type="button"
                onClick={handleResetAutoInstall}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[10px] font-bold transition cursor-pointer"
                title={isEs ? "Volver a la suma automática de productos y combos" : "Reset to automatic sum of products & combos"}
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>{isEs ? "Restablecer auto" : "Reset auto"}</span>
              </button>
            )}
            <span className="text-[10px] font-mono text-slate-500">
              {effectiveEstHours > 0
                ? `${effectiveEstHours} h`
                : isEs ? autoInstall.formattedHoursEs : autoInstall.formattedHoursEn}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
              {isEs ? "Instalación Total Productos + Combos (₡):" : "Total Installation Products + Combos (₡):"}
            </label>
            <input
              type="number"
              min="0"
              value={installPriceInput}
              onChange={(e) => {
                setIsManualOverride(true);
                setInstallPriceInput(e.target.value);
              }}
              onBlur={() => saveConfigSilently({ manualOverride: isManualOverride })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
              {isEs ? "Horas Estimadas de Instalación:" : "Estimated Installation Hours:"}
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={estimatedHoursInput}
              onChange={(e) => {
                setIsManualOverride(true);
                setEstimatedHoursInput(e.target.value);
              }}
              onBlur={() => saveConfigSilently({ manualOverride: isManualOverride })}
              placeholder={String(autoInstall.autoEstimatedHours || 1)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
        </div>
        {effectiveIncludedInstallCRC > 0 && (
          <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-600">
            <span>
              {isEs ? "Ya incluido en combos/productos:" : "Already included in combos/products:"}{" "}
              <strong className="font-mono text-emerald-700">
                {formatCRC(effectiveIncludedInstallCRC)}
              </strong>
            </span>
            <span>
              {isEs ? "Adicional en Saldo Final:" : "Additional in Final Balance:"}{" "}
              <strong className="font-mono text-[#1E3A8A]">
                {formatCRC(effectivePayableInstallCRC)}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Live Consolidated Amounts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-center">
          <span className="text-[10px] font-bold uppercase text-slate-500 block">
            {isEs ? "Total Consolidado" : "Consolidated Total"}
          </span>
          <span className="text-sm font-mono font-black text-slate-900 block mt-0.5">
            {formatCRC(calc.grandTotalCRC)}
          </span>
          <span className="text-[9px] text-slate-500 block">
            {isEs ? "Partes + Instal. + Serv." : "Parts + Install + Serv."}
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
          <span className="text-[10px] font-bold uppercase text-emerald-700 block">
            {isEs ? "Pago Inicial" : "Initial Payment"}
          </span>
          <span className="text-sm font-mono font-black text-emerald-900 block mt-0.5">
            {formatCRC(calc.initialAmountCRC)}
          </span>
          <span className="text-[9px] font-bold text-emerald-700 block">
            {calc.initialAmountCRC === 0
              ? isEs ? "Sin adelanto (₡0)" : "No upfront (₡0)"
              : lp?.initialConfirmed
              ? isEs ? "✓ Confirmado" : "✓ Confirmed"
              : isEs ? "Comprobante #1" : "Proof #1"}
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-blue-100/80 border border-blue-300 text-center">
          <span className="text-[10px] font-bold uppercase text-[#1E3A8A] block">
            {isEs ? "Saldo Final" : "Final Balance"}
          </span>
          <span className="text-sm font-mono font-black text-[#1E3A8A] block mt-0.5">
            {formatCRC(calc.finalBalanceCRC)}
          </span>
          <span className="text-[9px] font-bold text-[#1E3A8A] block">
            {lp?.finalConfirmed
              ? isEs ? "✓ Confirmado" : "✓ Confirmed"
              : lp?.finalProofUrl
              ? isEs ? "En revisión" : "In review"
              : isEs ? "Al terminar instalación" : "Upon completion"}
          </span>
        </div>
      </div>

      {/* Agreement Legal Document Actions */}
      <div className="pt-2 border-t border-blue-200/80 space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleOpenAgreement}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isEs ? "Ver / Descargar Acuerdo Legal PDF" : "View / Download Legal Agreement PDF"}</span>
            <ExternalLink className="w-3 h-3 opacity-75" />
          </button>

          <button
            type="button"
            onClick={handleCopyAgreementLink}
            className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Link2 className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>
              {copiedLink
                ? isEs ? "Enlace Copiado" : "Link Copied"
                : isEs ? "Copiar Enlace del Acuerdo" : "Copy Agreement Link"}
            </span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={recipientEmail}
            onChange={(e) => setRecipientEmail(e.target.value)}
            placeholder={isEs ? "Correo del cliente para enviar acuerdo..." : "Customer email for agreement..."}
            className="flex-1 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#1E3A8A]"
          />
          <button
            type="button"
            disabled={sendingEmail}
            onClick={handleSendAgreementEmail}
            className="px-3.5 py-1.5 rounded-xl bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-50 cursor-pointer shrink-0"
          >
            {sendingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
            <span>{sendingEmail ? (isEs ? "Enviando..." : "Sending...") : (isEs ? "Enviar Acuerdo" : "Send Agreement")}</span>
          </button>
        </div>

        {lp?.agreementSentAt && (
          <div className="flex items-center gap-1.5 text-[10px] text-slate-600">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>
              {isEs ? "Último envío de acuerdo:" : "Agreement last sent:"}{" "}
              {new Date(lp.agreementSentAt).toLocaleString(isEs ? "es-CR" : "en-US")}
              {lp.agreementSentTo ? ` → ${lp.agreementSentTo}` : ""}
            </span>
          </div>
        )}
      </div>

      {/* Final Consolidated Payment Proof Management (in Gestionar) */}
      {showFinalProofControls && (
        <div className="pt-2.5 border-t border-blue-200/80 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-slate-900">
              {isEs
                ? "Comprobante #2 — Pago Final Consolidado (al concluir instalación)"
                : "Proof #2 — Consolidated Final Payment (upon completion)"}
            </span>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[11px] font-bold cursor-pointer transition">
              {uploadingFinal ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-[#1E3A8A]" />
              )}
              <span>{uploadingFinal ? (isEs ? "Subiendo..." : "Uploading...") : (isEs ? "Subir Comprobante Final" : "Upload Final Proof")}</span>
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                disabled={uploadingFinal}
                onChange={handleUploadFinalProof}
              />
            </label>
          </div>

          <PaymentDestinationSelector
            order={order}
            stage="LAST_FINAL"
            amountCRC={calc.finalBalanceCRC}
            required={calc.finalBalanceCRC > 0}
            labelEs="Destino del Pago Final Consolidado"
            labelEn="Consolidated Final Payment Destination"
            compact
            onSaved={(updated) => {
              if (onOrderUpdated) onOrderUpdated(updated);
            }}
          />

          {lp?.finalProofUrl ? (
            <div className="p-3 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <a
                href={lp.finalProofUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-bold text-[#1E3A8A] hover:underline inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isEs ? "Ver Comprobante de Pago Final" : "View Final Payment Proof"}</span>
              </a>

              {!lp.finalConfirmed && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={confirmingFinal}
                    onClick={handleRejectFinalPayment}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{isEs ? "Rechazar" : "Reject"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={confirmingFinal}
                    onClick={handleConfirmFinalPayment}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {confirmingFinal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{isEs ? "Confirmar Pago Final (100%)" : "Confirm Final Payment (100%)"}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-600">
              {isEs
                ? "Aún no se ha adjuntado el comprobante final. Los cobros intermedios de transporte e instalación quedan consolidados en este único pago final."
                : "Final proof not attached yet. Intermediate transport and installation fees are consolidated into this single final payment."}
            </p>
          )}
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
  );
}
