"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { formatCRC, formatUSD } from "@/lib/i18n";
import { BackdoorModal } from "./BackdoorDesignPrimitives";
import {
  ConfigurableParameter,
  ParameterOption,
  resolveOptionColorHex,
  resolveDualParameterConnection,
} from "@/lib/products";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Minus,
  Plus,
  ShoppingCart,
} from "lucide-react";

export interface ToStockParamModalItem {
  type: "PRODUCT" | "COMBO";
  id: string;
  sku: string;
  nameEs: string;
  nameEn: string;
  brandName: string;
  imageUrl: string;
  supplierUrl?: string | null;
  costPPriceUSD: number;
  costSPriceUSD: number;
  costTotalUSD: number;
  costTotalCRC: number;
}

export interface ToStockConfiguredSelection {
  type: "PRODUCT" | "COMBO";
  id: string;
  quantity: number;
  parametersSummary: string;
  chosenImageUrl?: string;
  chosenSupplierUrl?: string;
}

interface ToStockParameterModalProps {
  item: ToStockParamModalItem | null;
  parameters: ConfigurableParameter[];
  onClose: () => void;
  onConfirm: (configured: ToStockConfiguredSelection) => void;
}

function isSelectableParam(p: any): boolean {
  if (!p || typeof p !== "object") return false;
  if (
    p.type === "cart_addon" ||
    p.type === "product_linking" ||
    p.type === "product_link"
  ) {
    return false;
  }
  if (p.type === "text_input") return true;
  if (!Array.isArray(p.options) || p.options.length === 0) return false;
  if (p.type !== "combo_product_choice" && p.options.some((o: any) => Boolean(o?.linkedProductId))) {
    return false;
  }
  return true;
}

