"use client";

export const dynamic = "force-dynamic";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { COMPANY_CONFIG } from "@/config/company";
import { getLocalizedItemName } from "@/lib/itemLocalization";
import {
  MultiVehicleConfig,
  MultiVehicleEntry,
  checkItemVehicleCompatibility,
  getMultiVehicleTypeLabel,
} from "@/lib/multiVehicle";
import {
  Printer,
  ArrowLeft,
  AlertCircle,
  AlertTriangle,
  Car,
  CheckCircle2,
  Package,
} from "lucide-react";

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

interface MultiVehiclePdfPayload {
  order: {
    id: string;
    orderNumber: string;
    status: string;
    customerName: string | null;
    customerPhone: string | null;
    serviceType: string | null;
    createdAt: string;
  };
  items: any[];
  itemKeys: string[];
  itemCompMap: Record<string, string[]>;
  multiVehicle: MultiVehicleConfig | null;
}

function MultiVehiclePdfInner() {
  const searchParams = useSearchParams();
  const orderId = searchParams?.get("orderId") || "";
  const initialVehicleId = searchParams?.get("vehicleId") || "ALL";
  const initialLang = searchParams?.get("lang") === "en" ? "en" : "es";

  const [lang, setLang] = useState<"es" | "en">(initialLang);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(initialVehicleId);
  const [data, setData] = useState<MultiVehiclePdfPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isEs = lang === "es";

  useEffect(() => {
    if (!orderId) {
      setError(
        isEs
          ? "Falta el identificador de la orden (orderId)."
          : "Missing order identifier (orderId)."
      );
      setLoading(false);
      return;
    }

    let mounted = true;
    fetch(`/api/sys/orders/${encodeURIComponent(orderId)}/multi-vehicle`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const json = await res.json();
        if (!mounted) return;
        if (res.ok && json.success) {
          setData(json);
        } else {
          setError(
            json.error ||
              (isEs
                ? "Acceso autorizado únicamente para personal del Backdoor."
                : "Authorized for Backdoor staff session only.")
          );
        }
      })
      .catch(() => {
        if (mounted) {
          setError(
            isEs
              ? "Error de conexión al cargar la organización Multi-Vehículo."
              : "Network error loading Multi-Vehicle organization."
          );
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [orderId, isEs]);

  if (loading) {
    return (
      <div
        className={`${ibmSans.variable} ${ibmMono.variable} min-h-screen bg-[#F8FAFC] p-6 font-sans`}
      >
        <div className="max-w-4xl mx-auto space-y-5">
          <div className="h-12 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="bg-white border border-slate-200 rounded-2xl p-8 space-y-6 animate-pulse">
            <div className="flex justify-between">
              <div className="space-y-2 w-1/2">
                <div className="h-6 bg-slate-200 rounded w-48" />
                <div className="h-4 bg-slate-100 rounded w-64" />
              </div>
              <div className="h-10 bg-slate-100 rounded w-36" />
            </div>
            <div className="h-40 bg-slate-100 rounded-xl" />
            <div className="h-40 bg-slate-100 rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data || !data.multiVehicle || data.multiVehicle.vehicles.length === 0) {
    return (
      <div
        className={`${ibmSans.variable} ${ibmMono.variable} min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 font-sans`}
      >
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-xs">
          <AlertCircle className="w-10 h-10 text-[#991B1B] mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">
            {isEs ? "Hoja Multi-Vehículo no disponible" : "Multi-Vehicle Sheet Unavailable"}
          </h1>
          <p className="text-sm text-slate-600">
            {error ||
              (isEs
                ? "Esta orden aún no tiene vehículos configurados en Multi-Vehículo."
                : "This order does not have Multi-Vehicle entries configured yet.")}
          </p>
          <Link
            href="/sys-control"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isEs ? "Volver al Backdoor" : "Return to Backdoor"}</span>
          </Link>
        </div>
      </div>
    );
  }

  const { order, items, itemKeys, itemCompMap, multiVehicle } = data;
  const visibleVehicles: MultiVehicleEntry[] =
    selectedVehicleId === "ALL"
      ? multiVehicle.vehicles
      : multiVehicle.vehicles.filter((v) => v.id === selectedVehicleId);

  const vehiclesToRender =
    visibleVehicles.length > 0 ? visibleVehicles : multiVehicle.vehicles;

  const generatedDateStr = new Date().toLocaleString(isEs ? "es-CR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div
      className={`${ibmSans.variable} ${ibmMono.variable} min-h-screen bg-[#F8FAFC] text-[#0F172A] font-sans`}
      style={{ fontFamily: "var(--font-zxz-sans), system-ui, sans-serif" }}
    >
      <style jsx global>{`
        @media print {
          @page {
            size: letter portrait;
            margin: 12mm;
          }
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          .mv-print-sheet {
            box-shadow: none !important;
            border: 1px solid #cbd5e1 !important;
            break-inside: avoid-page;
          }
          .mv-page-break {
            break-before: page;
            page-break-before: always;
          }
        }
      `}</style>

      {/* Executive Action Bar (Hidden in Print) */}
      <div className="no-print sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 py-3">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/sys-control"
              className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 transition shrink-0"
              title={isEs ? "Volver" : "Back"}
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-900 text-white">
                  {isEs ? "USO INTERNO TALLER" : "INTERNAL WORKSHOP"}
                </span>
                <h1 className="text-sm font-bold text-slate-900 truncate">
                  {isEs ? "Hoja Multi-Vehículo" : "Multi-Vehicle Sheet"} — #{order.orderNumber}
                </h1>
              </div>
              <p className="text-xs text-slate-500 truncate">
                {order.customerName || (isEs ? "Cliente ZxZ" : "ZxZ Customer")} ·{" "}
                {multiVehicle.vehicles.length}{" "}
                {isEs ? "vehículo(s)" : "vehicle(s)"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Vehicle Filter Selector */}
            <select
              value={selectedVehicleId}
              onChange={(e) => setSelectedVehicleId(e.target.value)}
              className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#C02030]"
            >
              <option value="ALL">
                {isEs
                  ? `Todos los vehículos (${multiVehicle.vehicles.length})`
                  : `All vehicles (${multiVehicle.vehicles.length})`}
              </option>
              {multiVehicle.vehicles.map((v, idx) => (
                <option key={v.id} value={v.id}>
                  #{idx + 1} — {v.name}
                </option>
              ))}
            </select>

            {/* ES / EN Toggle */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setLang("es")}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  lang === "es"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                ES
              </button>
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  lang === "en"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#C02030] hover:bg-[#991B1B] text-white text-xs font-bold transition shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>{isEs ? "Descargar / Imprimir PDF" : "Download / Print PDF"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable Workshop Sheets (One crisp sheet per vehicle) */}
      <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
        {vehiclesToRender.map((vehicle, vIdx) => {
          const vehicleNumber =
            multiVehicle.vehicles.findIndex((v) => v.id === vehicle.id) + 1;

          // Collect assigned items for this vehicle
          const assignedRows: Array<{
            itemKey: string;
            item: any;
            assignedQty: number;
            compat: ReturnType<typeof checkItemVehicleCompatibility>;
          }> = [];

          items.forEach((item, idx) => {
            const key = itemKeys[idx];
            const list = multiVehicle.assignments[key] || [];
            const match = list.find((a) => a.vehicleId === vehicle.id);
            if (match && match.quantity > 0) {
              const compat = checkItemVehicleCompatibility(
                item,
                vehicle,
                [],
                [],
                itemCompMap[key] || []
              );
              assignedRows.push({
                itemKey: key,
                item,
                assignedQty: match.quantity,
                compat,
              });
            }
          });

          const totalUnitsForVehicle = assignedRows.reduce(
            (sum, r) => sum + r.assignedQty,
            0
          );
          const warningsCount = assignedRows.filter(
            (r) => r.compat.status === "WARNING"
          ).length;

          const compatModelDisplay = vehicle.compatModelName
            ? `${vehicle.compatBrandName || ""} ${vehicle.compatModelName}${
                vehicle.compatYear ? ` (${vehicle.compatYear})` : ""
              }`.trim()
            : null;

          return (
            <section
              key={vehicle.id}
              className={`mv-print-sheet bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden ${
                vIdx > 0 ? "mv-page-break" : ""
              }`}
            >
              {/* Header Strip */}
              <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/70">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {vehicle.compatImageUrl && (
                      <div className="w-24 h-16 rounded-xl bg-white border border-slate-200 p-1.5 flex items-center justify-center shrink-0">
                        <img
                          src={vehicle.compatImageUrl}
                          alt={compatModelDisplay || vehicle.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#C02030] text-white">
                          {COMPANY_CONFIG.name || "ZxZ MODS"} ·{" "}
                          {isEs ? "HOJA DE INSTALACIÓN" : "INSTALLATION SHEET"}
                        </span>
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-900 text-white">
                          {isEs
                            ? `VEHÍCULO ${vehicleNumber} DE ${multiVehicle.vehicles.length}`
                            : `VEHICLE ${vehicleNumber} OF ${multiVehicle.vehicles.length}`}
                        </span>
                      </div>

                      <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2 pt-1">
                        <Car className="w-5 h-5 text-[#C02030] shrink-0" />
                        <span>{vehicle.name}</span>
                      </h2>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 pt-0.5">
                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-semibold text-slate-800">
                          {getMultiVehicleTypeLabel(
                            vehicle.vehicleType,
                            lang,
                            vehicle.vehicleTypeLabel
                          )}
                        </span>
                        {compatModelDisplay && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 font-semibold text-blue-900">
                            {isEs ? "Modelo Compatibilidad:" : "Fitment Model:"}{" "}
                            {compatModelDisplay}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-left sm:text-right space-y-1 text-xs shrink-0">
                    <div className="font-mono font-bold text-sm text-slate-900">
                      #{order.orderNumber}
                    </div>
                    <div className="text-slate-700 font-semibold">
                      {order.customerName || (isEs ? "Cliente ZxZ" : "ZxZ Customer")}
                    </div>
                    {order.customerPhone && (
                      <div className="font-mono text-[11px] text-slate-500">
                        Tel: {order.customerPhone}
                      </div>
                    )}
                    <div className="font-mono text-[10px] text-slate-400">
                      {generatedDateStr}
                    </div>
                  </div>
                </div>

                {vehicle.notes && (
                  <div className="mt-3 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-700">
                    <strong className="text-slate-900">
                      {isEs ? "Notas del vehículo:" : "Vehicle notes:"}
                    </strong>{" "}
                    {vehicle.notes}
                  </div>
                )}
              </div>

              {/* Summary Strip (Workshop Metrics Only — Zero Prices) */}
              <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-white">
                <div className="px-4 py-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    {isEs ? "Líneas Asignadas" : "Assigned Lines"}
                  </span>
                  <span className="text-lg font-mono font-bold text-slate-900 tabular-nums">
                    {assignedRows.length}
                  </span>
                </div>
                <div className="px-4 py-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    {isEs ? "Total Piezas / Uds" : "Total Units"}
                  </span>
                  <span className="text-lg font-mono font-bold text-slate-900 tabular-nums">
                    {totalUnitsForVehicle}
                  </span>
                </div>
                <div className="px-4 py-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    {isEs ? "Alertas Compat." : "Fitment Alerts"}
                  </span>
                  <span
                    className={`text-lg font-mono font-bold tabular-nums ${
                      warningsCount > 0 ? "text-amber-700" : "text-emerald-700"
                    }`}
                  >
                    {warningsCount}
                  </span>
                </div>
              </div>

              {/* Checklist Table */}
              <div className="p-6">
                {assignedRows.length === 0 ? (
                  <div className="py-10 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50">
                    <Package className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                    <p className="text-xs font-semibold text-slate-600">
                      {isEs
                        ? "No hay productos asignados a este vehículo."
                        : "No products assigned to this vehicle."}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b-2 border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          <th className="py-2.5 pr-2 w-10 text-center">
                            {isEs ? "Inst." : "Done"}
                          </th>
                          <th className="py-2.5 px-2 w-16 text-center">
                            {isEs ? "Cant." : "Qty"}
                          </th>
                          <th className="py-2.5 px-2 w-32">SKU</th>
                          <th className="py-2.5 px-2">
                            {isEs ? "Producto / Opciones" : "Product / Options"}
                          </th>
                          <th className="py-2.5 pl-2 w-36 text-right">
                            {isEs ? "Compatibilidad" : "Fitment"}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {assignedRows.map((row) => (
                          <tr key={row.itemKey} className="align-top">
                            <td className="py-3 pr-2 text-center">
                              <span className="inline-block w-4 h-4 rounded border-2 border-slate-400 bg-white mt-0.5" />
                            </td>
                            <td className="py-3 px-2 text-center">
                              <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-bold tabular-nums">
                                {row.assignedQty}×
                              </span>
                            </td>
                            <td className="py-3 px-2 font-mono text-[11px] font-semibold text-slate-700 break-all">
                              {row.item.sku || "—"}
                            </td>
                            <td className="py-3 px-2">
                              <div className="font-bold text-slate-900 leading-snug">
                                {getLocalizedItemName(row.item, lang)}
                              </div>
                              {row.item.parametersSummary && (
                                <div className="mt-1 inline-block text-[10px] font-semibold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                                  {row.item.parametersSummary}
                                </div>
                              )}
                              {row.compat.status === "WARNING" && (
                                <div className="mt-1.5 flex items-start gap-1.5 text-[10px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                                  <span>
                                    {isEs
                                      ? row.compat.warningEs
                                      : row.compat.warningEn}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-3 pl-2 text-right">
                              {row.compat.status === "WARNING" ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-900 font-bold text-[10px]">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>{isEs ? "Verificar" : "Verify"}</span>
                                </span>
                              ) : row.compat.status === "COMPATIBLE" ||
                                row.compat.status === "UNIVERSAL" ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[10px]">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>
                                    {row.compat.status === "UNIVERSAL"
                                      ? "Universal"
                                      : "OK"}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono text-slate-400">
                                  —
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Workshop Sign-Off Footer */}
                <div className="mt-8 pt-4 border-t border-slate-200 grid grid-cols-2 gap-6 text-[11px] text-slate-500">
                  <div>
                    <div className="h-8 border-b border-slate-300 mb-1" />
                    <span className="font-semibold text-slate-700">
                      {isEs ? "Técnico Responsable / Firma" : "Lead Technician / Signature"}
                    </span>
                  </div>
                  <div>
                    <div className="h-8 border-b border-slate-300 mb-1" />
                    <span className="font-semibold text-slate-700">
                      {isEs ? "Control de Calidad / Fecha" : "Quality Check / Date"}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export default function MultiVehiclePdfPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8FAFC] p-6">
          <div className="max-w-4xl mx-auto h-96 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        </div>
      }
    >
      <MultiVehiclePdfInner />
    </Suspense>
  );
}
