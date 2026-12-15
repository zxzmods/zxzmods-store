"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { formatCRC } from "@/lib/i18n";
import {
  ConfigurableParameter,
  ParameterOption,
  resolveOptionColorHex,
  resolveDualParameterConnection,
  hydrateComboChoiceParameters,
  extractInheritedComboProductParameters,
} from "@/lib/products";
import { X, Check, Plus, Minus, Sliders, Package } from "lucide-react";

export interface QuotationCatalogCandidate {
  id: string;
  slug?: string;
  title?: string;
  name: string;
  nameEs?: string;
  nameEn?: string;
  brand?: string;
  sku?: string;
  imageUrl?: string;
  priceCRC: number;
  installationPriceCRC?: number;
  freeInstallation?: boolean;
  installationAvailable?: boolean;
  homeInstallation?: boolean;
  type: "PRODUCT" | "COMBO";
  parameters?: ConfigurableParameter[];
  parametersJson?: string | null;
  itemsJson?: string | null;
}

export interface SelectedQuotationParamEntry {
  parameterId: string;
  parameterName: string;
  name: string;
  optionId: string;
  optionLabel: string;
  value: string;
  priceDeltaCRC: number;
  colorHex?: string;
  imageUrl?: string;
  supplierUrl?: string;
  linkedProductId?: string;
}

export interface ConfiguredQuotationItemResult extends QuotationCatalogCandidate {
  quantity: number;
  effectivePriceCRC: number;
  selectedParameters: SelectedQuotationParamEntry[];
  parametersSummary: string;
  chosenImageUrl?: string;
  chosenSupplierUrl?: string;
}

function safeParseParameters(raw: any): ConfigurableParameter[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return [];
}

function isSelectableQuotationParam(p: any): boolean {
  if (!p || typeof p !== "object") return false;
  const pType = p.type;
  if (
    pType === "cart_addon" ||
    pType === "product_linking" ||
    pType === "product_link"
  ) {
    return false;
  }
  if (pType === "text_input") return true;
  if (!Array.isArray(p.options) || p.options.length === 0) return false;
  // Skip navigation-only product link parameters that jump to other products (except combo_product_choice)
  if (pType !== "combo_product_choice" && p.options.some((o: any) => Boolean(o?.linkedProductId))) {
    return false;
  }
  return true;
}

/**
 * Extracts all selectable parameters for a Product or Combo (including hydrated
 * `combo_product_choice` options and parameters inherited from fixed constituent
 * products inside a Combo).
 * Returns [] if the product/combo has no configurable parameters.
 */
export function extractSelectableParametersForQuotation(
  item: QuotationCatalogCandidate,
  catalogProducts: any[] = [],
  catalogCombos: any[] = []
): ConfigurableParameter[] {
  const result: ConfigurableParameter[] = [];
  const seenIds = new Set<string>();

  const pushUnique = (params: ConfigurableParameter[]) => {
    for (const p of params) {
      if (!isSelectableQuotationParam(p)) continue;
      const key = String(p.id || p.nameEs || p.nameEn || "");
      if (!key || seenIds.has(key)) continue;
      seenIds.add(key);
      result.push(p);
    }
  };

  if (item.type === "PRODUCT") {
    const prod = catalogProducts.find(
      (p) => p.id === item.id || (item.sku && p.sku === item.sku)
    );
    const directParams = safeParseParameters(
      item.parameters?.length ? item.parameters : prod?.parameters || prod?.parametersJson
    );
    pushUnique(directParams);
    return result;
  }

  // COMBO: own parameters (with hydrated combo_product_choice) + constituent products' parameters
  const combo = catalogCombos.find(
    (c) => c.id === item.id || (item.slug && c.slug === item.slug)
  );
  const rawComboParams = safeParseParameters(
    item.parameters?.length ? item.parameters : combo?.parameters || combo?.parametersJson
  );

  if (rawComboParams.length > 0) {
    const { parameters: hydratedComboParams } = hydrateComboChoiceParameters(
      rawComboParams,
      catalogProducts
    );
    pushUnique(hydratedComboParams);
  }

  const rawItemsJson = item.itemsJson || combo?.itemsJson;
  if (rawItemsJson) {
    const { inheritedParameters } = extractInheritedComboProductParameters(
      { itemsJson: rawItemsJson },
      catalogProducts
    );
    pushUnique(inheritedParameters);
  }

  return result;
}

interface QuotationParameterSelectorModalProps {
  item: QuotationCatalogCandidate | null;
  parameters: ConfigurableParameter[];
  onClose: () => void;
  onConfirm: (configured: ConfiguredQuotationItemResult) => void;
}