export function ToStockParameterModal({
  item,
  parameters,
  onClose,
  onConfirm,
}: ToStockParameterModalProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [step, setStep] = useState<"params" | "quantity">("params");
  const [selectedMap, setSelectedMap] = useState<Record<string, string>>({});
  const [textMap, setTextMap] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState<number>(1);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Initialize default parameter selections when modal opens
  useEffect(() => {
    if (!item || parameters.length === 0) return;
    const defaults: Record<string, string> = {};
    const textDefaults: Record<string, string> = {};
    for (const param of parameters) {
      if (param.type === "text_input") {
        textDefaults[param.id] = "";
        continue;
      }
      if (!Array.isArray(param.options) || param.options.length === 0) continue;
      const defOpt =
        param.options.find((o) => o.isDefault && !o.isOutOfStock) ||
        param.options.find((o) => o.isDefault) ||
        param.options.find((o) => !o.isOutOfStock) ||
        param.options[0];
      if (defOpt) defaults[param.id] = defOpt.id;
    }
    setStep("params");
    setSelectedMap(defaults);
    setTextMap(textDefaults);
    setQuantity(1);
    setValidationError(null);
  }, [item, parameters]);

  // Expand nested parameters from combo_product_choice if applicable
  const expandedParameters = useMemo(() => {
    const full: ConfigurableParameter[] = [];
    for (const p of parameters) {
      full.push(p);
      if (p.type === "text_input") continue;
      const chosenId = selectedMap[p.id];
      const chosenOpt = p.options?.find((o) => o.id === chosenId);
      if (
        chosenOpt?.choiceProductParameters &&
        Array.isArray(chosenOpt.choiceProductParameters)
      ) {
        for (const sub of chosenOpt.choiceProductParameters) {
          if (!isSelectableParam(sub)) continue;
          full.push({
            ...sub,
            sourceProductNameEs: sub.sourceProductNameEs || chosenOpt.labelEs,
            sourceProductNameEn:
              sub.sourceProductNameEn || chosenOpt.labelEn || chosenOpt.labelEs,
          });
        }
      }
    }
    return full;
  }, [parameters, selectedMap]);

  // Ensure nested sub-parameters have a default option selected
  useEffect(() => {
    let changed = false;
    const next = { ...selectedMap };
    for (const p of expandedParameters) {
      if (p.type === "text_input") continue;
      if (!next[p.id] && p.options?.length) {
        const defOpt =
          p.options.find((o) => o.isDefault && !o.isOutOfStock) ||
          p.options.find((o) => o.isDefault) ||
          p.options.find((o) => !o.isOutOfStock) ||
          p.options[0];
        if (defOpt) {
          next[p.id] = defOpt.id;
          changed = true;
        }
      }
    }
    if (changed) setSelectedMap(next);
  }, [expandedParameters, selectedMap]);

  const dualResolution = useMemo(() => {
    if (parameters.length >= 2) {
      return resolveDualParameterConnection(parameters, selectedMap);
    }
    return {
      connection: null,
      opt1: null,
      opt2: null,
      effectivePriceDeltaCRC: 0,
      effectivePriceDeltaUSD: 0,
      effectiveImages: [] as string[],
      effectiveSupplierUrl: undefined as string | undefined,
    };
  }, [parameters, selectedMap]);

  const resolvedSelection = useMemo(() => {
    const summaryParts: Array<{ paramLabel: string; optionLabel: string; colorHex?: string }> = [];
    let img: string | undefined = dualResolution.effectiveImages?.[0] || item?.imageUrl;
    let supUrl: string | undefined =
      dualResolution.effectiveSupplierUrl || item?.supplierUrl || undefined;

    for (const p of expandedParameters) {
      const baseParamName = isEs
        ? p.nameEs || p.nameEn || "Opción"
        : p.nameEn || p.nameEs || "Option";
      const sourcePrefix = p.inheritedFromProduct
        ? isEs
          ? p.sourceProductNameEs || p.sourceProductNameEn
          : p.sourceProductNameEn || p.sourceProductNameEs
        : undefined;
      const pName = sourcePrefix ? `${sourcePrefix} — ${baseParamName}` : baseParamName;

      if (p.type === "text_input") {
        const val = (textMap[p.id] || "").trim();
        if (val) {
          summaryParts.push({ paramLabel: pName, optionLabel: val });
        }
        continue;
      }

      const optId = selectedMap[p.id];
      const opt: ParameterOption | undefined = p.options?.find((o) => o.id === optId);
      if (!opt) continue;
      const oLabel = isEs
        ? opt.labelEs || opt.labelEn || ""
        : opt.labelEn || opt.labelEs || "";
      const hex = resolveOptionColorHex(oLabel, opt.colorHex) || undefined;
      if (!dualResolution.effectiveImages?.length && (opt.imageUrl || opt.images?.[0])) {
        img = opt.imageUrl || opt.images?.[0];
      }
      if (!dualResolution.effectiveSupplierUrl && opt.supplierUrl) {
        supUrl = opt.supplierUrl;
      }
      summaryParts.push({ paramLabel: pName, optionLabel: oLabel, colorHex: hex });
    }

    const parametersSummary = summaryParts
      .map((s) => `${s.paramLabel}: ${s.optionLabel}`)
      .join(" | ");

    return {
      summaryParts,
      parametersSummary,
      previewImageUrl: img || "/images/logo.png",
      chosenSupplierUrl: supUrl,
    };
  }, [expandedParameters, selectedMap, textMap, dualResolution, item, isEs]);

  const handleContinueToQuantity = () => {
    for (const p of expandedParameters) {
      if (p.type === "text_input" && p.required !== false) {
        const val = (textMap[p.id] || "").trim();
        if (!val) {
          const pName = isEs ? p.nameEs || p.nameEn : p.nameEn || p.nameEs;
          setValidationError(
            isEs
              ? `Completa el campo requerido: ${pName}`
              : `Please complete the required field: ${pName}`
          );
          return;
        }
      }
    }
    setValidationError(null);
    setStep("quantity");
  };

  const handleFinalConfirm = () => {
    if (!item) return;
    const safeQty = Math.max(1, Math.min(999, Math.floor(Number(quantity) || 1)));
    onConfirm({
      type: item.type,
      id: item.id,
      quantity: safeQty,
      parametersSummary: resolvedSelection.parametersSummary,
      chosenImageUrl: resolvedSelection.previewImageUrl,
      chosenSupplierUrl: resolvedSelection.chosenSupplierUrl,
    });
  };

  const displayTitle = item ? (isEs ? item.nameEs : item.nameEn || item.nameEs) : "";
  const unitCostUSD = item?.costTotalUSD || 0;
  const unitCostCRC = item?.costTotalCRC || 0;
  const lineCostUSD = Number((unitCostUSD * quantity).toFixed(2));
  const lineCostCRC = unitCostCRC * quantity;

  return (
    <BackdoorModal
      isOpen={Boolean(item)}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      title={
        step === "params"
          ? isEs
            ? "Paso 1 de 2 — Seleccionar Parámetros"
            : "Step 1 of 2 — Select Parameters"
          : isEs
          ? "Paso 2 de 2 — Cantidad para Stock"
          : "Step 2 of 2 — Quantity for Stock"
      }
      subtitle={displayTitle}
      footer={
        step === "params" ? (
          <>
            <button
              type="button"
              onClick={onClose}
              className="zxz-btn-secondary w-full sm:w-auto text-xs"
            >
              {isEs ? "Cancelar" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={handleContinueToQuantity}
              className="zxz-btn-primary w-full sm:w-auto text-xs flex items-center justify-center gap-1.5"
            >
              <span>
                {isEs ? "Continuar a Cantidad" : "Continue to Quantity"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setStep("params")}
              className="zxz-btn-secondary w-full sm:w-auto text-xs flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isEs ? "Cambiar Parámetros" : "Change Parameters"}</span>
            </button>
            <button
              type="button"
              onClick={handleFinalConfirm}
              className="zxz-btn-primary w-full sm:w-auto text-xs flex items-center justify-center gap-1.5"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>
                {isEs
                  ? `Agregar ${quantity}× al Carrito Stock`
                  : `Add ${quantity}× to Stock Cart`}
              </span>
            </button>
          </>
        )
      }
    >
      {item && (
        <div className="space-y-4">
          {/* Step Progress Strip */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setStep("params")}
              className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                step === "params"
                  ? "bg-[#0F172A] text-white border-[#0F172A]"
                  : "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]"
              }`}
            >
              <span className="text-[10px] font-mono font-bold uppercase block opacity-80">
                01
              </span>
              <span className="text-xs font-bold block">
                {isEs ? "Parámetros" : "Parameters"}
              </span>
            </button>
            <div
              className={`px-3 py-2 rounded-xl border text-left transition ${
                step === "quantity"
                  ? "bg-[#0F172A] text-white border-[#0F172A]"
                  : "bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]"
              }`}
            >
              <span className="text-[10px] font-mono font-bold uppercase block opacity-80">
                02
              </span>
              <span className="text-xs font-bold block">
                {isEs ? "Cantidad a Comprar" : "Order Quantity"}
              </span>
            </div>
          </div>

          {/* Product Cost Preview Card */}
          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center gap-3">
            <div className="w-14 h-14 rounded-xl bg-white border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0">
              <img
                src={resolvedSelection.previewImageUrl}
                alt={displayTitle}
                className="max-h-full max-w-full object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = "/images/logo.png";
                }}
              />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-mono text-[#64748B] block">
                {item.brandName} · SKU: {item.sku}
              </span>
              <div className="flex items-baseline gap-2 mt-0.5 font-mono tabular-nums flex-wrap">
                <span className="text-sm font-bold text-[#0F172A]">
                  {formatUSD(unitCostUSD)}
                </span>
                <span className="text-xs text-[#64748B]">
                  ({formatCRC(unitCostCRC)})
                </span>
                <span className="text-[10px] font-sans font-semibold text-[#0284C7]">
                  {isEs ? "Costo unit. (P+S)" : "Unit cost (P+S)"}
                </span>
              </div>
            </div>
          </div>

          {validationError && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-semibold">
              {validationError}
            </div>
          )}

          {/* STEP 1: PARAMETER SELECTION */}
          {step === "params" && (
            <div className="space-y-4">
              {expandedParameters.map((param) => {
                const pLabel = isEs
                  ? param.nameEs || param.nameEn
                  : param.nameEn || param.nameEs;
                const sourceProductLabel = param.inheritedFromProduct
                  ? isEs
                    ? param.sourceProductNameEs || param.sourceProductNameEn
                    : param.sourceProductNameEn || param.sourceProductNameEs
                  : undefined;
                const currentOptId = selectedMap[param.id];

                return (
                  <div key={param.id} className="space-y-2">
                    <div>
                      {sourceProductLabel && (
                        <span className="text-[10px] font-bold text-[#1E40AF] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded-md inline-block mb-1">
                          {sourceProductLabel}
                        </span>
                      )}
                      <label className="block text-xs font-bold text-[#0F172A] uppercase tracking-wide">
                        {pLabel}
                      </label>
                    </div>

                    {param.type === "text_input" ? (
                      <input
                        type="text"
                        value={textMap[param.id] || ""}
                        onChange={(e) =>
                          setTextMap((prev) => ({
                            ...prev,
                            [param.id]: e.target.value,
                          }))
                        }
                        placeholder={
                          isEs
                            ? param.placeholderEs || "Escribir especificación..."
                            : param.placeholderEn || "Enter specification..."
                        }
                        className="w-full h-10 px-3 rounded-xl bg-white border border-[#CBD5E1] text-xs text-[#0F172A] focus:outline-none focus:border-[#C02030]"
                      />
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {(param.options || []).map((opt) => {
                          const isSelected = currentOptId === opt.id;
                          const oLabel = isEs
                            ? opt.labelEs || opt.labelEn || ""
                            : opt.labelEn || opt.labelEs || "";
                          const swatchHex = resolveOptionColorHex(oLabel, opt.colorHex);

                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setSelectedMap((prev) => ({
                                  ...prev,
                                  [param.id]: opt.id,
                                }))
                              }
                              className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
                                isSelected
                                  ? "bg-[#0F172A] text-white border-[#0F172A] shadow-xs"
                                  : "bg-white text-[#334155] border-[#CBD5E1] hover:border-[#0F172A] hover:bg-[#F8FAFC]"
                              }`}
                            >
                              {swatchHex && (
                                <span
                                  className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                                  style={{ backgroundColor: swatchHex }}
                                />
                              )}
                              <span>{oLabel}</span>
                              {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* STEP 2: QUANTITY SELECTION */}
          {step === "quantity" && (
            <div className="space-y-4">
              {/* Confirmed Parameters Recap */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                  {isEs ? "Variante Seleccionada:" : "Selected Variant:"}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {resolvedSelection.summaryParts.map((sp, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#CBD5E1] text-xs font-semibold text-[#0F172A]"
                    >
                      {sp.colorHex && (
                        <span
                          className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                          style={{ backgroundColor: sp.colorHex }}
                        />
                      )}
                      <span className="text-[#64748B]">{sp.paramLabel}:</span>
                      <span>{sp.optionLabel}</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Quantity Stepper */}
              <div className="p-4 rounded-xl bg-white border border-[#E2E8F0] space-y-3">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#334155] text-center">
                  {isEs
                    ? "Cantidad a Agregar al Carrito de Stock"
                    : "Quantity to Add to Stock Cart"}
                </label>

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-11 h-11 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#0F172A] flex items-center justify-center disabled:opacity-35 transition cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>

                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={quantity}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (Number.isFinite(val) && val >= 1) {
                        setQuantity(Math.min(999, val));
                      }
                    }}
                    className="w-24 h-11 rounded-xl border border-[#CBD5E1] bg-white text-center font-mono text-lg font-bold text-[#0F172A] focus:outline-none focus:border-[#C02030] tabular-nums"
                  />

                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(999, q + 1))}
                    className="w-11 h-11 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#0F172A] flex items-center justify-center transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="flex items-center justify-center gap-1.5 flex-wrap pt-1">
                  {[1, 2, 4, 6, 8, 10].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQuantity(preset)}
                      className={`px-3 py-1 rounded-lg font-mono text-xs font-bold border transition cursor-pointer ${
                        quantity === preset
                          ? "bg-[#0F172A] text-white border-[#0F172A]"
                          : "bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:border-[#0F172A]"
                      }`}
                    >
                      {preset}×
                    </button>
                  ))}
                </div>
              </div>

              {/* Total Cost Line Summary */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[#475569]">
                  {isEs
                    ? `Costo Subtotal (${quantity}× P+S):`
                    : `Subtotal Cost (${quantity}× P+S):`}
                </span>
                <div className="text-right font-mono tabular-nums">
                  <span className="text-base font-bold text-[#0F172A] block">
                    {formatUSD(lineCostUSD)}
                  </span>
                  <span className="text-[11px] text-[#64748B]">
                    {formatCRC(lineCostCRC)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </BackdoorModal>
  );
}
