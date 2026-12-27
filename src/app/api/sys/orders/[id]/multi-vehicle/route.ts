import { NextResponse } from "next/server";
import { requireStealthSession } from "@/lib/stealthAuth";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { normalizeOrderItemWithDiscount } from "@/lib/itemDiscount";
import { hydrateItemsWithLocalization } from "@/lib/orderItemLocalization.server";
import {
  parseOrderDocs,
  computeSplitPaymentAmounts,
  computeLastPaymentAmounts,
} from "@/lib/splitPayment";
import {
  buildOrderItemKeys,
  extractMultiVehicleConfig,
  resolveOrderItemCompTags,
  MultiVehicleConfig,
  MultiVehicleEntry,
  MultiVehicleAssignment,
  MULTI_VEHICLE_TYPE_OPTIONS,
  MultiVehicleType,
} from "@/lib/multiVehicle";

export const dynamic = "force-dynamic";

function sanitizeMultiVehicleInput(
  raw: any,
  actorLabel: string
): MultiVehicleConfig {
  const vehicles: MultiVehicleEntry[] = Array.isArray(raw?.vehicles)
    ? raw.vehicles
        .filter((v: any) => v && typeof v === "object")
        .map((v: any, idx: number) => ({
          id:
            typeof v.id === "string" && v.id.trim()
              ? v.id.trim()
              : `mv_${Date.now()}_${idx}`,
          name:
            typeof v.name === "string" && v.name.trim()
              ? v.name.trim()
              : `Vehículo #${idx + 1}`,
          vehicleType: (MULTI_VEHICLE_TYPE_OPTIONS.some(
            (o) => o.value === v.vehicleType
          )
            ? v.vehicleType
            : "SXS_UTV") as MultiVehicleType,
          vehicleTypeLabel:
            typeof v.vehicleTypeLabel === "string" && v.vehicleTypeLabel.trim()
              ? v.vehicleTypeLabel.trim()
              : undefined,
          compatBrandId: v.compatBrandId ? String(v.compatBrandId) : null,
          compatBrandName: v.compatBrandName ? String(v.compatBrandName) : null,
          compatBrandSlug: v.compatBrandSlug ? String(v.compatBrandSlug) : null,
          compatModelId: v.compatModelId ? String(v.compatModelId) : null,
          compatModelName: v.compatModelName ? String(v.compatModelName) : null,
          compatModelSlug: v.compatModelSlug ? String(v.compatModelSlug) : null,
          compatImageUrl: v.compatImageUrl ? String(v.compatImageUrl).trim() : null,
          compatYear:
            Number.isFinite(Number(v.compatYear)) && Number(v.compatYear) > 1990
              ? Math.round(Number(v.compatYear))
              : null,
          notes: typeof v.notes === "string" ? v.notes.trim() : "",
          createdAt:
            typeof v.createdAt === "string" && v.createdAt
              ? v.createdAt
              : new Date().toISOString(),
        }))
    : [];

  const validIds = new Set(vehicles.map((v) => v.id));
  const assignments: Record<string, MultiVehicleAssignment[]> = {};

  if (raw?.assignments && typeof raw.assignments === "object") {
    for (const [itemKey, list] of Object.entries(raw.assignments)) {
      if (!itemKey || !Array.isArray(list)) continue;
      // Merge duplicate vehicle entries for the same itemKey if any
      const byVehicle = new Map<string, number>();
      for (const a of list as any[]) {
        if (!a || typeof a !== "object") continue;
        const vid = typeof a.vehicleId === "string" ? a.vehicleId.trim() : "";
        const qty = Math.floor(Number(a.quantity) || 0);
        if (vid && validIds.has(vid) && qty > 0) {
          byVehicle.set(vid, (byVehicle.get(vid) || 0) + qty);
        }
      }
      if (byVehicle.size > 0) {
        assignments[itemKey] = Array.from(byVehicle.entries()).map(
          ([vehicleId, quantity]) => ({
            vehicleId,
            quantity,
          })
        );
      }
    }
  }

  return {
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : vehicles.length > 0,
    vehicles,
    assignments,
    updatedAt: new Date().toISOString(),
    updatedBy: actorLabel,
  };
}

