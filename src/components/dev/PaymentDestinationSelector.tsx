"use client";

import React, { useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { formatCRC } from "@/lib/i18n";
import { BackdoorSelect } from "@/components/dev/BackdoorDesignPrimitives";
import {
  PAYMENT_DESTINATION_OPTIONS,
  PaymentDestinationId,
  PaymentStageKey,
  getPaymentDestinationForStage,
  getPaymentDestinationMeta,
} from "@/lib/staffOrderControls";
import { Landmark, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";

interface PaymentDestinationSelectorProps {
  order: any;
  stage: PaymentStageKey;
  amountCRC?: number;
  required?: boolean;
  labelEs?: string;
  labelEn?: string;
  compact?: boolean;
  onSaved?: (updatedOrder: any, accountId: PaymentDestinationId) => void;
}

/**
 * STRICTLY BACKDOOR STAFF-ONLY (*un) COMPONENT
 * Selects and persists the destination account for a payment stage
 * (Colones Bank Account, Meraki Bank Account USA, PayPal, Cash)
 * for accurate account balance tracking.
 */
export function PaymentDestinationSelector({
  order,
  stage,
  amountCRC,
  required = true,
  labelEs,
  labelEn,
  compact = false,
  onSaved,
}: PaymentDestinationSelectorProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const existingRecord = getPaymentDestinationForStage(order, stage);
  const [optimisticAcc, setOptimisticAcc] = useState<PaymentDestinationId | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentAccountId: string = optimisticAcc || existingRecord?.accountId || "";
  const currentMeta = getPaymentDestinationMeta(currentAccountId);
  const isMissingRequired = required && !currentAccountId && (amountCRC === undefined || amountCRC > 0);

  const handleSelect = async (nextVal: string) => {
    if (!order?.id || !nextVal) return;
    const accId = nextVal as PaymentDestinationId;
    setOptimisticAcc(accId);
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/sys/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentDestination: {
            stage,
            accountId: accId,
            amountCRC: typeof amountCRC === "number" && amountCRC >= 0 ? Math.round(amountCRC) : undefined,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setOptimisticAcc(null);
        throw new Error(
          data?.error ||
            (isEs ? "No se pudo guardar el destino del pago" : "Failed to save payment destination")
        );
      }
      setOptimisticAcc(null);
      if (data.order && onSaved) {
        onSaved(data.order, accId);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Error");
    } finally {
      setSaving(false);
    }
  };

  const titleText = isEs
    ? labelEs || "Destino del Pago (Cuenta)"
    : labelEn || "Payment Destination (Account)";

  return (
    <div
      className={`rounded-xl border transition-colors ${
        compact ? "p-2.5 space-y-2" : "p-3.5 space-y-2.5"
      } ${
        isMissingRequired
          ? "bg-[#FEF2F2] border-[#FECACA]"
          : currentAccountId
          ? "bg-[#ECFDF5]/80 border-[#A7F3D0]"
          : "bg-[#F8FAFC] border-[#E2E8F0]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <Landmark
            className={`w-3.5 h-3.5 shrink-0 ${
              isMissingRequired
                ? "text-[#991B1B]"
                : currentAccountId
                ? "text-[#065F46]"
                : "text-[#0F172A]"
            }`}
          />
          <span className="text-[11px] font-bold text-[#0F172A] truncate">
            {titleText}
          </span>
          <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#0F172A] text-white shrink-0">
            *un
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {saving ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0284C7]">
              <Loader2 className="w-3 h-3 animate-spin" />
              {isEs ? "Guardando..." : "Saving..."}
            </span>
          ) : currentMeta ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-[#065F46] border border-[#A7F3D0]">
              <CheckCircle2 className="w-3 h-3 text-[#059669]" />
              <span>{isEs ? currentMeta.shortEs : currentMeta.shortEn}</span>
            </span>
          ) : isMissingRequired ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-[#991B1B] border border-[#FECACA]">
              <AlertTriangle className="w-3 h-3 text-[#C02030]" />
              <span>{isEs ? "Obligatorio para avanzar" : "Required to advance"}</span>
            </span>
          ) : null}
        </div>
      </div>

      <BackdoorSelect
        value={currentAccountId}
        onChange={handleSelect}
        disabled={saving}
        placeholder={
          isEs
            ? "Seleccionar cuenta destino del pago..."
            : "Select payment destination account..."
        }
        options={PAYMENT_DESTINATION_OPTIONS.map((opt) => ({
          value: opt.id,
          label: isEs ? opt.labelEs : opt.labelEn,
        }))}
      />

      {typeof amountCRC === "number" && amountCRC > 0 && currentMeta && (
        <div className="flex items-center justify-between text-[10px] text-[#475569] font-mono tabular-nums pt-0.5">
          <span>
            {isEs ? "Monto registrado a cuenta:" : "Amount recorded to account:"}
          </span>
          <span className="font-bold text-[#0F172A]">
            {formatCRC(amountCRC)} → {isEs ? currentMeta.shortEs : currentMeta.shortEn}
          </span>
        </div>
      )}

      {errorMsg && (
        <p className="text-[11px] font-semibold text-[#991B1B]">{errorMsg}</p>
      )}
    </div>
  );
}
