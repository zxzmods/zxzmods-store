import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStealthSession } from "@/lib/stealthAuth";
import { getLiveExchangeRate, getExchangeRateForDate } from "@/lib/exchangeRate";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

function computeReverseVat13(grossCRC: number): { subtotalCRC: number; taxCRC: number } {
  const safeGross = Math.max(0, Number(grossCRC) || 0);
  const subtotalCRC = Math.round((safeGross / 1.13) * 100) / 100;
  const taxCRC = Math.round((safeGross - subtotalCRC) * 100) / 100;
  return { subtotalCRC, taxCRC };
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const existing = await prisma.orderRealCostEntry.findUnique({
      where: { id: params.id },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Registro de costo no encontrado." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const nextPaidAt =
      body.paidAt !== undefined
        ? (() => {
            const d = new Date(body.paidAt);
            return isNaN(d.getTime()) ? existing.paidAt : d;
          })()
        : existing.paidAt;

    const paidDateChanged =
      body.paidAt !== undefined &&
      nextPaidAt.toISOString().slice(0, 10) !== existing.paidAt.toISOString().slice(0, 10);

    const [ratesConfig, dateRateInfo] = await Promise.all([
      prisma.logisticsRateConfig.findUnique({ where: { id: "rates-config" } }),
      paidDateChanged || !(existing.exchangeRateUsed > 300)
        ? getExchangeRateForDate(body.paidAt || nextPaidAt).catch(async () => {
            const live = await getLiveExchangeRate().catch(() => ({ rate: 455.21 }));
            return { sellRate: live.rate };
          })
        : Promise.resolve({ sellRate: existing.exchangeRateUsed }),
    ]);

    const sellRate =
      dateRateInfo.sellRate > 300
        ? dateRateInfo.sellRate
        : existing.exchangeRateUsed > 300
        ? existing.exchangeRateUsed
        : ratesConfig?.cachedExchangeRateCRC || 455.21;

    const normalizedType =
      body.entryType !== undefined
        ? String(body.entryType).toUpperCase() === "SHIPPING_COST"
          ? "SHIPPING_COST"
          : "PRODUCT_COST"
        : existing.entryType;

    const normalizedCurrency =
      body.currency !== undefined
        ? String(body.currency).toUpperCase() === "CRC"
          ? "CRC"
          : "USD"
        : existing.currency;

    const parsedWeight =
      body.weightLb !== undefined
        ? body.weightLb === null || body.weightLb === ""
          ? null
          : Math.max(0, Number(body.weightLb) || 0)
        : existing.weightLb;

    const effectiveRatePerLb =
      body.ratePerLbUSD !== undefined
        ? body.ratePerLbUSD === null || body.ratePerLbUSD === ""
          ? null
          : Math.max(0, Number(body.ratePerLbUSD) || 0)
        : existing.ratePerLbUSD ?? ratesConfig?.shippingRatePerLbUSD ?? 4.5;

    let rawAmount =
      body.amountOriginal !== undefined ? Number(body.amountOriginal) : existing.amountOriginal;
    if (
      (!Number.isFinite(rawAmount) || rawAmount <= 0) &&
      normalizedType === "SHIPPING_COST" &&
      parsedWeight &&
      parsedWeight > 0 &&
      effectiveRatePerLb
    ) {
      const calcUsd = parsedWeight * effectiveRatePerLb;
      rawAmount = normalizedCurrency === "USD" ? calcUsd : calcUsd * sellRate;
    }

    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      return NextResponse.json(
        { success: false, error: "El monto debe ser mayor a 0." },
        { status: 400 }
      );
    }

    const amountCRC =
      normalizedCurrency === "CRC"
        ? Math.round(rawAmount * 100) / 100
        : Math.round(rawAmount * sellRate * 100) / 100;
    const amountUSD =
      normalizedCurrency === "USD"
        ? Math.round(rawAmount * 100) / 100
        : Math.round((rawAmount / sellRate) * 100) / 100;

    const effectiveIncludesTax =
      body.includesTax !== undefined ? Boolean(body.includesTax) : existing.includesTax;

    let taxInFavorCRC = 0;
    if (
      body.customTaxInFavorCRC !== undefined &&
      body.customTaxInFavorCRC !== null &&
      body.customTaxInFavorCRC !== ""
    ) {
      taxInFavorCRC = Math.min(amountCRC, Math.max(0, Number(body.customTaxInFavorCRC) || 0));
      taxInFavorCRC = Math.round(taxInFavorCRC * 100) / 100;
    } else if (effectiveIncludesTax) {
      taxInFavorCRC = computeReverseVat13(amountCRC).taxCRC;
    }

    const netCostExclTaxCRC = Math.max(
      0,
      Math.round((amountCRC - taxInFavorCRC) * 100) / 100
    );

    const updated = await prisma.orderRealCostEntry.update({
      where: { id: existing.id },
      data: {
        entryType: normalizedType,
        currency: normalizedCurrency,
        exchangeRateUsed: sellRate,
        amountOriginal: Math.round(rawAmount * 100) / 100,
        amountCRC,
        amountUSD,
        weightLb: parsedWeight,
        ratePerLbUSD: normalizedType === "SHIPPING_COST" ? effectiveRatePerLb : null,
        includesTax: effectiveIncludesTax,
        taxInFavorCRC,
        netCostExclTaxCRC,
        quantityCovered:
          body.quantityCovered !== undefined
            ? Math.max(0.01, Number(body.quantityCovered) || 1)
            : existing.quantityCovered,
        supplierName:
          body.supplierName !== undefined
            ? body.supplierName
              ? String(body.supplierName).trim()
              : null
            : existing.supplierName,
        invoiceOrTrackingRef:
          body.invoiceOrTrackingRef !== undefined
            ? body.invoiceOrTrackingRef
              ? String(body.invoiceOrTrackingRef).trim()
              : null
            : existing.invoiceOrTrackingRef,
        sourceAccountId:
          body.sourceAccountId !== undefined
            ? typeof body.sourceAccountId === "string" &&
              ["COLONES_BANK", "MERAKI_USA_BANK", "PAYPAL"].includes(
                body.sourceAccountId.trim().toUpperCase()
              )
              ? body.sourceAccountId.trim().toUpperCase()
              : null
            : existing.sourceAccountId,
        notes:
          body.notes !== undefined
            ? body.notes
              ? String(body.notes).trim()
              : null
            : existing.notes,
        paidAt: nextPaidAt,
      },
    });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "ORDER_REAL_COST_UPDATE",
      entityType: "ORDER_REAL_COST",
      entityId: updated.id,
      oldData: existing as unknown as Record<string, unknown>,
      newData: updated as unknown as Record<string, unknown>,
      details: `Costo real corregido en orden #${existing.orderNumber}: ₡${Math.round(amountCRC).toLocaleString("en-US")} (IVA a favor: ₡${Math.round(taxInFavorCRC).toLocaleString("en-US")})`,
    });

    return NextResponse.json({
      success: true,
      entry: {
        ...updated,
        paidAt: updated.paidAt.toISOString(),
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error in PATCH /api/sys/orders-real-cost/[id]:", error);
    return NextResponse.json(
      { success: false, error: "Error al actualizar el registro de costo real." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const existing = await prisma.orderRealCostEntry.findUnique({
      where: { id: params.id },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Registro de costo no encontrado." },
        { status: 404 }
      );
    }

    await prisma.orderRealCostEntry.delete({
      where: { id: existing.id },
    });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "ORDER_REAL_COST_DELETE",
      entityType: "ORDER_REAL_COST",
      entityId: existing.id,
      oldData: existing as unknown as Record<string, unknown>,
      details: `Eliminado registro de costo real (${existing.entryType}) de orden #${existing.orderNumber}`,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error in DELETE /api/sys/orders-real-cost/[id]:", error);
    return NextResponse.json(
      { success: false, error: "Error al eliminar el registro de costo real." },
      { status: 500 }
    );
  }
}