function recalculateOrderTotals(
  existingOrder: any,
  updatedItems: any[],
  currentDocs: Record<string, any>
): {
  itemsJson: string;
  partsSubtotalCRC: number;
  discountCRC: number;
  totalCRC: number;
  nextDocs: Record<string, any>;
} {
  const normalizedItems = updatedItems.map((it) =>
    normalizeOrderItemWithDiscount(it)
  );
  const newPartsSubtotalCRC = normalizedItems.reduce(
    (sum, it) =>
      sum +
      Math.max(0, Math.round(Number(it.priceCRC) || 0)) *
        Math.max(1, Math.floor(Number(it.quantity) || 1)),
    0
  );

  const dType = String(existingOrder.discountType || "NONE").toUpperCase();
  const dVal = Math.max(0, Number(existingOrder.discountValue) || 0);
  let newDiscountCRC = 0;
  if (dType === "PERCENTAGE" && dVal > 0) {
    newDiscountCRC = Math.max(
      0,
      Math.round((newPartsSubtotalCRC * Math.min(100, dVal)) / 100)
    );
  } else if (dType === "FIXED" && dVal > 0) {
    newDiscountCRC = Math.min(newPartsSubtotalCRC, Math.round(dVal));
  }

  const netPartsCRC = Math.max(0, newPartsSubtotalCRC - newDiscountCRC);
  const laborSub = Math.max(0, Math.round(Number(existingOrder.laborSubtotalCRC) || 0));
  const shipCost = Math.max(0, Math.round(Number(existingOrder.shippingCostCRC) || 0));
  const pickupCost = Math.max(0, Math.round(Number(existingOrder.pickupCostCRC) || 0));
  const newTotalCRC = Math.max(0, netPartsCRC + laborSub + shipCost + pickupCost);

  const nextDocs = { ...currentDocs };
  if (nextDocs.splitPayment && nextDocs.paymentPlan === "SPLIT_70_30") {
    const splitCalc = computeSplitPaymentAmounts(newTotalCRC);
    nextDocs.splitPayment = {
      ...nextDocs.splitPayment,
      totalOrderCRC: splitCalc.totalOrderCRC,
      initial70AmountCRC: splitCalc.initial70AmountCRC,
      remaining30AmountCRC: splitCalc.remaining30AmountCRC,
    };
  }
  if (nextDocs.lastPayment && nextDocs.paymentPlan === "LAST_PAYMENT") {
    const lp = nextDocs.lastPayment;
    const lpCalc = computeLastPaymentAmounts({
      partsNetCRC: netPartsCRC,
      installationCostCRC: Math.max(0, Math.round(Number(lp.installationCostCRC) || 0)),
      serviceCostCRC: Math.max(
        0,
        Math.round(Number(lp.serviceCostCRC) || shipCost + pickupCost)
      ),
      initialMode: lp.initialMode || "AMOUNT",
      initialInputValue: Number(lp.initialInputValue) || 0,
    });
    nextDocs.lastPayment = {
      ...lp,
      ...lpCalc,
    };
  }

  return {
    itemsJson: JSON.stringify(normalizedItems),
    partsSubtotalCRC: newPartsSubtotalCRC,
    discountCRC: newDiscountCRC,
    totalCRC: newTotalCRC,
    nextDocs,
  };
}

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const order =
      (await prisma.order.findUnique({ where: { id: params.id } })) ||
      (await prisma.order.findUnique({ where: { orderNumber: params.id } }));

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    let rawItems: any[] = [];
    try {
      const parsed = JSON.parse(order.itemsJson || "[]");
      if (Array.isArray(parsed)) rawItems = parsed;
    } catch {}

    const localizedItems = await hydrateItemsWithLocalization(rawItems);
    const itemKeys = buildOrderItemKeys(localizedItems);

    const [products, combos] = await Promise.all([
      prisma.product.findMany({
        select: { id: true, sku: true, slug: true, compJson: true },
      }),
      prisma.combo.findMany({
        select: { id: true, slug: true, titleEs: true, compJson: true, itemsJson: true },
      }),
    ]);

    const itemCompMap: Record<string, string[]> = {};
    localizedItems.forEach((it, idx) => {
      itemCompMap[itemKeys[idx]] = resolveOrderItemCompTags(it, products, combos);
    });

    const multiVehicle = extractMultiVehicleConfig(order);

    // Hydrate missing compatImageUrl from registered VehicleModel / Brand default image
    if (multiVehicle && multiVehicle.vehicles.some((v) => (v.compatModelId || v.compatModelSlug) && !v.compatImageUrl)) {
      const vehicleModels = await prisma.vehicleModel.findMany({
        select: {
          id: true,
          slug: true,
          imageUrl: true,
          brand: { select: { defaultVehicleImageUrl: true } },
        },
      });
      const byId = new Map(vehicleModels.map((m) => [m.id, m.imageUrl || m.brand?.defaultVehicleImageUrl || null]));
      const bySlug = new Map(vehicleModels.map((m) => [m.slug.toLowerCase(), m.imageUrl || m.brand?.defaultVehicleImageUrl || null]));
      multiVehicle.vehicles = multiVehicle.vehicles.map((v) => {
        if (v.compatImageUrl) return v;
        const resolvedImg =
          (v.compatModelId ? byId.get(v.compatModelId) : null) ||
          (v.compatModelSlug ? bySlug.get(v.compatModelSlug.toLowerCase()) : null) ||
          null;
        return resolvedImg ? { ...v, compatImageUrl: resolvedImg } : v;
      });
    }

    return NextResponse.json({
      success: true,
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        guestEmail: order.guestEmail,
        serviceType: order.serviceType,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      },
      items: localizedItems,
      itemKeys,
      itemCompMap,
      multiVehicle,
    });
  } catch (error) {
    console.error("[SYS_ORDER_MULTI_VEHICLE_GET_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load Multi-Vehicle organization" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const existingOrder = await prisma.order.findUnique({
      where: { id: params.id },
    });
    if (!existingOrder) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const actorLabel = auth.session.email || auth.session.role || "STAFF";
    const sanitizedConfig = sanitizeMultiVehicleInput(
      body.multiVehicle ?? body,
      actorLabel
    );
    const autoIncreaseQuantities = body.autoIncreaseQuantities !== false;

    let currentItems: any[] = [];
    try {
      const parsed = JSON.parse(existingOrder.itemsJson || "[]");
      if (Array.isArray(parsed)) currentItems = parsed;
    } catch {}

    const itemKeys = buildOrderItemKeys(currentItems);
    let quantitiesIncreased = 0;

    const updatedItems = currentItems.map((it, idx) => {
      const key = itemKeys[idx];
      const assignedList = sanitizedConfig.assignments[key] || [];
      const totalAssigned = assignedList.reduce((s, a) => s + a.quantity, 0);
      const currentQty = Math.max(1, Math.floor(Number(it?.quantity) || 1));

      if (autoIncreaseQuantities && totalAssigned > currentQty) {
        quantitiesIncreased += totalAssigned - currentQty;
        return {
          ...it,
          quantity: totalAssigned,
        };
      }
      return it;
    });

    const currentDocs = parseOrderDocs(existingOrder);
    currentDocs.multiVehicle = sanitizedConfig;

    const updateData: Record<string, any> = {
      serviceDocumentsJson: JSON.stringify(currentDocs),
    };

    if (quantitiesIncreased > 0) {
      const totals = recalculateOrderTotals(
        existingOrder,
        updatedItems,
        currentDocs
      );
      updateData.itemsJson = totals.itemsJson;
      updateData.partsSubtotalCRC = totals.partsSubtotalCRC;
      updateData.discountCRC = totals.discountCRC;
      updateData.totalCRC = totals.totalCRC;
      updateData.serviceDocumentsJson = JSON.stringify(totals.nextDocs);
    }

    const updatedOrder = await prisma.order.update({
      where: { id: existingOrder.id },
      data: updateData,
    });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "UPDATE_ORDER_MULTI_VEHICLE",
      entityType: "ORDER",
      entityId: existingOrder.id,
      details: `Multi-Vehicle updated for #${existingOrder.orderNumber}: ${sanitizedConfig.vehicles.length} vehicle(s)${
        quantitiesIncreased > 0
          ? ` (+${quantitiesIncreased} auto-increased unit(s))`
          : ""
      }`,
    });

    return NextResponse.json({
      success: true,
      order: updatedOrder,
      multiVehicle: sanitizedConfig,
      quantitiesIncreased,
    });
  } catch (error) {
    console.error("[SYS_ORDER_MULTI_VEHICLE_PUT_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to save Multi-Vehicle organization" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const existingOrder = await prisma.order.findUnique({
      where: { id: params.id },
    });
    if (!existingOrder) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => ({}));
    if (body.action !== "duplicate_vehicle") {
      return NextResponse.json(
        { success: false, error: "Unsupported Multi-Vehicle action" },
        { status: 400 }
      );
    }

    const sourceVehicleId = String(body.sourceVehicleId || "").trim();
    const actorLabel = auth.session.email || auth.session.role || "STAFF";
    const currentDocs = parseOrderDocs(existingOrder);
    const existingConfig =
      extractMultiVehicleConfig(existingOrder) ||
      (body.multiVehicle
        ? sanitizeMultiVehicleInput(body.multiVehicle, actorLabel)
        : null);

    if (!existingConfig) {
      return NextResponse.json(
        { success: false, error: "Multi-Vehicle configuration not found" },
        { status: 400 }
      );
    }

    const sourceVehicle = existingConfig.vehicles.find(
      (v) => v.id === sourceVehicleId
    );
    if (!sourceVehicle) {
      return NextResponse.json(
        { success: false, error: "Source vehicle not found" },
        { status: 404 }
      );
    }

    const nextIndex = existingConfig.vehicles.length + 1;
    const customName =
      typeof body.newVehicleName === "string" && body.newVehicleName.trim()
        ? body.newVehicleName.trim()
        : `${sourceVehicle.name} (Copia #${nextIndex})`;

    const duplicatedVehicle: MultiVehicleEntry = {
      ...sourceVehicle,
      id: `mv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: customName,
      createdAt: new Date().toISOString(),
    };

    const nextVehicles = [...existingConfig.vehicles, duplicatedVehicle];
    const nextAssignments: Record<string, MultiVehicleAssignment[]> = {};
    const addedQtyByKey = new Map<string, number>();

    for (const [itemKey, list] of Object.entries(existingConfig.assignments)) {
      const clonedList = list.map((a) => ({ ...a }));
      const sourceMatch = list.find((a) => a.vehicleId === sourceVehicleId);
      if (sourceMatch && sourceMatch.quantity > 0) {
        clonedList.push({
          vehicleId: duplicatedVehicle.id,
          quantity: sourceMatch.quantity,
        });
        addedQtyByKey.set(itemKey, sourceMatch.quantity);
      }
      nextAssignments[itemKey] = clonedList;
    }

    let currentItems: any[] = [];
    try {
      const parsed = JSON.parse(existingOrder.itemsJson || "[]");
      if (Array.isArray(parsed)) currentItems = parsed;
    } catch {}

    const itemKeys = buildOrderItemKeys(currentItems);
    let addedUnitsCount = 0;

    const updatedItems = currentItems.map((it, idx) => {
      const key = itemKeys[idx];
      const addQty = addedQtyByKey.get(key) || 0;
      if (addQty > 0) {
        addedUnitsCount += addQty;
        const prevQty = Math.max(1, Math.floor(Number(it?.quantity) || 1));
        return {
          ...it,
          quantity: prevQty + addQty,
        };
      }
      return it;
    });

    const nextConfig: MultiVehicleConfig = {
      enabled: true,
      vehicles: nextVehicles,
      assignments: nextAssignments,
      updatedAt: new Date().toISOString(),
      updatedBy: actorLabel,
    };

    currentDocs.multiVehicle = nextConfig;
    const totals = recalculateOrderTotals(
      existingOrder,
      updatedItems,
      currentDocs
    );

    const updatedOrder = await prisma.order.update({
      where: { id: existingOrder.id },
      data: {
        itemsJson: totals.itemsJson,
        partsSubtotalCRC: totals.partsSubtotalCRC,
        discountCRC: totals.discountCRC,
        totalCRC: totals.totalCRC,
        serviceDocumentsJson: JSON.stringify(totals.nextDocs),
      },
    });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "UPDATE_ORDER_MULTI_VEHICLE",
      entityType: "ORDER",
      entityId: existingOrder.id,
      details: `Duplicated vehicle "${sourceVehicle.name}" -> "${duplicatedVehicle.name}" on #${existingOrder.orderNumber} (+${addedUnitsCount} product unit(s) added to order)`,
    });

    return NextResponse.json({
      success: true,
      order: updatedOrder,
      multiVehicle: nextConfig,
      duplicatedVehicle,
      addedUnitsCount,
    });
  } catch (error) {
    console.error("[SYS_ORDER_MULTI_VEHICLE_POST_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to duplicate vehicle" },
      { status: 500 }
    );
  }
}
