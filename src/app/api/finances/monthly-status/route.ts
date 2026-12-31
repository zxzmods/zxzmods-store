import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStealthSession } from "@/lib/stealthAuth";
import { getExchangeRateForDate } from "@/lib/exchangeRate";
import {
  calculateReverseVat,
  syncMonthlyClosure,
  computeMultiMonthFinancialReport,
} from "@/lib/monthlyFinance";

export const dynamic = "force-dynamic";

type ExpenseType = "EXPENSE_LOGISTICS" | "EXPENSE_OPERATIONAL";

/**
 * GET /api/finances/monthly-status?months=2026-10,2026-11,2026-12
 * (or legacy ?month=MM&year=YYYY)
 */
export async function GET(request: Request) {
  const auth = await requireStealthSession("MASTER");
  if (!auth.authorized) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const now = new Date();
    const monthsParam = searchParams.get("months");

    let requestedPairs: Array<{ month: number; year: number }> = [];
    if (monthsParam && monthsParam.trim()) {
      for (const token of monthsParam.split(",")) {
        const [yStr, mStr] = token.trim().split("-");
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10);
        if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12 && y >= 2020 && y <= 2100) {
          requestedPairs.push({ month: m, year: y });
        }
      }
    }

    if (requestedPairs.length === 0) {
      const month = parseInt(searchParams.get("month") || String(now.getMonth() + 1), 10);
      const year = parseInt(searchParams.get("year") || String(now.getFullYear()), 10);
      if (isNaN(month) || month < 1 || month > 12 || isNaN(year) || year < 2020 || year > 2100) {
        return NextResponse.json(
          { error: "Invalid month or year query parameters" },
          { status: 400 }
        );
      }
      requestedPairs = [{ month, year }];
    }

    const historyYearParam = parseInt(
      searchParams.get("year") || String(requestedPairs[requestedPairs.length - 1].year),
      10
    );

    const result = await computeMultiMonthFinancialReport(requestedPairs, {
      persistClosures: requestedPairs.length === 1,
      historyYear: isNaN(historyYearParam) ? now.getFullYear() : historyYearParam,
    });

    const currentDay = now.getDate();
    const isCloseTo15th = currentDay >= 10 && currentDay <= 17;
    const daysUntil15th = 15 - currentDay;

    return NextResponse.json({
      success: true,
      exchangeRate: result.exchangeRate,
      closure: result.closure,
      taxComparator: result.taxComparator,
      selectedMonthsBreakdown: result.selectedMonthsBreakdown,
      shippingEntries: result.shippingEntries,
      metrics: {
        ...result.metrics,
        isCloseTo15th,
        daysUntil15th,
      },
      transactions: result.expenseTransactions,
      ordersPartsBreakdown: result.ordersPartsBreakdown || [],
      distributableCashHistory: result.distributableCashHistory,
      flowBreakdown: {
        totalIncomeSubtotal: result.metrics.totalSalesSubtotal,
        grossIncomeWithVat: result.metrics.grossIncomeWithVat,
        grossProfit: result.metrics.grossProfit,
        partsCostSubtotal: result.metrics.partsCostSubtotal,
        realShippingGrossCRC: result.metrics.realShippingGrossCRC,
        realShippingNetCRC: result.metrics.realShippingNetCRC,
        shippingTaxInFavorCRC: result.metrics.shippingTaxInFavorCRC,
        manualExpensesSubtotal: result.metrics.manualExpensesSubtotal,
        cogsSubtotal: result.metrics.totalCogsSubtotal,
        netVatPayable: result.metrics.netIvaPayable,
        taxReserve: result.metrics.incomeTaxProvision,
        distributableCash: result.metrics.partnerDistributableCash,
        isTaxCredit: result.metrics.isTaxCredit,
        taxCreditAmount: result.metrics.taxCreditAmount,
      },
    });
  } catch (err: unknown) {
    console.error("Error fetching monthly financial status:", err);
    return NextResponse.json(
      { error: "Internal server error fetching financial status" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/finances/monthly-status
 * Register a new manual expense (EXPENSE_LOGISTICS or EXPENSE_OPERATIONAL)
 * Supports `onlyVatCredit` (crédito fiscal de IVA pero no deducible de renta) and `incurredBy`
 */
export async function POST(request: Request) {
  const auth = await requireStealthSession("MASTER");
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json();
    const {
      type,
      totalAmount,
      currency = "CRC",
      date,
      electronicInvoiceKey,
      description,
      incurredBy,
      onlyVatCredit,
    } = body;

    const expenseType: ExpenseType =
      type === "EXPENSE_OPERATIONAL" ? "EXPENSE_OPERATIONAL" : "EXPENSE_LOGISTICS";

    const numAmount = Number(totalAmount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return NextResponse.json(
        { error: "Total amount must be a positive number" },
        { status: 400 }
      );
    }

    const txDate = date ? new Date(date) : new Date();
    if (isNaN(txDate.getTime())) {
      return NextResponse.json({ error: "Invalid transaction date" }, { status: 400 });
    }

    const normalizedCurrency = String(currency || "CRC").toUpperCase() === "USD" ? "USD" : "CRC";
    let finalAmountCRC = numAmount;
    let exchangeNote = "";
    if (normalizedCurrency === "USD") {
      const dateRate = await getExchangeRateForDate(date || txDate);
      finalAmountCRC = Math.round(numAmount * dateRate.sellRate);
      exchangeNote = ` [$${numAmount.toFixed(2)} USD @ ₡${dateRate.sellRate.toFixed(2)} (${dateRate.date})]`;
    }

    const vat = calculateReverseVat(finalAmountCRC);

    const createdTx = await prisma.transaction.create({
      data: {
        date: txDate,
        type: expenseType,
        totalAmount: vat.totalAmount,
        subtotal: vat.subtotal,
        ivaAmount: vat.ivaAmount,
        electronicInvoiceKey: electronicInvoiceKey?.trim() || null,
        description: `${description?.trim() || ""}${exchangeNote}`.trim() || null,
        incurredBy:
          incurredBy?.trim() ||
          auth.session.displayName ||
          auth.session.email ||
          "Master",
        onlyVatCredit: Boolean(onlyVatCredit),
      },
    });

    // Recalculate closure for that month
    const month = txDate.getUTCMonth() + 1;
    const year = txDate.getUTCFullYear();
    const syncResult = await syncMonthlyClosure(month, year);

    return NextResponse.json({
      success: true,
      transaction: createdTx,
      closure: syncResult.closure,
      metrics: syncResult.metrics,
      transactions: syncResult.expenseTransactions,
      distributableCashHistory: syncResult.distributableCashHistory,
    });
  } catch (err: unknown) {
    console.error("Error creating expense transaction:", err);
    return NextResponse.json(
      { error: "Internal server error creating transaction" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/finances/monthly-status
 * Delete an expense transaction by id and recalculate closure
 */
export async function DELETE(request: Request) {
  const auth = await requireStealthSession("MASTER");
  if (!auth.authorized) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Transaction ID is required" }, { status: 400 });
    }

    // Auto generated system gasoline expenses cannot be deleted directly
    if (id.startsWith("gas-")) {
      return NextResponse.json(
        { error: "Los gastos de combustible generados automáticamente por servicio pick-up no pueden eliminarse individualmente." },
        { status: 400 }
      );
    }

    const existing = await prisma.transaction.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    await prisma.transaction.delete({ where: { id } });

    const month = existing.date.getUTCMonth() + 1;
    const year = existing.date.getUTCFullYear();
    const syncResult = await syncMonthlyClosure(month, year);

    return NextResponse.json({
      success: true,
      deletedId: id,
      closure: syncResult.closure,
      metrics: syncResult.metrics,
      transactions: syncResult.expenseTransactions,
      distributableCashHistory: syncResult.distributableCashHistory,
    });
  } catch (err: unknown) {
    console.error("Error deleting transaction:", err);
    return NextResponse.json(
      { error: "Internal server error deleting transaction" },
      { status: 500 }
    );
  }
}