export function QuotationParameterSelectorModal({
  item,
  parameters,
  onClose,
  onConfirm,
}: QuotationParameterSelectorModalProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [selectedMap, setSelectedMap] = useState<Record<string, string>>({});
  const [textMap, setTextMap] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState<number>(1);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Initialize default selections when modal opens for a new item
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
      if (defOpt) {
        defaults[param.id] = defOpt.id;
      }
    }
    setSelectedMap(defaults);
    setTextMap(textDefaults);
    setQuantity(1);
    setValidationError(null);
  }, [item, parameters]);

  // Also expand any nested parameters from a selected combo_product_choice option
  const expandedParameters = useMemo(() => {
    const full: ConfigurableParameter[] = [];
    for (const p of parameters) {
      full.push(p);
      if (p.type === "text_input") continue;
      const chosenId = selectedMap[p.id];
      const chosenOpt = p.options?.find((o) => o.id === chosenId);
      if (chosenOpt?.choiceProductParameters && Array.isArray(chosenOpt.choiceProductParameters)) {
        for (const sub of chosenOpt.choiceProductParameters) {
          if (!isSelectableQuotationParam(sub)) continue;
          full.push({
            ...sub,
            sourceProductNameEs: sub.sourceProductNameEs || chosenOpt.labelEs,
            sourceProductNameEn: sub.sourceProductNameEn || chosenOpt.labelEn || chosenOpt.labelEs,
          });
        }
      }
    }
    return full;
  }, [parameters, selectedMap]);

  // Ensure nested sub-parameters get a default option selected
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

  const { entries, totalDeltaCRC, previewImageUrl, chosenSupplierUrl } = useMemo(() => {
    const list: SelectedQuotationParamEntry[] = [];
    let deltaSum = 0;
    let img: string | undefined = dualResolution.effectiveImages?.[0] || item?.imageUrl;
    let supUrl: string | undefined = dualResolution.effectiveSupplierUrl;

    for (const p of expandedParameters) {
      const baseParamName = isEs ? p.nameEs || p.nameEn || "Opción" : p.nameEn || p.nameEs || "Option";
      const sourcePrefix = p.inheritedFromProduct
        ? isEs
          ? p.sourceProductNameEs || p.sourceProductNameEn
          : p.sourceProductNameEn || p.sourceProductNameEs
        : undefined;
      const pName = sourcePrefix ? `${sourcePrefix} — ${baseParamName}` : baseParamName;

      if (p.type === "text_input") {
        const val = (textMap[p.id] || "").trim();
        if (val) {
          list.push({
            parameterId: p.id,
            parameterName: pName,
            name: pName,
            optionId: "text_input",
            optionLabel: val,
            value: val,
            priceDeltaCRC: 0,
          });
        }
        continue;
      }

      const optId = selectedMap[p.id];
      const opt: ParameterOption | undefined = p.options?.find((o) => o.id === optId);
      if (!opt) continue;
      const oLabel = isEs ? opt.labelEs || opt.labelEn || "" : opt.labelEn || opt.labelEs || "";
      const oDelta = Number(opt.priceDeltaCRC) || 0;
      deltaSum += oDelta;
      if (!dualResolution.effectiveImages?.length && (opt.imageUrl || opt.images?.[0])) {
        img = opt.imageUrl || opt.images?.[0];
      }
      if (!supUrl && opt.supplierUrl) {
        supUrl = opt.supplierUrl;
      }
      const hex = resolveOptionColorHex(oLabel, opt.colorHex) || undefined;
      list.push({
        parameterId: p.id,
        parameterName: pName,
        name: pName,
        optionId: opt.id,
        optionLabel: oLabel,
        value: oLabel,
        priceDeltaCRC: oDelta,
        colorHex: hex,
        imageUrl: opt.imageUrl || opt.images?.[0],
        supplierUrl: opt.supplierUrl,
        linkedProductId: opt.linkedProductId || opt.choiceProductId,
      });
    }

    const effectiveDelta =
      dualResolution.connection && typeof dualResolution.effectivePriceDeltaCRC === "number"
        ? dualResolution.effectivePriceDeltaCRC
        : deltaSum;

    return {
      entries: list,
      totalDeltaCRC: effectiveDelta,
      previewImageUrl: img || "/images/logo.png",
      chosenSupplierUrl: supUrl,
    };
  }, [expandedParameters, selectedMap, textMap, dualResolution, item?.imageUrl, isEs]);

  if (!item) return null;

  const effectiveUnitPriceCRC = Math.max(0, (Number(item.priceCRC) || 0) + totalDeltaCRC);
  const totalLinePriceCRC = effectiveUnitPriceCRC * quantity;

  const handleConfirmAdd = () => {
    // Validate required text_input fields
    for (const p of expandedParameters) {
      if (p.type === "text_input" && p.required !== false) {
        const val = (textMap[p.id] || "").trim();
        if (!val) {
          const pName = isEs ? p.nameEs || p.nameEn : p.nameEn || p.nameEs;
          setValidationError(
            isEs
              ? `Por favor completa el campo requerido: ${pName}`
              : `Please complete the required field: ${pName}`
          );
          return;
        }
      }
    }

    setValidationError(null);
    const summary = entries.map((e) => `${e.parameterName}: ${e.optionLabel}`).join(" | ");
    onConfirm({
      ...item,
      quantity,
      effectivePriceCRC: effectiveUnitPriceCRC,
      priceCRC: effectiveUnitPriceCRC,
      selectedParameters: entries,
      parametersSummary: summary,
      chosenImageUrl: previewImageUrl,
      chosenSupplierUrl,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="relative z-10 bg-white border border-slate-200 rounded-3xl w-full max-w-lg max-h-[88vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
              {previewImageUrl ? (
                <img
                  src={previewImageUrl}
                  alt={item.name}
                  className="w-full h-full object-contain p-1"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = "/images/logo.png";
                  }}
                />
              ) : (
                <Package className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 mb-0.5">
                <Sliders className="w-3.5 h-3.5 text-[#1E3A8A]" />
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#1E3A8A]">
                  {isEs ? "Seleccionar Parámetros" : "Select Parameters"}
                </span>
              </div>
              <h3 className="text-sm font-black text-slate-900 leading-snug line-clamp-2">
                {item.name}
              </h3>
              {item.sku && (
                <span className="text-[10px] font-mono text-slate-400 block truncate">
                  SKU: {item.sku}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 transition shrink-0 cursor-pointer"
            aria-label={isEs ? "Cerrar" : "Close"}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Parameters Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {validationError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {validationError}
            </div>
          )}

          {expandedParameters.map((param) => {
            const pLabel = isEs ? param.nameEs || param.nameEn : param.nameEn || param.nameEs;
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
                    <span className="text-[10px] font-bold text-[#1E3A8A] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md inline-block mb-1">
                      {sourceProductLabel}
                    </span>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                      {pLabel}
                    </label>
                    {param.required !== false && (
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                        {isEs ? "Requerido" : "Required"}
                      </span>
                    )}
                  </div>
                </div>

                {param.type === "text_input" ? (
                  <input
                    type="text"
                    value={textMap[param.id] || ""}
                    onChange={(e) => {
                      setTextMap((prev) => ({ ...prev, [param.id]: e.target.value }));
                      if (validationError) setValidationError(null);
                    }}
                    placeholder={
                      isEs
                        ? param.placeholderEs || param.placeholderEn || "Escribe la especificación..."
                        : param.placeholderEn || param.placeholderEs || "Enter specification..."
                    }
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1E3A8A] focus:bg-white transition"
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {param.options.map((opt) => {
                      const isSelected = currentOptId === opt.id;
                      const optLabel = isEs
                        ? opt.labelEs || opt.labelEn
                        : opt.labelEn || opt.labelEs;
                      const swatchHex = resolveOptionColorHex(optLabel || "", opt.colorHex);
                      const delta = Number(opt.priceDeltaCRC) || 0;
                      const outOfStock =
                        opt.isOutOfStock || opt.supplierStockStatus === "OUT_OF_STOCK";

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setSelectedMap((prev) => ({ ...prev, [param.id]: opt.id }))
                          }
                          className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? "border-[#1E3A8A] bg-blue-50/70 ring-2 ring-[#1E3A8A]/15 text-slate-900"
                              : "border-slate-200 bg-white hover:border-slate-400 text-slate-700"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {swatchHex && (
                              <span
                                className="w-4 h-4 rounded-full border border-slate-300 shrink-0 shadow-2xs"
                                style={{ backgroundColor: swatchHex }}
                              />
                            )}
                            <div className="min-w-0">
                              <span className="text-xs font-bold block truncate">
                                {optLabel}
                              </span>
                              {delta !== 0 && (
                                <span
                                  className={`text-[10px] font-mono font-bold block ${
                                    delta > 0 ? "text-[#1E3A8A]" : "text-emerald-700"
                                  }`}
                                >
                                  {delta > 0 ? `+${formatCRC(delta)}` : formatCRC(delta)}
                                </span>
                              )}
                              {outOfStock && (
                                <span className="text-[9px] font-bold text-rose-600 block">
                                  {isEs ? "Sin stock proveedor" : "Out of stock"}
                                </span>
                              )}
                            </div>
                          </div>

                          {isSelected && (
                            <span className="w-5 h-5 rounded-full bg-[#1E3A8A] text-white flex items-center justify-center shrink-0">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer with Quantity, Live Price & Confirm CTA */}
        <div className="p-4 sm:p-5 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between sm:justify-start gap-3">
            <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden bg-slate-50">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="p-2 text-slate-700 hover:bg-slate-200 transition cursor-pointer"
                aria-label={isEs ? "Menos" : "Less"}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-3 text-xs font-mono font-black text-slate-900">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                className="p-2 text-slate-700 hover:bg-slate-200 transition cursor-pointer"
                aria-label={isEs ? "Más" : "More"}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                {isEs ? "Subtotal ítem" : "Item Subtotal"}
              </span>
              <span className="text-sm font-mono font-black text-slate-900">
                {formatCRC(totalLinePriceCRC)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold transition cursor-pointer"
            >
              {isEs ? "Cancelar" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={handleConfirmAdd}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isEs ? "Agregar a Cotización" : "Add to Quotation"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
