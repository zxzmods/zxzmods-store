"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { getLocalizedItemName } from "@/lib/itemLocalization";
import {
  BackdoorSelect,
  BackdoorModal,
  BackdoorConfirmDialog,
  BackdoorSelectOption,
} from "./BackdoorDesignPrimitives";
import {
  MultiVehicleConfig,
  MultiVehicleEntry,
  MultiVehicleAssignment,
  MultiVehicleType,
  MULTI_VEHICLE_TYPE_OPTIONS,
  getMultiVehicleTypeLabel,
  buildOrderItemKeys,
  checkItemVehicleCompatibility,
  computeMultiVehicleStats,
  extractMultiVehicleConfig,
  getItemAssignedTotal,
} from "@/lib/multiVehicle";
import {
  ArrowLeft,
  ArrowRight,
  Car,
  Plus,
  Minus,
  Trash2,
  Check,
  CheckCircle2,
  AlertTriangle,
  Copy,
  FileText,
  Sliders,
  Package,
  RefreshCw,
  Loader2,
  Sparkles,
  ShieldAlert,
  ChevronLeft,
  Layers,
  Edit3,
  Info,
} from "lucide-react";

interface RegisteredVehicleModel {
  id: string;
  brandId: string;
  brandName: string;
  brandSlug: string;
  slug: string;
  name: string;
  category?: string;
  years?: number[];
  imageUrl?: string | null;
}

export interface OrderMultiVehicleScreenProps {
  order: any;
  catalogProducts?: any[];
  catalogCombos?: any[];
  onClose: () => void;
  onOrderUpdated?: (updatedOrder: any) => void;
}

type MultiVehicleViewTab = "overview" | "assign" | "reassign" | "setup";

