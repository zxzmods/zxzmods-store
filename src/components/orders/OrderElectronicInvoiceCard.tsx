"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { formatCRC } from "@/lib/i18n";
import {
  extractElectronicInvoice,
  computeIncludedVatBreakdown,
} from "@/lib/orderReceipt";
import {
  Receipt,
  CheckCircle2,
  Loader2,
  Save,
  Trash2,
} from "lucide-react";

interface OrderElectronicInvoiceCardProps {
  order: {
    id: string;
    status: string;
    totalCRC: number;
    customerName?: string | null;
    customerPhone?: string | null;
    guestEmail?: string | null;
    requiresElectronicInvoice?: boolean;
    electronicInvoiceJson?: string | Record<string, any> | null;
    user?: {
      displayName?: string | null;
      email?: string | null;
      phoneNumber?: string | null;
    } | null;
  };
  mode: "staff" | "client";
  onSaved?: (updatedOrder: any) => void;
}

export function OrderElectronicInvoiceCard({
  order,
  mode,
  onSaved,
}: OrderElectronicInvoiceCardProps) {
  const { lang, t } = useLanguage();
  const isEs = lang === "es";

  const existing = extractElectronicInvoice(order);

  const [enabled, setEnabled] = useState<boolean>(Boolean(order.requiresElectronicInvoice));
  const [idType, setIdType] = useState<string>(existing?.idType || "JURIDICA");
  const [idNumber, setIdNumber] = useState<string>(existing?.idNumber || "");
  const [companyName, setCompanyName] = useState<string>(
    existing?.companyName || order.customerName || order.user?.displayName || ""
  );
  const [email, setEmail] = useState<string>(
    existing?.email || order.guestEmail || order.user?.email || ""
  );
  const [phone, setPhone] = useState<string>(
    existing?.phone || order.customerPhone || order.user?.phoneNumber || ""
  );
  const [economicActivity, setEconomicActivity] = useState<string>(
    existing?.economicActivity || ""
  );
  const [details, setDetails] = useState<string>(existing?.details || "");

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    msg: string;
  } | null>(null);

  useEffect(() => {
    const parsed = extractElectronicInvoice(order);
    setEnabled(Boolean(order.requiresElectronicInvoice));
    setIdType(parsed?.idType || "JURIDICA");
    setIdNumber(parsed?.idNumber || "");
    setCompanyName(
      parsed?.companyName || order.customerName || order.user?.displayName || ""
    );
    setEmail(parsed?.email || order.guestEmail || order.user?.email || "");
    setPhone(parsed?.phone || order.customerPhone || order.user?.phoneNumber || "");
    setEconomicActivity(parsed?.economicActivity || "");
    setDetails(parsed?.details || "");
    setFeedback(null);
  }, [order.id, order.requiresElectronicInvoice, order.electronicInvoiceJson]);

  if (String(order.status || "").toUpperCase() === "CANCELLED") {
    return null;
  }

  const { netCRC, vatCRC } = computeIncludedVatBreakdown(order.totalCRC);
  const endpoint =
    mode === "staff"
      ? `/api/sys/orders/${order.id}`
      : `/api/orders/${order.id}`;

  const handleSave = async (forceDisable = false) => {
    const targetEnabled = forceDisable ? false : enabled;
    if (targetEnabled) {
      if (!companyName.trim() || !idNumber.trim()) {
        setFeedback({
          type: "error",
          msg: isEs
            ? "Debes completar la Razón Social / Nombre y el número de cédula."
            : "Please enter both Legal Name and Tax ID number.",
        });
        return;
      }
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requiresElectronicInvoice: targetEnabled,
          electronicInvoice: targetEnabled
            ? {
                companyName: companyName.trim(),
                idType,
                idNumber: idNumber.trim(),
                email: email.trim(),
                phone: phone.trim(),
                economicActivity: economicActivity.trim() || null,
                details: details.trim() || null,
              }
            : null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error ||
            (isEs
              ? "No se pudo guardar la Factura Electrónica."
              : "Failed to save Electronic Invoice.")
        );
      }
      if (forceDisable) setEnabled(false);
      if (onSaved && data.order) {
        onSaved(data.order);
      }
      setFeedback({
        type: "success",
        msg: targetEnabled
          ? isEs
            ? "Factura Electrónica guardada. Ya se refleja en el comprobante PDF y correo."
            : "Electronic Invoice saved. It is now reflected on the PDF receipt and email."
          : isEs
          ? "Factura Electrónica removida de esta orden."
          : "Electronic Invoice removed from this order.",
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        msg: err?.message || (isEs ? "Error de conexión." : "Network error."),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <Receipt className="w-4 h-4 text-[#1E3A8A]" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
            {isEs
              ? "Factura Electrónica (Hacienda CR)"
              : "Electronic Invoice (Hacienda CR)"}
          </h3>
        </div>

        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => {
              setEnabled(e.target.checked);
              setFeedback(null);
            }}
            className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A] focus:ring-[#1E3A8A]"
          />
          <span className="text-xs font-bold text-slate-800">
            {isEs ? "Activar Factura Electrónica" : "Enable Electronic Invoice"}
          </span>
        </label>
      </div>

      {!enabled ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
          <span>
            {isEs
              ? "IVA (13%) ya está incluido en todos los precios. Activa esta opción si se requiere emitir Factura Electrónica y reflejar los datos fiscales en el comprobante PDF."
              : "13% VAT is already included in all prices. Enable this option to add Electronic Invoice details and display them on the PDF receipt."}
          </span>
          {order.requiresElectronicInvoice && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(true)}
              className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>{isEs ? "Desactivar y Guardar" : "Disable & Save"}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Included 13% VAT Preview */}
          <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-[#1E3A8A] inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{t.checkoutFacturaTaxBadge || (isEs ? "IVA 13% incluido (sin recargo)" : "13% VAT included (no surcharge)")}</span>
            </span>
            <div className="flex items-center gap-3 font-mono text-slate-800">
              <span>
                {isEs ? "Base:" : "Net:"} <strong>{formatCRC(netCRC)}</strong>
              </span>
              <span className="text-[#1E3A8A]">
                {isEs ? "IVA 13%:" : "VAT 13%:"} <strong>{formatCRC(vatCRC)}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                {isEs ? "Tipo de Identificación *" : "ID Type *"}
              </label>
              <select
                value={idType}
                onChange={(e) => setIdType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
              >
                <option value="JURIDICA">{isEs ? "Cédula Jurídica" : "Legal Entity ID (Jurídica)"}</option>
                <option value="FISICA">{isEs ? "Cédula Física" : "Individual ID (Física)"}</option>
                <option value="DIMEX">DIMEX</option>
                <option value="NITE">NITE</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                {isEs ? "Número de Cédula *" : "ID Number *"}
              </label>
              <input
                type="text"
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
                placeholder={idType === "JURIDICA" ? "3-101-XXXXXX" : "1-XXXX-XXXX"}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                {isEs ? "Razón Social / Nombre Completo *" : "Legal Name / Full Name *"}
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder={isEs ? "Ej: Inversiones XYZ S.A." : "E.g. Company Name S.A."}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                {isEs ? "Correo para Facturación" : "Billing Email"}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="facturacion@empresa.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                {isEs ? "Teléfono" : "Phone"}
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+506 8888-8888"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                {isEs ? "Actividad Económica (opcional)" : "Economic Activity (optional)"}
              </label>
              <input
                type="text"
                value={economicActivity}
                onChange={(e) => setEconomicActivity(e.target.value)}
                placeholder={isEs ? "Ej: Comercio al por menor" : "E.g. Retail trade"}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                {isEs ? "Notas / Referencia (opcional)" : "Notes / Reference (optional)"}
              </label>
              <input
                type="text"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={isEs ? "Ej: Orden de compra #123" : "E.g. PO #123"}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {order.requiresElectronicInvoice && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isEs ? "Quitar Factura" : "Remove Invoice"}</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(false)}
              className="px-4 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold transition inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>
                {saving
                  ? isEs ? "Guardando..." : "Saving..."
                  : isEs ? "Guardar Factura Electrónica" : "Save Electronic Invoice"}
              </span>
            </button>
          </div>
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