export function OrderMultiVehicleScreen({
  order,
  catalogProducts = [],
  catalogCombos = [],
  onClose,
  onOrderUpdated,
}: OrderMultiVehicleScreenProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    msg: string;
  } | null>(null);

  const [orderSnapshot, setOrderSnapshot] = useState<any>(order);
  const [items, setItems] = useState<any[]>([]);
  const [itemKeys, setItemKeys] = useState<string[]>([]);
  const [itemCompMap, setItemCompMap] = useState<Record<string, string[]>>({});
  const [registeredModels, setRegisteredModels] = useState<RegisteredVehicleModel[]>([]);

  const [config, setConfig] = useState<MultiVehicleConfig>(() => {
    const existing = extractMultiVehicleConfig(order);
    return (
      existing || {
        enabled: true,
        vehicles: [],
        assignments: {},
      }
    );
  });

  const [activeTab, setActiveTab] = useState<MultiVehicleViewTab>("setup");

  // Setup draft state
  const [draftVehicles, setDraftVehicles] = useState<MultiVehicleEntry[]>([]);

  // Step-by-step assignment state
  const [assignQueueMode, setAssignQueueMode] = useState<"unassigned" | "all" | "single">("unassigned");
  const [singleFocusedKey, setSingleFocusedKey] = useState<string | null>(null);
  const [assignStepIdx, setAssignStepIdx] = useState<number>(0);
  const [stepDraftMap, setStepDraftMap] = useState<Record<string, number>>({});

  // Duplicate vehicle modal state
  const [duplicateModalVehicle, setDuplicateModalVehicle] = useState<MultiVehicleEntry | null>(null);
  const [duplicateVehicleName, setDuplicateVehicleName] = useState<string>("");
  const [paidOrderDupConfirmOpen, setPaidOrderDupConfirmOpen] = useState(false);

  // Delete vehicle confirmation dialog
  const [vehicleToDelete, setVehicleToDelete] = useState<MultiVehicleEntry | null>(null);

  const isQuotationOrder =
    String(orderSnapshot?.status || order?.status || "")
      .trim()
      .toUpperCase() === "COTIZACION";

  const makeBlankVehicle = useCallback(
    (indexNumber: number): MultiVehicleEntry => ({
      id: `mv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${indexNumber}`,
      name: isEs ? `Vehículo #${indexNumber}` : `Vehicle #${indexNumber}`,
      vehicleType: "SXS_UTV",
      compatBrandId: null,
      compatBrandName: null,
      compatBrandSlug: null,
      compatModelId: null,
      compatModelName: null,
      compatModelSlug: null,
      compatYear: null,
      notes: "",
      createdAt: new Date().toISOString(),
    }),
    [isEs]
  );

  // Fetch authoritative order multi-vehicle state + registered vehicle models from DB
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mvRes, vehRes] = await Promise.all([
        fetch(`/api/sys/orders/${encodeURIComponent(order.id)}/multi-vehicle`, {
          cache: "no-store",
        }),
        fetch("/api/sys/vehicles", { cache: "no-store" }),
      ]);

      const [mvData, vehData] = await Promise.all([
        mvRes.json().catch(() => ({})),
        vehRes.json().catch(() => ({})),
      ]);

      if (vehRes.ok && vehData.success && Array.isArray(vehData.models)) {
        const brandDefaultImgMap = new Map<string, string | null>();
        if (Array.isArray(vehData.brands)) {
          vehData.brands.forEach((b: any) => {
            if (b?.id) brandDefaultImgMap.set(b.id, b.defaultVehicleImageUrl || null);
          });
        }
        setRegisteredModels(
          vehData.models.map((m: any) => ({
            ...m,
            imageUrl: m.imageUrl || brandDefaultImgMap.get(m.brandId) || null,
          }))
        );
      }

      if (mvRes.ok && mvData.success) {
        const fetchedItems = Array.isArray(mvData.items) ? mvData.items : [];
        const fetchedKeys = Array.isArray(mvData.itemKeys)
          ? mvData.itemKeys
          : buildOrderItemKeys(fetchedItems);

        setItems(fetchedItems);
        setItemKeys(fetchedKeys);
        setItemCompMap(mvData.itemCompMap || {});
        if (mvData.order) {
          setOrderSnapshot((prev: any) => ({ ...prev, ...mvData.order }));
        }

        const loadedCfg: MultiVehicleConfig | null = mvData.multiVehicle || null;
        if (loadedCfg && loadedCfg.vehicles.length > 0) {
          setConfig(loadedCfg);
          setDraftVehicles(loadedCfg.vehicles);
          setActiveTab("overview");
        } else {
          // Initialize with 2 starter vehicles for quick Multi-Vehicle setup
          const starters = [makeBlankVehicle(1), makeBlankVehicle(2)];
          setConfig({ enabled: true, vehicles: [], assignments: {} });
          setDraftVehicles(starters);
          setActiveTab("setup");
        }
      } else {
        setFeedback({
          type: "error",
          msg:
            mvData.error ||
            (isEs
              ? "No se pudo cargar la configuración Multi-Vehículo."
              : "Could not load Multi-Vehicle configuration."),
        });
      }
    } catch {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Error de conexión al cargar Multi-Vehículo."
          : "Network error loading Multi-Vehicle.",
      });
    } finally {
      setLoading(false);
    }
  }, [order.id, isEs, makeBlankVehicle]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Derived stats
  const stats = useMemo(
    () => computeMultiVehicleStats(items, config),
    [items, config]
  );

  // Build compatibility selector options from real DB models
  const vehicleModelOptions: BackdoorSelectOption[] = useMemo(() => {
    const opts: BackdoorSelectOption[] = [
      {
        value: "",
        label: isEs
          ? "Sin modelo de compatibilidad (sin advertencias)"
          : "No fitment model (no warnings)",
      },
    ];
    registeredModels.forEach((m) => {
      opts.push({
        value: m.id,
        label: `${m.brandName} — ${m.name}`,
        sublabel:
          m.years && m.years.length > 0
            ? `${m.years[0]}–${m.years[m.years.length - 1]}`
            : m.category || undefined,
      });
    });
    return opts;
  }, [registeredModels, isEs]);

  const vehicleTypeSelectOptions: BackdoorSelectOption[] = useMemo(
    () =>
      MULTI_VEHICLE_TYPE_OPTIONS.map((opt) => ({
        value: opt.value,
        label: isEs ? opt.labelEs : opt.labelEn,
      })),
    [isEs]
  );

  // Count compatibility warnings across all current assignments
  const totalCompatWarnings = useMemo(() => {
    let count = 0;
    items.forEach((it, idx) => {
      const key = itemKeys[idx];
      const assignedList = config.assignments[key] || [];
      for (const a of assignedList) {
        const veh = config.vehicles.find((v) => v.id === a.vehicleId);
        if (!veh) continue;
        const res = checkItemVehicleCompatibility(
          it,
          veh,
          catalogProducts,
          catalogCombos,
          itemCompMap[key]
        );
        if (res.status === "WARNING") count += 1;
      }
    });
    return count;
  }, [items, itemKeys, config, catalogProducts, catalogCombos, itemCompMap]);

  // Queue of items for the step-by-step assignment view
  const assignQueueEntries = useMemo(() => {
    const allEntries = items.map((item, idx) => ({
      item,
      index: idx,
      key: itemKeys[idx],
      orderQty: Math.max(1, Math.floor(Number(item?.quantity) || 1)),
    }));

    if (assignQueueMode === "single" && singleFocusedKey) {
      return allEntries.filter((e) => e.key === singleFocusedKey);
    }
    if (assignQueueMode === "unassigned") {
      const unassigned = allEntries.filter(
        (e) => getItemAssignedTotal(config, e.key) < e.orderQty
      );
      return unassigned.length > 0 ? unassigned : allEntries;
    }
    return allEntries;
  }, [items, itemKeys, assignQueueMode, singleFocusedKey, config]);

  const currentAssignEntry =
    assignQueueEntries[Math.min(assignStepIdx, Math.max(0, assignQueueEntries.length - 1))] ||
    null;

  // Hydrate stepDraftMap whenever the active step item changes
  useEffect(() => {
    if (activeTab !== "assign" || !currentAssignEntry) return;
    const existingList = config.assignments[currentAssignEntry.key] || [];
    const nextMap: Record<string, number> = {};
    existingList.forEach((a) => {
      nextMap[a.vehicleId] = a.quantity;
    });
    setStepDraftMap(nextMap);
  }, [activeTab, currentAssignEntry?.key, config.assignments]);

  // Persist Multi-Vehicle configuration to backend
  const persistConfig = async (
    nextConfig: MultiVehicleConfig,
    opts?: { autoIncreaseQuantities?: boolean; successMsg?: string }
  ): Promise<boolean> => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/sys/orders/${encodeURIComponent(order.id)}/multi-vehicle`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            multiVehicle: nextConfig,
            autoIncreaseQuantities: opts?.autoIncreaseQuantities !== false,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setFeedback({
          type: "error",
          msg:
            data.error ||
            (isEs
              ? "Error al guardar la organización Multi-Vehículo."
              : "Failed to save Multi-Vehicle organization."),
        });
        return false;
      }

      const savedCfg: MultiVehicleConfig = data.multiVehicle || nextConfig;
      setConfig(savedCfg);
      setDraftVehicles(savedCfg.vehicles);

      if (data.order) {
        setOrderSnapshot((prev: any) => ({ ...prev, ...data.order }));
        try {
          const parsedUpdatedItems = JSON.parse(data.order.itemsJson || "[]");
          if (Array.isArray(parsedUpdatedItems)) {
            setItems(parsedUpdatedItems);
            setItemKeys(buildOrderItemKeys(parsedUpdatedItems));
          }
        } catch {}
        onOrderUpdated?.(data.order);
      }

      if (opts?.successMsg || data.quantitiesIncreased > 0) {
        const incMsg =
          data.quantitiesIncreased > 0
            ? isEs
              ? ` (+${data.quantitiesIncreased} uds agregadas automáticamente al pedido)`
              : ` (+${data.quantitiesIncreased} unit(s) automatically added to order)`
            : "";
        setFeedback({
          type: "success",
          msg: `${opts?.successMsg || (isEs ? "Cambios guardados." : "Saved.")}${incMsg}`,
        });
      }
      return true;
    } catch {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Error de conexión al guardar cambios."
          : "Network error saving changes.",
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Setup: adjust count of vehicles
  const handleSetVehicleCount = (targetCount: number) => {
    const safeCount = Math.max(1, Math.min(25, targetCount));
    setDraftVehicles((prev) => {
      if (safeCount === prev.length) return prev;
      if (safeCount > prev.length) {
        const added: MultiVehicleEntry[] = [];
        for (let i = prev.length + 1; i <= safeCount; i++) {
          added.push(makeBlankVehicle(i));
        }
        return [...prev, ...added];
      }
      return prev.slice(0, safeCount);
    });
  };

  const handleUpdateDraftVehicle = (
    vehicleId: string,
    patch: Partial<MultiVehicleEntry>
  ) => {
    setDraftVehicles((prev) =>
      prev.map((v) => (v.id === vehicleId ? { ...v, ...patch } : v))
    );
  };

  const resolveVehicleImageUrl = useCallback(
    (veh: MultiVehicleEntry): string | null => {
      if (veh.compatImageUrl) return veh.compatImageUrl;
      if (veh.compatModelId) {
        const byId = registeredModels.find((m) => m.id === veh.compatModelId);
        if (byId?.imageUrl) return byId.imageUrl;
      }
      if (veh.compatModelSlug) {
        const bySlug = registeredModels.find(
          (m) => m.slug.toLowerCase() === veh.compatModelSlug!.toLowerCase()
        );
        if (bySlug?.imageUrl) return bySlug.imageUrl;
      }
      return null;
    },
    [registeredModels]
  );

  const handleSelectCompatModel = (vehicleId: string, modelId: string) => {
    if (!modelId) {
      handleUpdateDraftVehicle(vehicleId, {
        compatBrandId: null,
        compatBrandName: null,
        compatBrandSlug: null,
        compatModelId: null,
        compatModelName: null,
        compatModelSlug: null,
        compatImageUrl: null,
        compatYear: null,
      });
      return;
    }
    const found = registeredModels.find((m) => m.id === modelId);
    if (!found) return;
    handleUpdateDraftVehicle(vehicleId, {
      compatBrandId: found.brandId,
      compatBrandName: found.brandName,
      compatBrandSlug: found.brandSlug,
      compatModelId: found.id,
      compatModelName: found.name,
      compatModelSlug: found.slug,
      compatImageUrl: found.imageUrl || null,
      compatYear: found.years?.[found.years.length - 1] || null,
    });
  };

  const handleSaveSetup = async (launchWizardAfter: boolean) => {
    if (draftVehicles.length === 0) {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Debes registrar al menos 1 vehículo."
          : "You must configure at least 1 vehicle.",
      });
      return;
    }

    const cleanedVehicles = draftVehicles.map((v, idx) => ({
      ...v,
      name: v.name.trim() || (isEs ? `Vehículo #${idx + 1}` : `Vehicle #${idx + 1}`),
    }));
    const validIds = new Set(cleanedVehicles.map((v) => v.id));

    // Prune assignments belonging to removed vehicles
    const cleanedAssignments: Record<string, MultiVehicleAssignment[]> = {};
    for (const [key, list] of Object.entries(config.assignments)) {
      const kept = list.filter((a) => validIds.has(a.vehicleId) && a.quantity > 0);
      if (kept.length > 0) cleanedAssignments[key] = kept;
    }

    const nextCfg: MultiVehicleConfig = {
      enabled: true,
      vehicles: cleanedVehicles,
      assignments: cleanedAssignments,
    };

    const ok = await persistConfig(nextCfg, {
      autoIncreaseQuantities: false,
      successMsg: isEs
        ? `${cleanedVehicles.length} vehículo(s) guardados correctamente.`
        : `${cleanedVehicles.length} vehicle(s) saved successfully.`,
    });

    if (ok) {
      if (launchWizardAfter && items.length > 0) {
        setAssignQueueMode("unassigned");
        setSingleFocusedKey(null);
        setAssignStepIdx(0);
        setActiveTab("assign");
      } else {
        setActiveTab("overview");
      }
    }
  };

  // Start assigning new/unassigned items only, all items, or a single focused item
  const startAssignFlow = (
    mode: "unassigned" | "all" | "single",
    focusedKey?: string
  ) => {
    if (config.vehicles.length === 0) {
      setActiveTab("setup");
      return;
    }
    setAssignQueueMode(mode);
    setSingleFocusedKey(focusedKey || null);
    setAssignStepIdx(0);
    setFeedback(null);
    setActiveTab("assign");
  };

  // Confirm current product assignment & move to next product
  const handleConfirmCurrentStep = async () => {
    if (!currentAssignEntry) return;
    const newList: MultiVehicleAssignment[] = Object.entries(stepDraftMap)
      .filter(([_, qty]) => Math.floor(Number(qty) || 0) > 0)
      .map(([vehicleId, qty]) => ({
        vehicleId,
        quantity: Math.max(1, Math.floor(Number(qty) || 1)),
      }));

    const nextAssignments: Record<string, MultiVehicleAssignment[]> = {
      ...config.assignments,
    };
    if (newList.length > 0) {
      nextAssignments[currentAssignEntry.key] = newList;
    } else {
      delete nextAssignments[currentAssignEntry.key];
    }

    const nextCfg: MultiVehicleConfig = {
      ...config,
      enabled: true,
      assignments: nextAssignments,
    };

    const isLastInQueue = assignStepIdx >= assignQueueEntries.length - 1;
    const isSingleMode = assignQueueMode === "single";

    const ok = await persistConfig(nextCfg, {
      autoIncreaseQuantities: true,
      successMsg:
        isSingleMode || isLastInQueue
          ? isEs
            ? "Asignación guardada correctamente."
            : "Assignment saved successfully."
          : undefined,
    });

    if (!ok) return;

    if (isSingleMode) {
      setSingleFocusedKey(null);
      setActiveTab("overview");
      return;
    }

    if (assignQueueMode === "unassigned") {
      // Check remaining unassigned items after this save
      const remainingUnassigned = items.filter((it, idx) => {
        const k = itemKeys[idx];
        const qty = Math.max(1, Math.floor(Number(it?.quantity) || 1));
        return getItemAssignedTotal(nextCfg, k) < qty;
      });
      if (remainingUnassigned.length === 0) {
        setFeedback({
          type: "success",
          msg: isEs
            ? "¡Todos los productos han sido asignados a sus vehículos!"
            : "All products have been assigned to their vehicles!",
        });
        setActiveTab("overview");
      } else {
        setAssignStepIdx(0);
      }
      return;
    }

    // Queue mode === "all"
    if (isLastInQueue) {
      setActiveTab("overview");
    } else {
      setAssignStepIdx((prev) => prev + 1);
    }
  };

  // Remove a product assignment from a specific vehicle directly in Overview
  const handleRemoveItemFromVehicle = async (itemKey: string, vehicleId: string) => {
    const prevList = config.assignments[itemKey] || [];
    const filtered = prevList.filter((a) => a.vehicleId !== vehicleId);
    const nextAssignments = { ...config.assignments };
    if (filtered.length > 0) {
      nextAssignments[itemKey] = filtered;
    } else {
      delete nextAssignments[itemKey];
    }
    await persistConfig(
      { ...config, assignments: nextAssignments },
      {
        autoIncreaseQuantities: false,
        successMsg: isEs
          ? "Producto retirado del vehículo."
          : "Product removed from vehicle.",
      }
    );
  };

  // Delete a vehicle from Setup/Overview
  const handleConfirmDeleteVehicle = async () => {
    if (!vehicleToDelete) return;
    const nextVehicles = config.vehicles.filter((v) => v.id !== vehicleToDelete.id);
    const nextAssignments: Record<string, MultiVehicleAssignment[]> = {};
    for (const [k, list] of Object.entries(config.assignments)) {
      const kept = list.filter((a) => a.vehicleId !== vehicleToDelete.id);
      if (kept.length > 0) nextAssignments[k] = kept;
    }
    await persistConfig(
      {
        ...config,
        enabled: nextVehicles.length > 0,
        vehicles: nextVehicles,
        assignments: nextAssignments,
      },
      {
        autoIncreaseQuantities: false,
        successMsg: isEs ? "Vehículo eliminado." : "Vehicle deleted.",
      }
    );
    setVehicleToDelete(null);
  };

  // Duplicate vehicle + automatically add assigned products to order
  const openDuplicateVehicleModal = (vehicle: MultiVehicleEntry) => {
    setDuplicateModalVehicle(vehicle);
    setDuplicateVehicleName(
      isEs
        ? `${vehicle.name} (Copia #${config.vehicles.length + 1})`
        : `${vehicle.name} (Copy #${config.vehicles.length + 1})`
    );
  };

  const executeDuplicateVehicle = async () => {
    if (!duplicateModalVehicle) return;
    setDuplicating(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/sys/orders/${encodeURIComponent(order.id)}/multi-vehicle`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "duplicate_vehicle",
            sourceVehicleId: duplicateModalVehicle.id,
            newVehicleName: duplicateVehicleName.trim(),
            multiVehicle: config,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setFeedback({
          type: "error",
          msg:
            data.error ||
            (isEs
              ? "No se pudo duplicar el vehículo."
              : "Could not duplicate vehicle."),
        });
        return;
      }

      if (data.multiVehicle) {
        setConfig(data.multiVehicle);
        setDraftVehicles(data.multiVehicle.vehicles);
      }
      if (data.order) {
        setOrderSnapshot((prev: any) => ({ ...prev, ...data.order }));
        try {
          const parsedItems = JSON.parse(data.order.itemsJson || "[]");
          if (Array.isArray(parsedItems)) {
            setItems(parsedItems);
            setItemKeys(buildOrderItemKeys(parsedItems));
          }
        } catch {}
        onOrderUpdated?.(data.order);
      }

      setFeedback({
        type: "success",
        msg: isEs
          ? `Vehículo duplicado ("${data.duplicatedVehicle?.name || duplicateVehicleName}") y +${
              data.addedUnitsCount || 0
            } unidad(es) agregadas automáticamente al pedido.`
          : `Vehicle duplicated ("${data.duplicatedVehicle?.name || duplicateVehicleName}") and +${
              data.addedUnitsCount || 0
            } unit(s) automatically added to the order.`,
      });
      setDuplicateModalVehicle(null);
      setPaidOrderDupConfirmOpen(false);
    } catch {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Error de conexión al duplicar el vehículo."
          : "Network error duplicating vehicle.",
      });
    } finally {
      setDuplicating(false);
    }
  };

  const handleDuplicateConfirmClick = () => {
    if (!isQuotationOrder) {
      // Paid or non-quotation order -> explicit confirmation dialog before modifying totals
      setPaidOrderDupConfirmOpen(true);
      return;
    }
    executeDuplicateVehicle();
  };

  // Open Workshop PDF in a new tab
  const openWorkshopPdf = (vehicleId?: string) => {
    const qs = new URLSearchParams();
    qs.set("orderId", order.id);
    qs.set("lang", lang);
    if (vehicleId) qs.set("vehicleId", vehicleId);
    window.open(`/admin/multi-vehicle-pdf?${qs.toString()}`, "_blank", "noopener,noreferrer");
  };

  // Products assigned to the vehicle being duplicated (for preview)
  const duplicatePreviewRows = useMemo(() => {
    if (!duplicateModalVehicle) return [];
    const rows: Array<{ name: string; sku?: string; qty: number }> = [];
    items.forEach((it, idx) => {
      const k = itemKeys[idx];
      const match = (config.assignments[k] || []).find(
        (a) => a.vehicleId === duplicateModalVehicle.id
      );
      if (match && match.quantity > 0) {
        rows.push({
          name: getLocalizedItemName(it, lang),
          sku: it.sku,
          qty: match.quantity,
        });
      }
    });
    return rows;
  }, [duplicateModalVehicle, items, itemKeys, config.assignments, lang]);

  // Skeleton Loader (Rule 7: Real loading state, monochromatic executive shimmer)
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-14 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-20 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 pb-10">
      {/* Sticky Executive Header */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#0F172A] flex items-center justify-center transition shrink-0 cursor-pointer"
              aria-label={isEs ? "Volver" : "Back"}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0F172A] text-white font-mono text-[10px] font-bold uppercase tracking-wider">
                  <Car className="w-3 h-3" />
                  <span>MULTI-VEHÍCULO</span>
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]">
                  {isEs ? "Solo Taller / Staff" : "Workshop Staff Only"}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] mt-1 break-words">
                {isEs ? "Organización por Vehículo" : "Per-Vehicle Organization"} —{" "}
                <span className="font-mono">#{orderSnapshot?.orderNumber || order.orderNumber}</span>
              </h2>
              <p className="text-xs text-[#64748B] truncate">
                {orderSnapshot?.customerName || order.customerName || (isEs ? "Cliente ZxZ" : "ZxZ Customer")} ·{" "}
                {items.length} {isEs ? "línea(s) de producto" : "product line(s)"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {config.vehicles.length > 0 && (
              <button
                type="button"
                onClick={() => openWorkshopPdf()}
                className="zxz-btn-secondary w-full sm:w-auto flex items-center justify-center gap-1.5 text-xs"
              >
                <FileText className="w-3.5 h-3.5 text-[#C02030]" />
                <span>{isEs ? "PDF Completo Taller" : "Full Workshop PDF"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Mode Navigation Tabs (Responsive horizontal scroll on phones) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            disabled={config.vehicles.length === 0}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              activeTab === "overview"
                ? "bg-[#0F172A] text-white shadow-2xs"
                : "bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] hover:bg-[#F1F5F9]"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {isEs ? "Resumen por Vehículo" : "By Vehicle"} ({config.vehicles.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => startAssignFlow(stats.unassignedItemsCount > 0 ? "unassigned" : "all")}
            disabled={config.vehicles.length === 0 || items.length === 0}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              activeTab === "assign"
                ? "bg-[#C02030] text-white shadow-2xs"
                : "bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] hover:bg-[#F1F5F9]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isEs ? "Asignar Paso a Paso" : "Step-by-Step Assign"}</span>
            {stats.unassignedItemsCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full font-mono text-[10px] font-bold ${
                  activeTab === "assign"
                    ? "bg-white/20 text-white"
                    : "bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]"
                }`}
              >
                {stats.unassignedItemsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("reassign")}
            disabled={config.vehicles.length === 0 || items.length === 0}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              activeTab === "reassign"
                ? "bg-[#0F172A] text-white shadow-2xs"
                : "bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] hover:bg-[#F1F5F9]"
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isEs ? "Re-asignar Productos" : "Re-assign Products"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDraftVehicles(
                config.vehicles.length > 0
                  ? config.vehicles
                  : [makeBlankVehicle(1), makeBlankVehicle(2)]
              );
              setActiveTab("setup");
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === "setup"
                ? "bg-[#0F172A] text-white shadow-2xs"
                : "bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] hover:bg-[#F1F5F9]"
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{isEs ? "Configurar Vehículos" : "Setup Vehicles"}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            feedback.type === "error"
              ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
              : feedback.type === "info"
              ? "bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]"
              : "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
          }`}
        >
          <span>{feedback.msg}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 font-bold px-1.5 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* =====================================================================
          TAB 1: SETUP / MANAGE VEHICLES (Count, Name, Type, Compatibility Model)
          ===================================================================== */}
      {activeTab === "setup" && (
        <div className="space-y-4">
          {/* Vehicle Count Control Card */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {isEs
                    ? "1. Cantidad y Configuración de Vehículos"
                    : "1. Number of Vehicles & Setup"}
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {isEs
                    ? "Define cuántos vehículos tiene esta orden, su nombre, tipo y modelo para alertas de compatibilidad."
                    : "Set how many vehicles are in this order, their name, type, and fitment model for compatibility warnings."}
                </p>
              </div>

              {/* Count Stepper */}
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-semibold text-[#334155]">
                  {isEs ? "Cantidad:" : "Count:"}
                </span>
                <div className="inline-flex items-center bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleSetVehicleCount(draftVehicles.length - 1)}
                    disabled={draftVehicles.length <= 1}
                    className="w-10 h-10 flex items-center justify-center text-[#0F172A] hover:bg-[#E2E8F0] disabled:opacity-35 transition cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={draftVehicles.length}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (Number.isFinite(val) && val >= 1) {
                        handleSetVehicleCount(val);
                      }
                    }}
                    className="w-12 h-10 text-center font-mono font-bold text-sm text-[#0F172A] bg-white border-x border-[#CBD5E1] focus:outline-none tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => handleSetVehicleCount(draftVehicles.length + 1)}
                    className="w-10 h-10 flex items-center justify-center text-[#0F172A] hover:bg-[#E2E8F0] transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Vehicle Configuration Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {draftVehicles.map((veh, idx) => (
                <div
                  key={veh.id}
                  className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                      <span className="w-6 h-6 rounded-lg bg-[#0F172A] text-white font-mono text-[11px] font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span>
                        {isEs ? `Vehículo #${idx + 1}` : `Vehicle #${idx + 1}`}
                      </span>
                    </span>

                    {draftVehicles.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraftVehicles((prev) => prev.filter((x) => x.id !== veh.id))
                        }
                        className="p-1.5 rounded-lg text-[#64748B] hover:text-[#991B1B] hover:bg-[#FEF2F2] transition cursor-pointer"
                        title={isEs ? "Quitar vehículo" : "Remove vehicle"}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Vehicle Name */}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                      {isEs ? "Nombre del Vehículo *" : "Vehicle Name *"}
                    </label>
                    <input
                      type="text"
                      value={veh.name}
                      onChange={(e) =>
                        handleUpdateDraftVehicle(veh.id, { name: e.target.value })
                      }
                      placeholder={
                        isEs
                          ? "Ej: ZForce Z10 Rojo — Unidad #1"
                          : "E.g. Red ZForce Z10 — Unit #1"
                      }
                      className="w-full h-10 px-3 rounded-xl bg-white border border-[#CBD5E1] text-xs font-semibold text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#C02030]"
                    />
                  </div>

                  {/* Vehicle Type & Compatibility Model */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                        {isEs ? "Tipo de Vehículo" : "Vehicle Type"}
                      </label>
                      <BackdoorSelect
                        value={veh.vehicleType}
                        onChange={(val) =>
                          handleUpdateDraftVehicle(veh.id, {
                            vehicleType: val as MultiVehicleType,
                          })
                        }
                        options={vehicleTypeSelectOptions}
                        size="sm"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                        {isEs
                          ? "Modelo para Compatibilidad"
                          : "Fitment Compatibility Model"}
                      </label>
                      <BackdoorSelect
                        value={veh.compatModelId || ""}
                        onChange={(val) => handleSelectCompatModel(veh.id, val)}
                        options={vehicleModelOptions}
                        placeholder={
                          isEs ? "Seleccionar modelo..." : "Select model..."
                        }
                        size="sm"
                      />
                    </div>
                  </div>

                  {veh.compatModelId && (() => {
                    const resolvedImg = resolveVehicleImageUrl(veh);
                    const matchedModel = registeredModels.find((m) => m.id === veh.compatModelId);
                    const yearRange =
                      matchedModel?.years && matchedModel.years.length > 0
                        ? `${matchedModel.years[0]}–${matchedModel.years[matchedModel.years.length - 1]}`
                        : null;
                    return (
                      <div className="p-2.5 rounded-xl bg-white border border-[#E2E8F0] flex items-center gap-3">
                        <div className="w-20 h-14 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                          {resolvedImg ? (
                            <img
                              src={resolvedImg}
                              alt={`${veh.compatBrandName || ""} ${veh.compatModelName || ""}`.trim()}
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <Car className="w-5 h-5 text-[#94A3B8]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                            {isEs ? "Modelo Seleccionado" : "Selected Fitment Model"}
                          </span>
                          <span className="text-xs font-bold text-[#0F172A] block truncate">
                            {veh.compatBrandName} {veh.compatModelName}
                          </span>
                          {yearRange && (
                            <span className="text-[10px] font-mono text-[#64748B] block">
                              {yearRange}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {veh.vehicleType === "OTHER" && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                        {isEs ? "Especificar tipo de vehículo" : "Specify vehicle type"}
                      </label>
                      <input
                        type="text"
                        value={veh.vehicleTypeLabel || ""}
                        onChange={(e) =>
                          handleUpdateDraftVehicle(veh.id, {
                            vehicleTypeLabel: e.target.value,
                          })
                        }
                        placeholder={isEs ? "Ej: Buggy, Trailer..." : "E.g. Buggy, Trailer..."}
                        className="w-full h-10 px-3 rounded-xl bg-white border border-[#CBD5E1] text-xs text-[#0F172A] focus:outline-none focus:border-[#C02030]"
                      />
                    </div>
                  )}

                  {/* Optional Workshop Notes */}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                      {isEs ? "Nota para Taller (Opcional)" : "Workshop Note (Optional)"}
                    </label>
                    <input
                      type="text"
                      value={veh.notes || ""}
                      onChange={(e) =>
                        handleUpdateDraftVehicle(veh.id, { notes: e.target.value })
                      }
                      placeholder={
                        isEs
                          ? "Ej: Jaula roja, placa 123456, prioridad alta..."
                          : "E.g. Red cage, plate 123456, high priority..."
                      }
                      className="w-full h-10 px-3 rounded-xl bg-white border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#C02030]"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Setup Footer Actions */}
            <div className="pt-3 border-t border-[#E2E8F0] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => handleSetVehicleCount(draftVehicles.length + 1)}
                className="zxz-btn-secondary w-full sm:w-auto flex items-center justify-center gap-1.5 text-xs"
              >
                <Plus className="w-4 h-4" />
                <span>{isEs ? "Agregar otro vehículo" : "Add another vehicle"}</span>
              </button>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
                {config.vehicles.length > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveSetup(false)}
                    className="zxz-btn-secondary w-full sm:w-auto text-xs"
                  >
                    {isEs ? "Solo Guardar Vehículos" : "Save Vehicles Only"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveSetup(true)}
                  className="zxz-btn-primary w-full sm:w-auto flex items-center justify-center gap-2 text-xs"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                  <span>
                    {isEs
                      ? "Guardar e Iniciar Asignación de Productos"
                      : "Save & Start Product Assignment"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: STEP-BY-STEP PRODUCT ASSIGNMENT WIZARD
          ===================================================================== */}
      {activeTab === "assign" && (
        <div className="space-y-4">
          {assignQueueEntries.length === 0 || !currentAssignEntry ? (
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-[#059669] mx-auto" />
              <h3 className="text-base font-bold text-[#0F172A]">
                {isEs
                  ? "¡Todos los productos están asignados!"
                  : "All products are assigned!"}
              </h3>
              <p className="text-xs text-[#64748B]">
                {isEs
                  ? "Puedes ver el resumen por vehículo o re-asignar cualquier producto individualmente."
                  : "You can inspect the per-vehicle breakdown or re-assign any product individually."}
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("overview")}
                  className="zxz-btn-primary w-full sm:w-auto text-xs"
                >
                  {isEs ? "Ver Resumen por Vehículo" : "View By-Vehicle Summary"}
                </button>
                <button
                  type="button"
                  onClick={() => startAssignFlow("all")}
                  className="zxz-btn-secondary w-full sm:w-auto text-xs"
                >
                  {isEs ? "Revisar Todos los Productos" : "Review All Products"}
                </button>
              </div>
            </div>
          ) : (
            (() => {
              const { item, key, orderQty } = currentAssignEntry;
              const currentStepNum = Math.min(assignStepIdx + 1, assignQueueEntries.length);
              const totalSteps = assignQueueEntries.length;
              const progressPct = Math.round((currentStepNum / totalSteps) * 100);

              const totalDraftAssigned = Object.values(stepDraftMap).reduce(
                (s, q) => s + Math.max(0, Math.floor(Number(q) || 0)),
                0
              );
              const remainingQty = Math.max(0, orderQty - totalDraftAssigned);
              const overflowQty = Math.max(0, totalDraftAssigned - orderQty);

              const toggleVehicleForItem = (vehicleId: string) => {
                setStepDraftMap((prev) => {
                  const next = { ...prev };
                  if ((next[vehicleId] || 0) > 0) {
                    delete next[vehicleId];
                  } else {
                    const currentlySummed = Object.values(prev).reduce(
                      (s, q) => s + Math.max(0, Math.floor(Number(q) || 0)),
                      0
                    );
                    const defaultToGive = Math.max(1, orderQty - currentlySummed);
                    next[vehicleId] = defaultToGive;
                  }
                  return next;
                });
              };

              const setVehicleQtyForItem = (vehicleId: string, qtyRaw: number) => {
                const safe = Math.max(0, Math.min(999, Math.floor(Number(qtyRaw) || 0)));
                setStepDraftMap((prev) => {
                  const next = { ...prev };
                  if (safe <= 0) {
                    delete next[vehicleId];
                  } else {
                    next[vehicleId] = safe;
                  }
                  return next;
                });
              };

              const handleAssignEqualToAll = () => {
                if (config.vehicles.length === 0) return;
                const perVehicle = Math.max(
                  1,
                  Math.floor(orderQty / config.vehicles.length) || 1
                );
                const next: Record<string, number> = {};
                config.vehicles.forEach((v) => {
                  next[v.id] = perVehicle;
                });
                setStepDraftMap(next);
              };

              const handleAssignOrderQtyToEach = () => {
                const next: Record<string, number> = {};
                config.vehicles.forEach((v) => {
                  next[v.id] = orderQty;
                });
                setStepDraftMap(next);
              };

              return (
                <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-2xs">
                  {/* Progress Header */}
                  <div className="px-4 sm:px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#0F172A] text-white tabular-nums">
                          {assignQueueMode === "single"
                            ? isEs
                              ? "RE-ASIGNACIÓN RÁPIDA"
                              : "QUICK RE-ASSIGN"
                            : isEs
                            ? `PRODUCTO ${currentStepNum} DE ${totalSteps}`
                            : `PRODUCT ${currentStepNum} OF ${totalSteps}`}
                        </span>
                        {assignQueueMode === "unassigned" && (
                          <span className="text-[11px] font-semibold text-[#0284C7] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded-md">
                            {isEs
                              ? "Solo productos nuevos / sin asignar"
                              : "New / unassigned products only"}
                          </span>
                        )}
                      </div>

                      {assignQueueMode !== "single" && (
                        <div className="inline-flex rounded-xl bg-white border border-[#E2E8F0] p-0.5 self-start sm:self-auto">
                          <button
                            type="button"
                            onClick={() => {
                              setAssignQueueMode("unassigned");
                              setAssignStepIdx(0);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                              assignQueueMode === "unassigned"
                                ? "bg-[#0F172A] text-white"
                                : "text-[#64748B] hover:text-[#0F172A]"
                            }`}
                          >
                            {isEs
                              ? `Pendientes (${stats.unassignedItemsCount})`
                              : `Pending (${stats.unassignedItemsCount})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAssignQueueMode("all");
                              setAssignStepIdx(0);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                              assignQueueMode === "all"
                                ? "bg-[#0F172A] text-white"
                                : "text-[#64748B] hover:text-[#0F172A]"
                            }`}
                          >
                            {isEs ? `Todos (${items.length})` : `All (${items.length})`}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#C02030] transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Active Product Showcase Card */}
                  <div className="p-4 sm:p-5 space-y-5">
                    <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div className="w-16 h-16 rounded-xl bg-white border border-[#E2E8F0] p-1.5 flex items-center justify-center shrink-0">
                          <img
                            src={item.imageUrl || "/images/logo.png"}
                            alt=""
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <h3 className="text-sm sm:text-base font-bold text-[#0F172A] leading-snug break-words">
                            {getLocalizedItemName(item, lang)}
                          </h3>
                          <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono text-[#64748B]">
                            {item.sku && (
                              <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0] font-bold text-[#334155]">
                                SKU: {item.sku}
                              </span>
                            )}
                            {item.parametersSummary && (
                              <span className="px-2 py-0.5 rounded bg-[#EFF6FF] border border-[#BFDBFE] font-sans font-semibold text-[#1E40AF]">
                                {item.parametersSummary}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Quantity Allocation Status Pills */}
                      <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 shrink-0">
                        <div className="px-3 py-2 rounded-xl bg-white border border-[#E2E8F0] text-center">
                          <span className="block text-[9px] font-bold uppercase text-[#64748B]">
                            {isEs ? "En Pedido" : "In Order"}
                          </span>
                          <span className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                            {orderQty}
                          </span>
                        </div>
                        <div className="px-3 py-2 rounded-xl bg-white border border-[#E2E8F0] text-center">
                          <span className="block text-[9px] font-bold uppercase text-[#64748B]">
                            {isEs ? "Asignado" : "Assigned"}
                          </span>
                          <span className="font-mono text-sm font-bold text-[#0284C7] tabular-nums">
                            {totalDraftAssigned}
                          </span>
                        </div>
                        <div
                          className={`px-3 py-2 rounded-xl border text-center ${
                            overflowQty > 0
                              ? "bg-[#EFF6FF] border-[#BFDBFE]"
                              : remainingQty === 0 && totalDraftAssigned > 0
                              ? "bg-[#ECFDF5] border-[#A7F3D0]"
                              : "bg-[#FFFBEB] border-[#FDE68A]"
                          }`}
                        >
                          <span className="block text-[9px] font-bold uppercase text-[#64748B]">
                            {overflowQty > 0
                              ? isEs
                                ? "Auto +Uds"
                                : "Auto +Qty"
                              : isEs
                              ? "Restante"
                              : "Left"}
                          </span>
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${
                              overflowQty > 0
                                ? "text-[#1E40AF]"
                                : remainingQty === 0 && totalDraftAssigned > 0
                                ? "text-[#065F46]"
                                : "text-[#92400E]"
                            }`}
                          >
                            {overflowQty > 0 ? `+${overflowQty}` : remainingQty}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Auto-increase Order Quantity Notice (Per Answer A2) */}
                    {overflowQty > 0 && (
                      <div className="px-3.5 py-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-xs font-semibold flex items-start gap-2">
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          {isEs
                            ? `Has asignado ${totalDraftAssigned} unidades entre los vehículos (el pedido tiene ${orderQty}). Al confirmar, la cantidad de este producto en el pedido aumentará automáticamente a ${totalDraftAssigned} (+${overflowQty} uds).`
                            : `You assigned ${totalDraftAssigned} units across vehicles (order currently has ${orderQty}). Confirming will automatically increase this order item's quantity to ${totalDraftAssigned} (+${overflowQty} units).`}
                        </span>
                      </div>
                    )}

                    {/* Quick Split / Multi-Assign Helpers */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold text-[#0F172A]">
                        {isEs
                          ? "Selecciona los vehículos y la cantidad para cada uno:"
                          : "Select vehicles and quantity for each:"}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={handleAssignEqualToAll}
                          className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#CBD5E1] text-[11px] font-semibold text-[#334155] transition cursor-pointer"
                        >
                          {isEs ? "Dividir entre todos" : "Split across all"}
                        </button>
                        {config.vehicles.length > 1 && (
                          <button
                            type="button"
                            onClick={handleAssignOrderQtyToEach}
                            className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#CBD5E1] text-[11px] font-semibold text-[#334155] transition cursor-pointer"
                          >
                            {isEs
                              ? `Poner ${orderQty}× en cada uno`
                              : `Set ${orderQty}× on each`}
                          </button>
                        )}
                        {totalDraftAssigned > 0 && (
                          <button
                            type="button"
                            onClick={() => setStepDraftMap({})}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FEF2F2] border border-[#E2E8F0] text-[11px] font-semibold text-[#991B1B] transition cursor-pointer"
                          >
                            {isEs ? "Limpiar" : "Clear"}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Interactive Vehicle Selection Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {config.vehicles.map((veh, vIdx) => {
                        const assignedQty = stepDraftMap[veh.id] || 0;
                        const isSelected = assignedQty > 0;
                        const compat = checkItemVehicleCompatibility(
                          item,
                          veh,
                          catalogProducts,
                          catalogCombos,
                          itemCompMap[key]
                        );

                        return (
                          <div
                            key={veh.id}
                            className={`p-3.5 rounded-2xl border transition space-y-2.5 ${
                              isSelected
                                ? "bg-[#FFFFFF] border-[#0F172A] ring-2 ring-[#0F172A]/10 shadow-xs"
                                : "bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#CBD5E1]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <button
                                type="button"
                                onClick={() => toggleVehicleForItem(veh.id)}
                                className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                              >
                                <span
                                  className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                                    isSelected
                                      ? "bg-[#C02030] border-[#C02030] text-white"
                                      : "bg-white border-[#CBD5E1]"
                                  }`}
                                >
                                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </span>
                                {(() => {
                                  const vehImg = resolveVehicleImageUrl(veh);
                                  if (!vehImg) return null;
                                  return (
                                    <div className="w-14 h-11 rounded-lg bg-white border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                                      <img
                                        src={vehImg}
                                        alt={veh.compatModelName || veh.name}
                                        className="max-h-full max-w-full object-contain"
                                      />
                                    </div>
                                  );
                                })()}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono text-[10px] font-bold text-[#64748B]">
                                      #{vIdx + 1}
                                    </span>
                                    <span className="text-xs sm:text-sm font-bold text-[#0F172A] break-words">
                                      {veh.name}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#475569]">
                                      {getMultiVehicleTypeLabel(
                                        veh.vehicleType,
                                        lang,
                                        veh.vehicleTypeLabel
                                      )}
                                    </span>
                                    {veh.compatModelName && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF]">
                                        {veh.compatBrandName} {veh.compatModelName}
                                      </span>
                                    )}
                                    {compat.status === "COMPATIBLE" ||
                                    compat.status === "UNIVERSAL" ? (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]">
                                        <CheckCircle2 className="w-3 h-3" />
                                        <span>
                                          {compat.status === "UNIVERSAL"
                                            ? "Universal"
                                            : isEs
                                            ? "Compatible"
                                            : "Compatible"}
                                        </span>
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </button>

                              {/* Per-Vehicle Quantity Stepper */}
                              <div className="inline-flex items-center bg-white border border-[#CBD5E1] rounded-xl overflow-hidden shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVehicleQtyForItem(veh.id, assignedQty - 1)
                                  }
                                  disabled={assignedQty <= 0}
                                  className="w-9 h-9 flex items-center justify-center text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-30 transition cursor-pointer"
                                  aria-label={isEs ? "Menos" : "Decrease"}
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min={0}
                                  max={999}
                                  value={assignedQty}
                                  onChange={(e) =>
                                    setVehicleQtyForItem(
                                      veh.id,
                                      parseInt(e.target.value, 10) || 0
                                    )
                                  }
                                  className="w-11 h-9 text-center font-mono text-xs font-bold text-[#0F172A] border-x border-[#E2E8F0] focus:outline-none tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVehicleQtyForItem(veh.id, assignedQty + 1)
                                  }
                                  className="w-9 h-9 flex items-center justify-center text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
                                  aria-label={isEs ? "Más" : "Increase"}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Non-Blocking Compatibility Warning Banner */}
                            {compat.status === "WARNING" && (
                              <div className="px-2.5 py-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-[11px] font-medium flex items-start gap-2">
                                <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                                <span>
                                  {isEs ? compat.warningEs : compat.warningEn}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Sticky Step Navigation Footer */}
                  <div className="px-4 sm:px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2">
                      {assignQueueMode === "single" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSingleFocusedKey(null);
                            setActiveTab("overview");
                          }}
                          className="zxz-btn-secondary w-full sm:w-auto text-xs"
                        >
                          {isEs ? "Cancelar" : "Cancel"}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={assignStepIdx <= 0 || saving}
                            onClick={() =>
                              setAssignStepIdx((prev) => Math.max(0, prev - 1))
                            }
                            className="zxz-btn-secondary flex-1 sm:flex-none flex items-center justify-center gap-1 text-xs disabled:opacity-40"
                          >
                            <ChevronLeft className="w-4 h-4" />
                            <span>{isEs ? "Anterior" : "Previous"}</span>
                          </button>

                          {assignStepIdx < assignQueueEntries.length - 1 && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                setAssignStepIdx((prev) =>
                                  Math.min(assignQueueEntries.length - 1, prev + 1)
                                )
                              }
                              className="zxz-btn-secondary flex-1 sm:flex-none text-xs"
                            >
                              {isEs ? "Omitir" : "Skip"}
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleConfirmCurrentStep}
                      className="zxz-btn-primary w-full sm:w-auto flex items-center justify-center gap-2 text-xs"
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ArrowRight className="w-4 h-4" />
                      )}
                      <span>
                        {assignQueueMode === "single"
                          ? isEs
                            ? "Confirmar Re-asignación"
                            : "Confirm Re-assignment"
                          : currentStepNum >= totalSteps
                          ? isEs
                            ? "Confirmar y Finalizar"
                            : "Confirm & Finish"
                          : isEs
                          ? "Confirmar y Siguiente Producto"
                          : "Confirm & Next Product"}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 3: OVERVIEW — LIST OF ASSIGNED PRODUCTS PER VEHICLE (MAIN VIEW)
          ===================================================================== */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          {/* Executive KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-3.5 sm:p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                {isEs ? "Vehículos" : "Vehicles"}
              </span>
              <span className="text-xl sm:text-2xl font-mono font-bold text-[#0F172A] tabular-nums mt-1 block">
                {config.vehicles.length}
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-3.5 sm:p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                {isEs ? "Unidades Asignadas" : "Assigned Units"}
              </span>
              <span className="text-xl sm:text-2xl font-mono font-bold text-[#065F46] tabular-nums mt-1 block">
                {stats.assignedUnits}
                <span className="text-xs font-normal text-[#64748B]">
                  {" "}
                  / {stats.totalOrderUnits}
                </span>
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-3.5 sm:p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                {isEs ? "Sin Asignar / Nuevos" : "Unassigned / New"}
              </span>
              <span
                className={`text-xl sm:text-2xl font-mono font-bold tabular-nums mt-1 block ${
                  stats.unassignedItemsCount > 0 ? "text-[#C02030]" : "text-[#0F172A]"
                }`}
              >
                {stats.unassignedItemsCount}
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-3.5 sm:p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                {isEs ? "Alertas Compat." : "Fitment Alerts"}
              </span>
              <span
                className={`text-xl sm:text-2xl font-mono font-bold tabular-nums mt-1 block ${
                  totalCompatWarnings > 0 ? "text-[#92400E]" : "text-[#065F46]"
                }`}
              >
                {totalCompatWarnings}
              </span>
            </div>
          </div>

          {/* Newly Added / Unassigned Products Callout Banner */}
          {stats.unassignedItemsCount > 0 && (
            <div className="p-4 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-[#92400E] shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-[#92400E]">
                    {isEs
                      ? `Tienes ${stats.unassignedItemsCount} producto(s) (${stats.unassignedUnitsCount} uds) sin asignar a vehículos`
                      : `You have ${stats.unassignedItemsCount} unassigned product(s) (${stats.unassignedUnitsCount} units)`}
                  </h4>
                  <p className="text-xs text-[#92400E]/80 mt-0.5">
                    {isEs
                      ? "Asigna únicamente los productos nuevos o pendientes sin tener que rehacer toda la lista."
                      : "Assign only the new or pending items without redoing the entire list."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => startAssignFlow("unassigned")}
                className="zxz-btn-primary w-full sm:w-auto shrink-0 text-xs flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isEs
                    ? `Asignar Nuevos (${stats.unassignedItemsCount})`
                    : `Assign New (${stats.unassignedItemsCount})`}
                </span>
              </button>
            </div>
          )}

          {/* Vehicle Cards Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {config.vehicles.map((veh, vIdx) => {
              const assignedItems: Array<{
                item: any;
                key: string;
                qty: number;
                compat: ReturnType<typeof checkItemVehicleCompatibility>;
              }> = [];

              items.forEach((it, idx) => {
                const key = itemKeys[idx];
                const match = (config.assignments[key] || []).find(
                  (a) => a.vehicleId === veh.id
                );
                if (match && match.quantity > 0) {
                  assignedItems.push({
                    item: it,
                    key,
                    qty: match.quantity,
                    compat: checkItemVehicleCompatibility(
                      it,
                      veh,
                      catalogProducts,
                      catalogCombos,
                      itemCompMap[key]
                    ),
                  });
                }
              });

              const vehTotalUnits = assignedItems.reduce((s, r) => s + r.qty, 0);
              const vehWarnings = assignedItems.filter(
                (r) => r.compat.status === "WARNING"
              ).length;

              return (
                <div
                  key={veh.id}
                  className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden flex flex-col shadow-2xs"
                >
                  {/* Vehicle Card Header */}
                  <div className="px-4 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {(() => {
                        const vehImg = resolveVehicleImageUrl(veh);
                        if (!vehImg) return null;
                        return (
                          <div className="w-16 h-12 sm:w-20 sm:h-14 rounded-xl bg-white border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                            <img
                              src={vehImg}
                              alt={veh.compatModelName || veh.name}
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        );
                      })()}
                      <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="w-6 h-6 rounded-lg bg-[#0F172A] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                          {vIdx + 1}
                        </span>
                        <h3 className="text-sm sm:text-base font-bold text-[#0F172A] break-words">
                          {veh.name}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white border border-[#E2E8F0] text-[#334155]">
                          {getMultiVehicleTypeLabel(
                            veh.vehicleType,
                            lang,
                            veh.vehicleTypeLabel
                          )}
                        </span>
                        {veh.compatModelName && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF]">
                            {veh.compatBrandName} {veh.compatModelName}
                          </span>
                        )}
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#0F172A] tabular-nums">
                          {assignedItems.length} {isEs ? "prod." : "items"} · {vehTotalUnits}{" "}
                          {isEs ? "uds" : "units"}
                        </span>
                        {vehWarnings > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E]">
                            <AlertTriangle className="w-3 h-3" />
                            <span>{vehWarnings}</span>
                          </span>
                        )}
                      </div>

                      {veh.notes && (
                        <p className="text-[11px] text-[#64748B] pt-0.5">{veh.notes}</p>
                      )}
                      </div>
                    </div>

                    {config.vehicles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setVehicleToDelete(veh)}
                        className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#991B1B] hover:bg-[#FEF2F2] transition shrink-0 cursor-pointer"
                        title={isEs ? "Eliminar vehículo" : "Delete vehicle"}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Assigned Products List */}
                  <div className="p-4 flex-1 space-y-2">
                    {assignedItems.length === 0 ? (
                      <div className="py-8 text-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] space-y-2">
                        <Package className="w-6 h-6 text-[#94A3B8] mx-auto" />
                        <p className="text-xs text-[#64748B]">
                          {isEs
                            ? "Sin productos asignados aún."
                            : "No products assigned yet."}
                        </p>
                        <button
                          type="button"
                          onClick={() => startAssignFlow("all")}
                          className="text-xs font-bold text-[#C02030] hover:underline cursor-pointer"
                        >
                          {isEs ? "+ Asignar productos" : "+ Assign products"}
                        </button>
                      </div>
                    ) : (
                      assignedItems.map((row) => (
                        <div
                          key={row.key}
                          className={`p-2.5 rounded-xl border transition space-y-1.5 ${
                            row.compat.status === "WARNING"
                              ? "bg-[#FFFBEB]/60 border-[#FDE68A]"
                              : "bg-[#F8FAFC] border-[#E2E8F0]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span className="mt-0.5 px-2 py-0.5 rounded-md bg-[#0F172A] text-white font-mono text-[11px] font-bold shrink-0 tabular-nums">
                                {row.qty}×
                              </span>
                              <div className="min-w-0 flex-1">
                                <span className="text-xs font-bold text-[#0F172A] block break-words leading-snug">
                                  {getLocalizedItemName(row.item, lang)}
                                </span>
                                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                  {row.item.sku && (
                                    <span className="text-[10px] font-mono text-[#64748B]">
                                      {row.item.sku}
                                    </span>
                                  )}
                                  {row.item.parametersSummary && (
                                    <span className="text-[10px] font-semibold text-[#1E40AF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.2 rounded">
                                      {row.item.parametersSummary}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => startAssignFlow("single", row.key)}
                                className="p-1.5 rounded-lg bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition cursor-pointer"
                                title={isEs ? "Re-asignar producto" : "Re-assign product"}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  handleRemoveItemFromVehicle(row.key, veh.id)
                                }
                                className="p-1.5 rounded-lg bg-white border border-[#E2E8F0] text-[#94A3B8] hover:text-[#991B1B] hover:bg-[#FEF2F2] transition cursor-pointer"
                                title={
                                  isEs
                                    ? "Quitar de este vehículo"
                                    : "Remove from this vehicle"
                                }
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {row.compat.status === "WARNING" && (
                            <div className="flex items-start gap-1.5 text-[10px] font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-2 py-1">
                              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-[#D97706]" />
                              <span>
                                {isEs ? row.compat.warningEs : row.compat.warningEn}
                              </span>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Vehicle Card Action Footer */}
                  <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openDuplicateVehicleModal(veh)}
                      className="zxz-btn-secondary w-full sm:w-auto flex items-center justify-center gap-1.5 text-xs"
                    >
                      <Copy className="w-3.5 h-3.5 text-[#0284C7]" />
                      <span>
                        {isEs
                          ? "Duplicar Vehículo (+ Productos)"
                          : "Duplicate Vehicle (+ Products)"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openWorkshopPdf(veh.id)}
                      className="zxz-btn-secondary w-full sm:w-auto flex items-center justify-center gap-1.5 text-xs"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#C02030]" />
                      <span>{isEs ? "PDF Vehículo" : "Vehicle PDF"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: QUICK RE-ASSIGN ALL PRODUCTS LIST
          ===================================================================== */}
      {activeTab === "reassign" && (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 sm:px-5 py-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">
                {isEs
                  ? "Re-asignación de Productos del Pedido"
                  : "Order Products Re-assignment"}
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                {isEs
                  ? "Revisa en qué vehículos está cada producto y re-asigna cualquiera sin afectar el resto."
                  : "Review which vehicles hold each product and re-assign any item without redoing the rest."}
              </p>
            </div>
            {stats.unassignedItemsCount > 0 && (
              <button
                type="button"
                onClick={() => startAssignFlow("unassigned")}
                className="zxz-btn-primary w-full sm:w-auto text-xs flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isEs
                    ? `Asignar Pendientes (${stats.unassignedItemsCount})`
                    : `Assign Pending (${stats.unassignedItemsCount})`}
                </span>
              </button>
            )}
          </div>

          <div className="divide-y divide-[#E2E8F0]">
            {items.map((it, idx) => {
              const key = itemKeys[idx];
              const orderQty = Math.max(1, Math.floor(Number(it?.quantity) || 1));
              const assignedList = config.assignments[key] || [];
              const assignedSum = assignedList.reduce((s, a) => s + a.quantity, 0);
              const isPending = assignedSum < orderQty;

              return (
                <div
                  key={key}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC]/70 transition"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 rounded-xl bg-white border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0">
                      <img
                        src={it.imageUrl || "/images/logo.png"}
                        alt=""
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-[#0F172A] break-words">
                          {getLocalizedItemName(it, lang)}
                        </span>
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#334155] tabular-nums">
                          {assignedSum} / {orderQty} {isEs ? "uds" : "units"}
                        </span>
                        {isPending && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]">
                            {isEs ? "Sin asignar" : "Unassigned"}
                          </span>
                        )}
                      </div>

                      {it.parametersSummary && (
                        <span className="inline-block text-[10px] font-semibold text-[#1E40AF] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded">
                          {it.parametersSummary}
                        </span>
                      )}

                      {/* Assigned Vehicle Pills */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {assignedList.length === 0 ? (
                          <span className="text-[11px] text-[#94A3B8] italic">
                            {isEs
                              ? "Ningún vehículo asignado todavía"
                              : "No vehicle assigned yet"}
                          </span>
                        ) : (
                          assignedList.map((a) => {
                            const veh = config.vehicles.find(
                              (v) => v.id === a.vehicleId
                            );
                            if (!veh) return null;
                            const compat = checkItemVehicleCompatibility(
                              it,
                              veh,
                              catalogProducts,
                              catalogCombos,
                              itemCompMap[key]
                            );
                            return (
                              <span
                                key={a.vehicleId}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                                  compat.status === "WARNING"
                                    ? "bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]"
                                    : "bg-white border-[#CBD5E1] text-[#0F172A]"
                                }`}
                              >
                                {compat.status === "WARNING" && (
                                  <AlertTriangle className="w-3 h-3 text-[#D97706]" />
                                )}
                                <span>{veh.name}</span>
                                <span className="font-mono font-bold text-[#C02030]">
                                  · {a.quantity}×
                                </span>
                              </span>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => startAssignFlow("single", key)}
                    className="zxz-btn-secondary w-full sm:w-auto shrink-0 flex items-center justify-center gap-1.5 text-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{isEs ? "Re-asignar" : "Re-assign"}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: DUPLICATE VEHICLE + AUTO-ADD ASSIGNED PRODUCTS TO ORDER
          ===================================================================== */}
      <BackdoorModal
        isOpen={Boolean(duplicateModalVehicle)}
        onClose={() => {
          if (!duplicating) setDuplicateModalVehicle(null);
        }}
        title={
          isEs
            ? "Duplicar Vehículo y Agregar Productos al Pedido"
            : "Duplicate Vehicle & Add Products to Order"
        }
        subtitle={
          isEs
            ? "Se creará una copia del vehículo y se sumarán automáticamente todos sus productos asignados a la orden."
            : "A copy of the vehicle will be created and all its assigned products will be automatically added to the order."
        }
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              disabled={duplicating}
              onClick={() => setDuplicateModalVehicle(null)}
              className="zxz-btn-secondary w-full sm:w-auto text-xs"
            >
              {isEs ? "Cancelar" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={duplicating || !duplicateVehicleName.trim()}
              onClick={handleDuplicateConfirmClick}
              className="zxz-btn-primary w-full sm:w-auto flex items-center justify-center gap-1.5 text-xs"
            >
              {duplicating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>
                {isEs
                  ? "Duplicar y Agregar Productos"
                  : "Duplicate & Add Products"}
              </span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1.5">
              {isEs ? "Nombre del Nuevo Vehículo *" : "New Vehicle Name *"}
            </label>
            <input
              type="text"
              value={duplicateVehicleName}
              onChange={(e) => setDuplicateVehicleName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-white border border-[#CBD5E1] text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#C02030]"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569] block">
              {isEs
                ? `Productos que se sumarán al pedido (${duplicatePreviewRows.reduce(
                    (s, r) => s + r.qty,
                    0
                  )} uds):`
                : `Products to be added to order (${duplicatePreviewRows.reduce(
                    (s, r) => s + r.qty,
                    0
                  )} units):`}
            </span>
            {duplicatePreviewRows.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                {isEs
                  ? "Este vehículo no tiene productos asignados; solo se duplicará el perfil del vehículo."
                  : "This vehicle has no assigned products; only the vehicle profile will be duplicated."}
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {duplicatePreviewRows.map((row, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between gap-2 text-xs bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-1.5"
                  >
                    <span className="font-semibold text-[#0F172A] break-words min-w-0 flex-1">
                      {row.name}
                    </span>
                    <span className="font-mono font-bold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-1.5 py-0.5 rounded shrink-0">
                      +{row.qty}×
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!isQuotationOrder && duplicatePreviewRows.length > 0 && (
            <div className="p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
              <span>
                {isEs
                  ? "Nota: Esta orden ya no está en estado Cotización. Se solicitará confirmación adicional antes de modificar los totales."
                  : "Note: This order is past Quotation status. You will be asked for an extra confirmation before updating totals."}
              </span>
            </div>
          )}
        </div>
      </BackdoorModal>

      {/* Extra Confirmation Dialog when duplicating a vehicle on an already-paid / non-quotation order (Per Answer A1) */}
      <BackdoorConfirmDialog
        isOpen={paidOrderDupConfirmOpen}
        onClose={() => setPaidOrderDupConfirmOpen(false)}
        onConfirm={executeDuplicateVehicle}
        loading={duplicating}
        variant="danger"
        title={
          isEs
            ? "Confirmar modificación en orden ya pagada / avanzada"
            : "Confirm modifying already-paid / active order"
        }
        description={
          isEs
            ? `Esta orden (#${
                orderSnapshot?.orderNumber || order.orderNumber
              }) se encuentra en estado "${
                orderSnapshot?.status || order.status
              }". Duplicar este vehículo agregará +${duplicatePreviewRows.reduce(
                (s, r) => s + r.qty,
                0
              )} unidad(es) a la orden y recalculará su total. ¿Deseas continuar?`
            : `Order #${
                orderSnapshot?.orderNumber || order.orderNumber
              } is currently in "${
                orderSnapshot?.status || order.status
              }" status. Duplicating this vehicle will add +${duplicatePreviewRows.reduce(
                (s, r) => s + r.qty,
                0
              )} unit(s) and recalculate order totals. Continue?`
        }
        confirmLabel={isEs ? "Sí, Duplicar y Actualizar Orden" : "Yes, Duplicate & Update Order"}
        cancelLabel={isEs ? "Cancelar" : "Cancel"}
      />

      {/* Delete Vehicle Confirmation Dialog */}
      <BackdoorConfirmDialog
        isOpen={Boolean(vehicleToDelete)}
        onClose={() => setVehicleToDelete(null)}
        onConfirm={handleConfirmDeleteVehicle}
        loading={saving}
        variant="danger"
        title={isEs ? "Eliminar Vehículo de la Organización" : "Remove Vehicle"}
        description={
          isEs
            ? `¿Deseas eliminar "${vehicleToDelete?.name}" de esta organización Multi-Vehículo? Los productos asignados a este vehículo quedarán como pendientes de asignar (no se eliminan del pedido).`
            : `Remove "${vehicleToDelete?.name}" from Multi-Vehicle organization? Products assigned to it will return to unassigned (they will NOT be removed from the order).`
        }
        confirmLabel={isEs ? "Eliminar Vehículo" : "Remove Vehicle"}
        cancelLabel={isEs ? "Cancelar" : "Cancel"}
      />
    </div>
  );
}
