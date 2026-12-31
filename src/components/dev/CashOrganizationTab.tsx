"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Wallet,
  Landmark,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Plus,
  RefreshCw,
  Receipt,
  Users,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Building2,
  CreditCard,
  Coins,
  CheckSquare,
  Square,
  Calendar,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import {
  MetalicKpiCard,
  BackdoorModal,
  BackdoorSelect,
  BackdoorConfirmDialog,
} from "./BackdoorDesignPrimitives";

type CashAccountId = "COLONES_BANK" | "MERAKI_USA_BANK" | "PAYPAL";

interface AccountMovement {
  id: string;
  kind:
    | "ORDER_INFLOW"
    | "OPENING_BALANCE"
    | "DEPOSIT"
    | "TRANSFER_IN"
    | "TRANSFER_OUT"
    | "REAL_COST"
    | "EXPENSE"
    | "PROFIT_PAYOUT";
  direction: "IN" | "OUT";
  accountId: CashAccountId;
  counterpartAccountId?: CashAccountId | null;
  titleEs: string;
  titleEn: string;
  subtitle?: string | null;
  orderNumber?: string | null;
  recipientName?: string | null;
  category?: string | null;
  amountCRC: number;
  amountUSD: number;
  currency: "CRC" | "USD";
  amountOriginal: number;
  occurredAt: string;
  registeredBy?: string | null;
  deletableLedgerId?: string | null;
}

interface CashAccountBucket {
  id: CashAccountId;
  labelEs: string;
  labelEn: string;
  shortEs: string;
  shortEn: string;
  nativeCurrency: "CRC" | "USD";
  accentHex: string;
  openingBalanceCRC: number;
  openingBalanceUSD: number;
  orderInflowsCRC: number;
  orderInflowsUSD: number;
  orderPaymentsCount: number;
  depositsCRC: number;
  depositsUSD: number;
  transfersInCRC: number;
  transfersInUSD: number;
  transfersOutCRC: number;
  transfersOutUSD: number;
  realCostsDrawnCRC: number;
  realCostsDrawnUSD: number;
  realCostsCount: number;
  expensesDrawnCRC: number;
  expensesDrawnUSD: number;
  expensesCount: number;
  profitPayoutsCRC: number;
  profitPayoutsUSD: number;
  profitPayoutsCount: number;
  availableBalanceCRC: number;
  availableBalanceUSD: number;
  movements: AccountMovement[];
}

interface SerializedLedgerEntry {
  id: string;
  entryType: string;
  accountId: CashAccountId;
  toAccountId: CashAccountId | null;
  currency: "CRC" | "USD";
  exchangeRateUsed: number;
  amountOriginal: number;
  amountCRC: number;
  amountUSD: number;
  recipientName: string | null;
  category: string | null;
  description: string | null;
  orderId: string | null;
  orderNumber: string | null;
  occurredAt: string;
  registeredBy: string;
}

interface SerializedRealCost {
  id: string;
  orderId: string;
  orderNumber: string;
  entryType: string;
  itemTitle: string | null;
  itemSku: string | null;
  currency: string;
  amountOriginal: number;
  amountCRC: number;
  amountUSD: number;
  supplierName: string | null;
  invoiceOrTrackingRef: string | null;
  sourceAccountId: CashAccountId | null;
  notes: string | null;
  paidAt: string;
  registeredBy: string;
}

interface RecipientPayoutSummary {
  recipientName: string;
  totalCRC: number;
  totalUSD: number;
  count: number;
  lastPayoutAt: string;
}

interface CashOrganizationPayload {
  success: boolean;
  sellRate: number;
  accounts: CashAccountBucket[];
  totals: {
    availableCashCRC: number;
    availableCashUSD: number;
    totalOrderInflowsCRC: number;
    totalOrderInflowsUSD: number;
    totalCostsAndExpensesCRC: number;
    totalCostsAndExpensesUSD: number;
    totalProfitPayoutsCRC: number;
    totalProfitPayoutsUSD: number;
    unassignedRealCostsCount: number;
    unassignedRealCostsCRC: number;
    cashInflowsUnbankedCRC: number;
    cashInflowsUnbankedCount: number;
  };
  payouts: SerializedLedgerEntry[];
  payoutsByRecipient: RecipientPayoutSummary[];
  expenses: SerializedLedgerEntry[];
  transfers: SerializedLedgerEntry[];
  openingBalances: SerializedLedgerEntry[];
  unassignedRealCosts: SerializedRealCost[];
  assignedRealCosts: SerializedRealCost[];
}

function CashOrganizationSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="zxz-skeleton h-6 w-60" />
          <div className="zxz-skeleton h-4 w-96 max-w-full" />
        </div>
        <div className="flex gap-2">
          <div className="zxz-skeleton h-10 w-36 rounded-xl" />
          <div className="zxz-skeleton h-10 w-36 rounded-xl" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="zxz-card p-5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="zxz-skeleton w-9 h-9 rounded-xl" />
              <div className="space-y-2 flex-1">
                <div className="zxz-skeleton h-3.5 w-28" />
                <div className="zxz-skeleton h-6 w-36" />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="zxz-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="zxz-skeleton h-5 w-44" />
              <div className="zxz-skeleton h-6 w-16 rounded-full" />
            </div>
            <div className="zxz-skeleton h-9 w-40" />
            <div className="grid grid-cols-2 gap-2.5">
              {[0, 1, 2, 3].map((k) => (
                <div key={k} className="zxz-skeleton h-14 w-full rounded-xl" />
              ))}
            </div>
            <div className="zxz-skeleton h-9 w-full rounded-xl" />
          </div>
        ))}
      </div>

      <div className="zxz-card p-5 space-y-3">
        <div className="flex gap-3">
          <div className="zxz-skeleton h-9 w-44 rounded-xl" />
          <div className="zxz-skeleton h-9 w-40 rounded-xl" />
          <div className="zxz-skeleton h-9 w-44 rounded-xl" />
        </div>
        {[0, 1, 2, 3].map((r) => (
          <div key={r} className="zxz-skeleton h-14 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

interface CashOrganizationTabProps {
  currency: "CRC" | "USD";
  canManageCash?: boolean;
  canRegisterPayout?: boolean;
  onDataMutated?: () => void;
}

export function CashOrganizationTab({
  currency,
  canManageCash = true,
  canRegisterPayout = true,
  onDataMutated,
}: CashOrganizationTabProps) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [payload, setPayload] = useState<CashOrganizationPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; msg: string } | null>(
    null
  );

  // Expanded Account Ledgers
  const [expandedAccounts, setExpandedAccounts] = useState<Record<string, boolean>>({});
  const [activeSubTab, setActiveSubTab] = useState<"COSTS" | "PAYOUTS" | "TRANSFERS">("COSTS");
  const [accountFilter, setAccountFilter] = useState<string>("ALL");

  // Unassigned real cost bulk selection
  const [selectedCostIds, setSelectedCostIds] = useState<string[]>([]);
  const [bulkAssignAccount, setBulkAssignAccount] = useState<CashAccountId>("MERAKI_USA_BANK");
  const [assigningCosts, setAssigningCosts] = useState(false);

  // Ledger Entry Modal (EXPENSE | PROFIT_PAYOUT | TRANSFER | OPENING_BALANCE | DEPOSIT)
  const [modalMode, setModalMode] = useState<
    null | "EXPENSE" | "PROFIT_PAYOUT" | "TRANSFER" | "OPENING_BALANCE" | "DEPOSIT"
  >(null);
  const [formAccountId, setFormAccountId] = useState<CashAccountId>("COLONES_BANK");
  const [formToAccountId, setFormToAccountId] = useState<CashAccountId>("MERAKI_USA_BANK");
  const [formCurrency, setFormCurrency] = useState<"CRC" | "USD">("CRC");
  const [formAmount, setFormAmount] = useState<string>("");
  const [formRecipient, setFormRecipient] = useState<string>("");
  const [formCategory, setFormCategory] = useState<string>("PARTS_PURCHASE");
  const [formOrderNumber, setFormOrderNumber] = useState<string>("");
  const [formDescription, setFormDescription] = useState<string>("");
  const [formOccurredAt, setFormOccurredAt] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [submitting, setSubmitting] = useState(false);

  // Delete Confirmation Dialog
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch("/api/sys/cash-organization", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.success) {
        setPayload(data);
      } else {
        setFeedback({
          type: "error",
          msg:
            data.error ||
            (isEs
              ? "No se pudo cargar Organización de Caja."
              : "Failed to load Cash Organization."),
        });
      }
    } catch (err) {
      console.error("Failed to fetch cash organization:", err);
      setFeedback({
        type: "error",
        msg: isEs ? "Error de conexión al cargar caja." : "Network error loading cash data.",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isEs]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const rate = payload?.sellRate || 500;
  const isUSD = currency === "USD";
  const prefix = isUSD ? "$" : "₡";
  const decimals = isUSD ? 2 : 0;

  const fmtCRC = (v: number) =>
    `₡${Math.round(v).toLocaleString("en-US")}`;
  const fmtUSD = (v: number) =>
    `$${Number(v || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  const fmtDisplay = (crc: number, usd: number) => (isUSD ? fmtUSD(usd) : fmtCRC(crc));

  const getAccountLabel = useCallback(
    (id: string | null | undefined) => {
      if (id === "COLONES_BANK")
        return isEs ? "Cuenta Bancaria Colones (₡)" : "Colones Bank Account (₡)";
      if (id === "MERAKI_USA_BANK") return "Meraki Bank Account USA ($)";
      if (id === "PAYPAL") return "PayPal ($)";
      return isEs ? "Sin asignar" : "Unassigned";
    },
    [isEs]
  );

  const accountSelectOptions = useMemo(
    () => [
      {
        value: "COLONES_BANK",
        label: isEs ? "Cuenta Bancaria Colones (₡)" : "Colones Bank Account (₡)",
      },
      { value: "MERAKI_USA_BANK", label: "Meraki Bank Account USA ($)" },
      { value: "PAYPAL", label: "PayPal ($)" },
    ],
    [isEs]
  );

  const openModal = (
    mode: "EXPENSE" | "PROFIT_PAYOUT" | "TRANSFER" | "OPENING_BALANCE" | "DEPOSIT",
    presetAccount?: CashAccountId
  ) => {
    const acc = presetAccount || "COLONES_BANK";
    setModalMode(mode);
    setFormAccountId(acc);
    setFormToAccountId(acc === "MERAKI_USA_BANK" ? "COLONES_BANK" : "MERAKI_USA_BANK");
    setFormCurrency(acc === "COLONES_BANK" ? "CRC" : "USD");
    setFormAmount("");
    setFormRecipient("");
    setFormCategory("PARTS_PURCHASE");
    setFormOrderNumber("");
    setFormDescription("");
    setFormOccurredAt(new Date().toISOString().slice(0, 10));
    setFeedback(null);
  };

  const livePreview = useMemo(() => {
    const num = parseFloat(formAmount);
    if (!Number.isFinite(num) || num <= 0) return null;
    if (formCurrency === "USD") {
      return {
        usd: num,
        crc: Math.round(num * rate),
      };
    }
    return {
      crc: Math.round(num),
      usd: Number((num / rate).toFixed(2)),
    };
  }, [formAmount, formCurrency, rate]);

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalMode || submitting) return;

    const num = parseFloat(formAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setFeedback({
        type: "error",
        msg: isEs ? "Ingresa un monto mayor a 0." : "Enter an amount greater than 0.",
      });
      return;
    }
    if (modalMode === "PROFIT_PAYOUT" && !formRecipient.trim()) {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Ingresa el nombre de la persona beneficiaria del retiro."
          : "Enter the payout recipient's name.",
      });
      return;
    }
    if (modalMode === "TRANSFER" && formAccountId === formToAccountId) {
      setFeedback({
        type: "error",
        msg: isEs
          ? "Selecciona una cuenta destino diferente a la cuenta origen."
          : "Select a destination account different from the source account.",
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/sys/cash-organization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryType: modalMode,
          accountId: formAccountId,
          toAccountId: modalMode === "TRANSFER" ? formToAccountId : null,
          currency: formCurrency,
          amount: num,
          recipientName: modalMode === "PROFIT_PAYOUT" ? formRecipient.trim() : null,
          category: modalMode === "EXPENSE" ? formCategory : null,
          orderNumber: modalMode === "EXPENSE" ? formOrderNumber.trim() || null : null,
          description: formDescription.trim() || null,
          occurredAt: formOccurredAt || new Date().toISOString().slice(0, 10),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setModalMode(null);
        setFeedback({
          type: "success",
          msg:
            modalMode === "PROFIT_PAYOUT"
              ? isEs
                ? "Retiro de ganancia registrado correctamente."
                : "Profit payout registered successfully."
              : modalMode === "TRANSFER"
              ? isEs
                ? "Transferencia entre cuentas registrada."
                : "Inter-account transfer recorded."
              : modalMode === "OPENING_BALANCE"
              ? isEs
                ? "Saldo inicial registrado en la cuenta."
                : "Opening balance recorded for account."
              : isEs
              ? "Movimiento de caja registrado correctamente."
              : "Cash movement recorded successfully.",
        });
        await loadData(true);
        onDataMutated?.();
      } else {
        setFeedback({
          type: "error",
          msg: data.error || (isEs ? "Error al guardar movimiento." : "Failed to save entry."),
        });
      }
    } catch (err) {
      console.error("Submit cash movement error:", err);
      setFeedback({
        type: "error",
        msg: isEs ? "Error de conexión al guardar." : "Network error while saving.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignRealCosts = async (ids: string[], targetAccount: CashAccountId) => {
    if (ids.length === 0 || assigningCosts) return;
    setAssigningCosts(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/sys/cash-organization", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          realCostIds: ids,
          sourceAccountId: targetAccount,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSelectedCostIds((prev) => prev.filter((id) => !ids.includes(id)));
        setFeedback({
          type: "success",
          msg: isEs
            ? `${ids.length} costo(s) asignado(s) a ${getAccountLabel(targetAccount)}.`
            : `${ids.length} cost(s) assigned to ${getAccountLabel(targetAccount)}.`,
        });
        await loadData(true);
        onDataMutated?.();
      } else {
        setFeedback({
          type: "error",
          msg: data.error || (isEs ? "No se pudo asignar la cuenta." : "Failed to assign account."),
        });
      }
    } catch (err) {
      console.error("Assign real cost account error:", err);
      setFeedback({
        type: "error",
        msg: isEs ? "Error de red al asignar cuenta." : "Network error assigning account.",
      });
    } finally {
      setAssigningCosts(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/sys/cash-organization?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (res.ok && data.success) {
        setDeleteTarget(null);
        setFeedback({
          type: "success",
          msg: isEs ? "Registro eliminado correctamente." : "Record deleted successfully.",
        });
        await loadData(true);
        onDataMutated?.();
      } else {
        setFeedback({
          type: "error",
          msg: data.error || (isEs ? "No se pudo eliminar." : "Failed to delete."),
        });
      }
    } catch (err) {
      console.error("Delete ledger error:", err);
      setFeedback({
        type: "error",
        msg: isEs ? "Error de red al eliminar." : "Network error deleting record.",
      });
    } finally {
      setDeleting(false);
    }
  };

  const filteredExpensesAndCosts = useMemo(() => {
    const manual = (payload?.expenses || []).map((e) => ({
      id: e.id,
      source: "MANUAL_EXPENSE" as const,
      accountId: e.accountId,
      title: e.description || (isEs ? "Gasto Operativo" : "Operating Expense"),
      subtitle: e.orderNumber
        ? `${isEs ? "Orden" : "Order"} #${e.orderNumber}`
        : e.category || null,
      amountCRC: e.amountCRC,
      amountUSD: e.amountUSD,
      currency: e.currency,
      amountOriginal: e.amountOriginal,
      occurredAt: e.occurredAt,
      registeredBy: e.registeredBy,
    }));
    const real = (payload?.assignedRealCosts || []).map((rc) => ({
      id: rc.id,
      source: "ORDER_REAL_COST" as const,
      accountId: rc.sourceAccountId as CashAccountId,
      title:
        rc.entryType === "SHIPPING_COST"
          ? `${isEs ? "Envío Real" : "Real Shipping"} — #${rc.orderNumber}`
          : `${isEs ? "Costo Repuestos" : "Parts Cost"} — #${rc.orderNumber}`,
      subtitle: rc.itemTitle || rc.supplierName || rc.notes || null,
      amountCRC: rc.amountCRC,
      amountUSD: rc.amountUSD,
      currency: rc.currency === "USD" ? ("USD" as const) : ("CRC" as const),
      amountOriginal: rc.amountOriginal,
      occurredAt: rc.paidAt,
      registeredBy: rc.registeredBy,
    }));
    const merged = [...manual, ...real].sort((a, b) =>
      b.occurredAt.localeCompare(a.occurredAt)
    );
    if (accountFilter === "ALL") return merged;
    return merged.filter((m) => m.accountId === accountFilter);
  }, [payload?.expenses, payload?.assignedRealCosts, accountFilter, isEs]);

  const filteredPayouts = useMemo(() => {
    const list = payload?.payouts || [];
    if (accountFilter === "ALL") return list;
    return list.filter((p) => p.accountId === accountFilter);
  }, [payload?.payouts, accountFilter]);

  if (loading && !payload) {
    return <CashOrganizationSkeleton />;
  }

  const totals = payload?.totals || {
    availableCashCRC: 0,
    availableCashUSD: 0,
    totalOrderInflowsCRC: 0,
    totalOrderInflowsUSD: 0,
    totalCostsAndExpensesCRC: 0,
    totalCostsAndExpensesUSD: 0,
    totalProfitPayoutsCRC: 0,
    totalProfitPayoutsUSD: 0,
    unassignedRealCostsCount: 0,
    unassignedRealCostsCRC: 0,
    cashInflowsUnbankedCRC: 0,
    cashInflowsUnbankedCount: 0,
  };

  const accounts = payload?.accounts || [];
  const unassignedRealCosts = payload?.unassignedRealCosts || [];
  const payoutsByRecipient = payload?.payoutsByRecipient || [];
  const transfers = payload?.transfers || [];
  const openingBalances = payload?.openingBalances || [];

  const getAccountIcon = (id: CashAccountId) => {
    if (id === "COLONES_BANK") return Landmark;
    if (id === "MERAKI_USA_BANK") return Building2;
    return CreditCard;
  };

  return (
    <div className="space-y-5 zxz-stage-enter">
      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center justify-between gap-2.5 border ${
            feedback.type === "success"
              ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
              : "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-bold opacity-75 hover:opacity-100 cursor-pointer"
          >
            {isEs ? "Cerrar" : "Dismiss"}
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-[#0F172A] flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#C02030]" />
              <span>{isEs ? "Organización de Caja" : "Cash Organization"}</span>
            </h1>
            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[#0F172A] text-white">
              STAFF *UN
            </span>
          </div>
          <p className="text-xs text-[#64748B] mt-0.5">
            {isEs
              ? `Control de saldos reales por cuenta (Banco Colones, Meraki USA y PayPal), asignación de costos/gastos y retiros de ganancias. T.C. referencia: ₡${rate.toFixed(2)}/$`
              : `Live cash balance tracking per account (Colones Bank, Meraki USA, PayPal), cost/expense allocation, and profit payouts. Ref FX: ₡${rate.toFixed(2)}/$`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageCash && (
            <button
              type="button"
              onClick={() => openModal("EXPENSE")}
              className="zxz-btn-secondary !min-h-[38px] !px-3 !text-xs"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>{isEs ? "+ Costo / Gasto" : "+ Cost / Expense"}</span>
            </button>
          )}
          {canManageCash && (
            <button
              type="button"
              onClick={() => openModal("TRANSFER")}
              className="zxz-btn-secondary !min-h-[38px] !px-3 !text-xs"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{isEs ? "Transferir" : "Transfer"}</span>
            </button>
          )}
          {canRegisterPayout && (
            <button
              type="button"
              onClick={() => openModal("PROFIT_PAYOUT")}
              className="zxz-btn-primary !min-h-[38px] !px-3.5 !text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isEs ? "Retiro de Ganancia" : "Profit Payout"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="zxz-btn-secondary !min-h-[38px] !px-3 !text-xs"
            title={isEs ? "Actualizar saldos" : "Refresh balances"}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Top 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <MetalicKpiCard
          icon={Wallet}
          label={isEs ? "Efectivo Total Disponible" : "Total Available Cash"}
          value={isUSD ? totals.availableCashUSD : totals.availableCashCRC}
          prefix={prefix}
          decimals={decimals}
          badgeText={isEs ? "3 Cuentas" : "3 Accounts"}
          badgeTone={totals.availableCashCRC >= 0 ? "positive" : "negative"}
          subtitle={
            isUSD
              ? `${isEs ? "Equivalente:" : "Equivalent:"} ${fmtCRC(totals.availableCashCRC)}`
              : `${isEs ? "Equivalente:" : "Equivalent:"} ${fmtUSD(totals.availableCashUSD)}`
          }
          accentLeft
        />

        <MetalicKpiCard
          icon={ArrowDownLeft}
          label={isEs ? "Ingresos Confirmados (Órdenes)" : "Confirmed Order Inflows"}
          value={isUSD ? totals.totalOrderInflowsUSD : totals.totalOrderInflowsCRC}
          prefix={prefix}
          decimals={decimals}
          badgeText={isEs ? "Entradas" : "Inflows"}
          badgeTone="info"
          subtitle={
            totals.cashInflowsUnbankedCount > 0
              ? isEs
                ? `+ ${fmtCRC(totals.cashInflowsUnbankedCRC)} en efectivo no bancarizado`
                : `+ ${fmtCRC(totals.cashInflowsUnbankedCRC)} unbanked cash inflows`
              : isEs
              ? "Pagos de órdenes ruteados a cuentas"
              : "Order payments routed to accounts"
          }
        />

        <MetalicKpiCard
          icon={Receipt}
          label={isEs ? "Costos y Gastos Descontados" : "Costs & Expenses Drawn"}
          value={
            isUSD ? totals.totalCostsAndExpensesUSD : totals.totalCostsAndExpensesCRC
          }
          prefix={prefix}
          decimals={decimals}
          badgeText={
            totals.unassignedRealCostsCount > 0
              ? `${totals.unassignedRealCostsCount} ${isEs ? "sin asignar" : "unassigned"}`
              : isEs
              ? "Al día"
              : "Assigned"
          }
          badgeTone={totals.unassignedRealCostsCount > 0 ? "warning" : "neutral"}
          subtitle={
            totals.unassignedRealCostsCount > 0
              ? isEs
                ? `Pendiente asignar: ${fmtCRC(totals.unassignedRealCostsCRC)}`
                : `Unassigned real costs: ${fmtCRC(totals.unassignedRealCostsCRC)}`
              : isEs
              ? "Repuestos, envíos y gastos operativos"
              : "Parts, shipping & operating expenses"
          }
        />

        <MetalicKpiCard
          icon={Users}
          label={isEs ? "Retiros de Ganancias (Payouts)" : "Profit Payouts"}
          value={isUSD ? totals.totalProfitPayoutsUSD : totals.totalProfitPayoutsCRC}
          prefix={prefix}
          decimals={decimals}
          badgeText={`${payload?.payouts.length || 0}`}
          badgeTone="neutral"
          subtitle={
            payoutsByRecipient.length > 0
              ? `${payoutsByRecipient.length} ${
                  isEs ? "beneficiario(s) registrados" : "recipient(s) recorded"
                }`
              : isEs
              ? "Sin retiros registrados aún"
              : "No payouts recorded yet"
          }
        />
      </div>

      {/* =====================================================================
          3 DEDICATED ACCOUNT SECTIONS (Colones Bank, Meraki USA Bank, PayPal)
         ===================================================================== */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0F172A]">
            {isEs
              ? "Resumen Detallado por Cuenta (3 Cuentas Corporativas)"
              : "Detailed Breakdown by Account (3 Corporate Accounts)"}
          </h2>
          {canManageCash && (
            <button
              type="button"
              onClick={() => openModal("OPENING_BALANCE")}
              className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
            >
              {isEs ? "+ Registrar Saldo Inicial" : "+ Set Opening Balance"}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {accounts.map((acc) => {
            const AccIcon = getAccountIcon(acc.id);
            const isExpanded = Boolean(expandedAccounts[acc.id]);
            const isNativeUSD = acc.nativeCurrency === "USD";
            const totalCostsOutCRC = acc.realCostsDrawnCRC + acc.expensesDrawnCRC;
            const totalCostsOutUSD = acc.realCostsDrawnUSD + acc.expensesDrawnUSD;
            const isNegative = acc.availableBalanceCRC < 0;

            return (
              <section
                key={acc.id}
                className="zxz-card overflow-hidden flex flex-col border-[#E2E8F0]"
              >
                {/* Account Header Strip */}
                <div className="p-4 sm:p-5 border-b border-[#E2E8F0] space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: acc.accentHex }}
                      >
                        <AccIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#0F172A] truncate">
                          {isEs ? acc.labelEs : acc.labelEn}
                        </h3>
                        <span className="text-[11px] text-[#64748B] block">
                          {isNativeUSD
                            ? isEs
                              ? "Cuenta en Dólares ($ USD)"
                              : "US Dollars Account ($ USD)"
                            : isEs
                            ? "Cuenta en Colones (₡ CRC)"
                            : "Costa Rican Colones Account (₡ CRC)"}
                        </span>
                      </div>
                    </div>

                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0] shrink-0">
                      {acc.nativeCurrency}
                    </span>
                  </div>

                  {/* Available Balance Primary Display */}
                  <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] block">
                      {isEs ? "Efectivo Disponible Actual" : "Current Available Cash"}
                    </span>
                    <div
                      className={`text-2xl font-bold font-mono tabular-nums tracking-tight mt-0.5 ${
                        isNegative ? "text-[#991B1B]" : "text-[#0F172A]"
                      }`}
                    >
                      {isNativeUSD
                        ? fmtUSD(acc.availableBalanceUSD)
                        : fmtCRC(acc.availableBalanceCRC)}
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-[#64748B] block mt-0.5">
                      {isNativeUSD
                        ? `≈ ${fmtCRC(acc.availableBalanceCRC)}`
                        : `≈ ${fmtUSD(acc.availableBalanceUSD)}`}
                    </span>
                  </div>

                  {/* Key Metrics 2x2 Grid */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-white border border-[#E2E8F0]">
                      <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                        {isEs ? "Ingresos Órdenes" : "Order Inflows"} ({acc.orderPaymentsCount})
                      </span>
                      <span className="font-mono font-bold text-[#065F46] tabular-nums block mt-0.5">
                        +{isNativeUSD ? fmtUSD(acc.orderInflowsUSD) : fmtCRC(acc.orderInflowsCRC)}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-white border border-[#E2E8F0]">
                      <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                        {isEs ? "Saldo Inicial / Dep." : "Opening / Dep."}
                      </span>
                      <span className="font-mono font-bold text-[#0F172A] tabular-nums block mt-0.5">
                        {isNativeUSD
                          ? fmtUSD(acc.openingBalanceUSD + acc.depositsUSD)
                          : fmtCRC(acc.openingBalanceCRC + acc.depositsCRC)}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-white border border-[#E2E8F0]">
                      <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                        {isEs ? "Costos y Gastos" : "Costs & Expenses"} (
                        {acc.realCostsCount + acc.expensesCount})
                      </span>
                      <span className="font-mono font-bold text-[#991B1B] tabular-nums block mt-0.5">
                        -{isNativeUSD ? fmtUSD(totalCostsOutUSD) : fmtCRC(totalCostsOutCRC)}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-white border border-[#E2E8F0]">
                      <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                        {isEs ? "Retiros Ganancia" : "Profit Payouts"} ({acc.profitPayoutsCount})
                      </span>
                      <span className="font-mono font-bold text-[#B45309] tabular-nums block mt-0.5">
                        -{isNativeUSD ? fmtUSD(acc.profitPayoutsUSD) : fmtCRC(acc.profitPayoutsCRC)}
                      </span>
                    </div>
                  </div>

                  {/* Inter-Account Transfers Net Line (shown if any transfers exist) */}
                  {(acc.transfersInCRC > 0 || acc.transfersOutCRC > 0) && (
                    <div className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] font-mono tabular-nums">
                      <span className="font-sans font-semibold">
                        {isEs ? "Transferencias:" : "Transfers:"}
                      </span>
                      <span>
                        +{isNativeUSD ? fmtUSD(acc.transfersInUSD) : fmtCRC(acc.transfersInCRC)} / -
                        {isNativeUSD ? fmtUSD(acc.transfersOutUSD) : fmtCRC(acc.transfersOutCRC)}
                      </span>
                    </div>
                  )}

                  {/* Per-Account Quick Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {canManageCash && (
                      <button
                        type="button"
                        onClick={() => openModal("EXPENSE", acc.id)}
                        className="zxz-btn-secondary !min-h-[34px] !px-2.5 !py-1 !text-[11px] flex-1"
                      >
                        <Receipt className="w-3 h-3" />
                        <span>{isEs ? "+ Gasto" : "+ Expense"}</span>
                      </button>
                    )}
                    {canRegisterPayout && (
                      <button
                        type="button"
                        onClick={() => openModal("PROFIT_PAYOUT", acc.id)}
                        className="zxz-btn-secondary !min-h-[34px] !px-2.5 !py-1 !text-[11px] flex-1"
                      >
                        <Coins className="w-3 h-3 text-[#C02030]" />
                        <span>{isEs ? "+ Retiro" : "+ Payout"}</span>
                      </button>
                    )}
                    {canManageCash && (
                      <button
                        type="button"
                        onClick={() => openModal("OPENING_BALANCE", acc.id)}
                        className="zxz-btn-secondary !min-h-[34px] !px-2.5 !py-1 !text-[11px]"
                        title={isEs ? "Registrar saldo inicial" : "Record opening balance"}
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isEs ? "Inicial" : "Opening"}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Collapsible Account Movements Ledger */}
                <button
                  type="button"
                  onClick={() =>
                    setExpandedAccounts((prev) => ({ ...prev, [acc.id]: !prev[acc.id] }))
                  }
                  className="w-full px-4 py-2.5 bg-[#F8FAFC] hover:bg-[#F1F5F9] flex items-center justify-between text-xs font-semibold text-[#334155] transition cursor-pointer"
                >
                  <span>
                    {isEs
                      ? `Movimientos de esta cuenta (${acc.movements.length})`
                      : `Account movements (${acc.movements.length})`}
                  </span>
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-[#64748B]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#64748B]" />
                  )}
                </button>

                {isExpanded && (
                  <div className="divide-y divide-[#E2E8F0] max-h-80 overflow-y-auto bg-white">
                    {acc.movements.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[#64748B]">
                        {isEs
                          ? "Aún no hay movimientos registrados en esta cuenta."
                          : "No movements recorded on this account yet."}
                      </div>
                    ) : (
                      acc.movements.map((mv) => (
                        <div
                          key={mv.id}
                          className="px-4 py-2.5 flex items-start justify-between gap-2.5 text-xs hover:bg-[#F8FAFC]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {mv.direction === "IN" ? (
                                <ArrowDownLeft className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                              ) : (
                                <ArrowUpRight className="w-3.5 h-3.5 text-[#C02030] shrink-0" />
                              )}
                              <span className="font-semibold text-[#0F172A] truncate">
                                {isEs ? mv.titleEs : mv.titleEn}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#64748B] pl-5 flex flex-wrap items-center gap-x-2">
                              <span className="font-mono">
                                {new Date(mv.occurredAt).toLocaleDateString(
                                  isEs ? "es-CR" : "en-US"
                                )}
                              </span>
                              {mv.subtitle && <span className="truncate">{mv.subtitle}</span>}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right font-mono tabular-nums">
                              <span
                                className={`font-bold block ${
                                  mv.direction === "IN" ? "text-[#065F46]" : "text-[#991B1B]"
                                }`}
                              >
                                {mv.direction === "IN" ? "+" : "-"}
                                {isNativeUSD ? fmtUSD(mv.amountUSD) : fmtCRC(mv.amountCRC)}
                              </span>
                              <span className="text-[10px] text-[#64748B]">
                                {isNativeUSD ? fmtCRC(mv.amountCRC) : fmtUSD(mv.amountUSD)}
                              </span>
                            </div>
                            {mv.deletableLedgerId &&
                              ((mv.kind === "PROFIT_PAYOUT" && canRegisterPayout) ||
                                (mv.kind !== "PROFIT_PAYOUT" && canManageCash)) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      id: mv.deletableLedgerId!,
                                      label: isEs ? mv.titleEs : mv.titleEn,
                                    })
                                  }
                                  className="w-7 h-7 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-red-100 flex items-center justify-center cursor-pointer"
                                  title={isEs ? "Eliminar movimiento" : "Delete movement"}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {/* =====================================================================
          SUB-NAVIGATION WORKSPACE (Costs & Expenses | Profit Payouts | Transfers)
         ===================================================================== */}
      <div className="zxz-card overflow-hidden">
        <div className="px-4 sm:px-5 pt-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveSubTab("COSTS")}
              className={`pb-3 text-xs font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === "COSTS"
                  ? "border-[#C02030] text-[#0F172A]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>{isEs ? "Costos y Gastos por Cuenta" : "Costs & Expenses by Account"}</span>
              {unassignedRealCosts.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                  {unassignedRealCosts.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab("PAYOUTS")}
              className={`pb-3 text-xs font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === "PAYOUTS"
                  ? "border-[#C02030] text-[#0F172A]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{isEs ? "Retiros de Ganancias" : "Profit Payouts"}</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0]">
                {payload?.payouts.length || 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab("TRANSFERS")}
              className={`pb-3 text-xs font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === "TRANSFERS"
                  ? "border-[#C02030] text-[#0F172A]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>
                {isEs ? "Transferencias y Saldos Iniciales" : "Transfers & Opening Balances"}
              </span>
            </button>
          </div>

          {activeSubTab !== "TRANSFERS" && (
            <div className="pb-2.5 sm:pb-2 w-full sm:w-56">
              <BackdoorSelect
                value={accountFilter}
                onChange={setAccountFilter}
                options={[
                  { value: "ALL", label: isEs ? "Todas las cuentas" : "All accounts" },
                  ...accountSelectOptions,
                ]}
              />
            </div>
          )}
        </div>

        {/* SUB-TAB 1: COSTS & EXPENSES BY ACCOUNT */}
        {activeSubTab === "COSTS" && (
          <div className="p-4 sm:p-5 space-y-5">
            {/* Unassigned Real Order Costs Queue */}
            {unassignedRealCosts.length > 0 && (
              <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-bold text-[#92400E] flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>
                        {isEs
                          ? `Costos Reales de Órdenes sin Cuenta Asignada (${unassignedRealCosts.length})`
                          : `Unassigned Order Real Costs (${unassignedRealCosts.length})`}
                      </span>
                    </h3>
                    <p className="text-[11px] text-[#92400E]/90 mt-0.5">
                      {isEs
                        ? "Selecciona de cuál cuenta bancaria o PayPal salió cada pago de repuesto/envío para descontarlo del saldo."
                        : "Choose which bank account or PayPal funded each parts/shipping cost to deduct it from the balance."}
                    </p>
                  </div>

                  {canManageCash && selectedCostIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <BackdoorSelect
                        value={bulkAssignAccount}
                        onChange={(v) => setBulkAssignAccount(v as CashAccountId)}
                        className="w-48"
                        options={accountSelectOptions}
                      />
                      <button
                        type="button"
                        disabled={assigningCosts}
                        onClick={() =>
                          handleAssignRealCosts(selectedCostIds, bulkAssignAccount)
                        }
                        className="zxz-btn-primary !min-h-[38px] !px-3 !text-xs"
                      >
                        {assigningCosts
                          ? isEs
                            ? "Asignando..."
                            : "Assigning..."
                          : isEs
                          ? `Asignar (${selectedCostIds.length})`
                          : `Assign (${selectedCostIds.length})`}
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {unassignedRealCosts.map((rc) => {
                    const checked = selectedCostIds.includes(rc.id);
                    return (
                      <div
                        key={rc.id}
                        className="p-3 rounded-xl bg-white border border-[#FDE68A] flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {canManageCash && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedCostIds((prev) =>
                                  checked ? prev.filter((id) => id !== rc.id) : [...prev, rc.id]
                                )
                              }
                              className="mt-0.5 text-[#0F172A] cursor-pointer shrink-0"
                            >
                              {checked ? (
                                <CheckSquare className="w-4 h-4 text-[#C02030]" />
                              ) : (
                                <Square className="w-4 h-4 text-[#94A3B8]" />
                              )}
                            </button>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-[#0F172A]">
                                #{rc.orderNumber}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#F1F5F9] text-[#334155]">
                                {rc.entryType === "SHIPPING_COST"
                                  ? isEs
                                    ? "ENVÍO"
                                    : "SHIPPING"
                                  : isEs
                                  ? "REPUESTO"
                                  : "PARTS"}
                              </span>
                              <span className="font-medium text-[#334155] truncate">
                                {rc.itemTitle || rc.supplierName || "—"}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono text-[#64748B]">
                              {new Date(rc.paidAt).toLocaleDateString(
                                isEs ? "es-CR" : "en-US"
                              )}{" "}
                              • {fmtCRC(rc.amountCRC)} ({fmtUSD(rc.amountUSD)})
                            </span>
                          </div>
                        </div>

                        {canManageCash && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {(["COLONES_BANK", "MERAKI_USA_BANK", "PAYPAL"] as CashAccountId[]).map(
                              (accId) => (
                                <button
                                  key={accId}
                                  type="button"
                                  disabled={assigningCosts}
                                  onClick={() => handleAssignRealCosts([rc.id], accId)}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#0F172A] hover:text-white hover:border-[#0F172A] text-[11px] font-semibold text-[#334155] transition cursor-pointer"
                                >
                                  {accId === "COLONES_BANK"
                                    ? isEs
                                      ? "Banco ₡"
                                      : "Colones ₡"
                                    : accId === "MERAKI_USA_BANK"
                                    ? "Meraki $"
                                    : "PayPal $"}
                                </button>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Assigned Costs & Manual Expenses Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-xs font-bold text-[#0F172A]">
                  {isEs
                    ? `Costos y Gastos Asignados a Cuentas (${filteredExpensesAndCosts.length})`
                    : `Costs & Expenses Drawn from Accounts (${filteredExpensesAndCosts.length})`}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  {isEs
                    ? "Incluye costos reales de piezas/envíos con cuenta asignada y gastos operativos manuales."
                    : "Includes real parts/shipping order costs linked to an account and manual operating expenses."}
                </p>
              </div>
              {canManageCash && (
                <button
                  type="button"
                  onClick={() => openModal("EXPENSE")}
                  className="zxz-btn-primary !min-h-[38px] !px-3.5 !text-xs w-full sm:w-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isEs ? "Registrar Gasto / Costo" : "Register Cost / Expense"}</span>
                </button>
              )}
            </div>

            {filteredExpensesAndCosts.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed border-[#CBD5E1] text-center text-xs text-[#64748B]">
                {isEs
                  ? "No hay costos o gastos asignados a las cuentas seleccionadas."
                  : "No costs or expenses assigned to the selected account(s)."}
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden bg-white">
                {filteredExpensesAndCosts.map((row) => (
                  <div
                    key={`${row.source}_${row.id}`}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs hover:bg-[#F8FAFC]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            row.source === "ORDER_REAL_COST"
                              ? "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]"
                              : "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
                          }`}
                        >
                          {row.source === "ORDER_REAL_COST"
                            ? isEs
                              ? "COSTO ORDEN"
                              : "ORDER COST"
                            : isEs
                            ? "GASTO CAJA"
                            : "EXPENSE"}
                        </span>
                        <span className="font-semibold text-[#0F172A]">{row.title}</span>
                      </div>
                      <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-2">
                        <span className="font-mono">
                          {new Date(row.occurredAt).toLocaleDateString(
                            isEs ? "es-CR" : "en-US"
                          )}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#0F172A] font-semibold">
                          {getAccountLabel(row.accountId)}
                        </span>
                        {row.subtitle && <span>• {row.subtitle}</span>}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-left sm:text-right font-mono tabular-nums">
                        <span className="font-bold text-[#991B1B] block">
                          -{fmtDisplay(row.amountCRC, row.amountUSD)}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          {row.currency === "USD"
                            ? `${fmtUSD(row.amountOriginal)} • ${fmtCRC(row.amountCRC)}`
                            : `${fmtCRC(row.amountOriginal)} • ${fmtUSD(row.amountUSD)}`}
                        </span>
                      </div>

                      {row.source === "MANUAL_EXPENSE" && canManageCash && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ id: row.id, label: row.title })
                          }
                          className="w-8 h-8 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-red-100 flex items-center justify-center cursor-pointer"
                          title={isEs ? "Eliminar gasto" : "Delete expense"}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 2: PROFIT PAYOUTS */}
        {activeSubTab === "PAYOUTS" && (
          <div className="p-4 sm:p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-xs font-bold text-[#0F172A]">
                  {isEs
                    ? "Distribución y Retiros de Ganancias"
                    : "Profit Payouts & Distributions"}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  {isEs
                    ? "Registra pagos de ganancias por persona/socio indicando monto (₡ o $), cuenta origen y fecha."
                    : "Record profit payouts per person/partner specifying amount (₡ or $), source account, and date."}
                </p>
              </div>
              {canRegisterPayout && (
                <button
                  type="button"
                  onClick={() => openModal("PROFIT_PAYOUT")}
                  className="zxz-btn-primary !min-h-[38px] !px-3.5 !text-xs w-full sm:w-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isEs ? "Registrar Retiro de Ganancia" : "Register Profit Payout"}</span>
                </button>
              )}
            </div>

            {/* Per-Recipient Summary Cards */}
            {payoutsByRecipient.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {payoutsByRecipient.map((rec) => (
                  <div
                    key={rec.recipientName}
                    className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A] truncate">
                        {rec.recipientName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white border border-[#E2E8F0] text-[#334155]">
                        {rec.count} {isEs ? "retiro(s)" : "payout(s)"}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums font-bold text-base text-[#0F172A]">
                      {fmtDisplay(rec.totalCRC, rec.totalUSD)}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#64748B] font-mono">
                      <span>
                        {isUSD ? fmtCRC(rec.totalCRC) : fmtUSD(rec.totalUSD)}
                      </span>
                      <span>
                        {isEs ? "Último:" : "Last:"}{" "}
                        {new Date(rec.lastPayoutAt).toLocaleDateString(
                          isEs ? "es-CR" : "en-US"
                        )}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Payouts Ledger */}
            {filteredPayouts.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed border-[#CBD5E1] text-center text-xs text-[#64748B]">
                {isEs
                  ? "No hay retiros de ganancias registrados todavía."
                  : "No profit payouts recorded yet."}
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden bg-white">
                {filteredPayouts.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs hover:bg-[#F8FAFC]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#0F172A]">
                          {p.recipientName || (isEs ? "Beneficiario" : "Recipient")}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0]">
                          {getAccountLabel(p.accountId)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Calendar className="w-3 h-3" />
                          {new Date(p.occurredAt).toLocaleDateString(
                            isEs ? "es-CR" : "en-US"
                          )}
                        </span>
                        {p.description && <span>• {p.description}</span>}
                        <span>• {p.registeredBy}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-left sm:text-right font-mono tabular-nums">
                        <span className="font-bold text-[#0F172A] block">
                          {p.currency === "USD"
                            ? fmtUSD(p.amountOriginal)
                            : fmtCRC(p.amountOriginal)}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          {p.currency === "USD"
                            ? `≈ ${fmtCRC(p.amountCRC)}`
                            : `≈ ${fmtUSD(p.amountUSD)}`}
                        </span>
                      </div>
                      {canRegisterPayout && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              id: p.id,
                              label: `${isEs ? "Retiro de" : "Payout to"} ${
                                p.recipientName || ""
                              }`,
                            })
                          }
                          className="w-8 h-8 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-red-100 flex items-center justify-center cursor-pointer"
                          title={isEs ? "Eliminar retiro" : "Delete payout"}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 3: TRANSFERS & OPENING BALANCES */}
        {activeSubTab === "TRANSFERS" && (
          <div className="p-4 sm:p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="text-xs font-bold text-[#0F172A]">
                  {isEs
                    ? "Transferencias entre Cuentas y Saldos Iniciales"
                    : "Inter-Account Transfers & Opening Balances"}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  {isEs
                    ? "Mueve fondos entre PayPal, Meraki USA y Banco Colones, o establece saldos iniciales."
                    : "Move funds between PayPal, Meraki USA, and Colones Bank, or record opening balances."}
                </p>
              </div>
              {canManageCash && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openModal("OPENING_BALANCE")}
                    className="zxz-btn-secondary !min-h-[38px] !px-3 !text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEs ? "Saldo Inicial" : "Opening Balance"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openModal("TRANSFER")}
                    className="zxz-btn-primary !min-h-[38px] !px-3.5 !text-xs"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>{isEs ? "Nueva Transferencia" : "New Transfer"}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Transfers List */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-[#0F172A]">
                  {isEs
                    ? `Transferencias Registradas (${transfers.length})`
                    : `Recorded Transfers (${transfers.length})`}
                </h4>
                {transfers.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-[#CBD5E1] text-center text-xs text-[#64748B]">
                    {isEs
                      ? "Aún no hay transferencias entre cuentas."
                      : "No inter-account transfers yet."}
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden bg-white">
                    {transfers.map((tr) => (
                      <div
                        key={tr.id}
                        className="p-3 flex items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#0F172A] block truncate">
                            {getAccountLabel(tr.accountId)} →{" "}
                            {getAccountLabel(tr.toAccountId)}
                          </span>
                          <span className="text-[11px] text-[#64748B] font-mono">
                            {new Date(tr.occurredAt).toLocaleDateString(
                              isEs ? "es-CR" : "en-US"
                            )}
                            {tr.description ? ` • ${tr.description}` : ""}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-[#0284C7] tabular-nums">
                            {tr.currency === "USD"
                              ? fmtUSD(tr.amountOriginal)
                              : fmtCRC(tr.amountOriginal)}
                          </span>
                          {canManageCash && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  id: tr.id,
                                  label: isEs ? "Transferencia entre cuentas" : "Account transfer",
                                })
                              }
                              className="w-7 h-7 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Opening Balances List */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-[#0F172A]">
                  {isEs
                    ? `Saldos Iniciales Registrados (${openingBalances.length})`
                    : `Recorded Opening Balances (${openingBalances.length})`}
                </h4>
                {openingBalances.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-[#CBD5E1] text-center text-xs text-[#64748B]">
                    {isEs
                      ? "No se han registrado saldos iniciales aún."
                      : "No opening balances recorded yet."}
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden bg-white">
                    {openingBalances.map((ob) => (
                      <div
                        key={ob.id}
                        className="p-3 flex items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#0F172A] block truncate">
                            {getAccountLabel(ob.accountId)}
                          </span>
                          <span className="text-[11px] text-[#64748B] font-mono">
                            {new Date(ob.occurredAt).toLocaleDateString(
                              isEs ? "es-CR" : "en-US"
                            )}
                            {ob.description ? ` • ${ob.description}` : ""}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-[#065F46] tabular-nums">
                            +
                            {ob.currency === "USD"
                              ? fmtUSD(ob.amountOriginal)
                              : fmtCRC(ob.amountOriginal)}
                          </span>
                          {canManageCash && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  id: ob.id,
                                  label: isEs ? "Saldo inicial" : "Opening balance",
                                })
                              }
                              className="w-7 h-7 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* =====================================================================
          MODAL: CREATE EXPENSE / PROFIT PAYOUT / TRANSFER / OPENING BALANCE
         ===================================================================== */}
      <BackdoorModal
        isOpen={Boolean(modalMode)}
        onClose={() => setModalMode(null)}
        title={
          modalMode === "PROFIT_PAYOUT"
            ? isEs
              ? "Registrar Retiro de Ganancia"
              : "Register Profit Payout"
            : modalMode === "TRANSFER"
            ? isEs
              ? "Transferencia entre Cuentas"
              : "Inter-Account Transfer"
            : modalMode === "OPENING_BALANCE"
            ? isEs
              ? "Registrar Saldo Inicial de Cuenta"
              : "Record Account Opening Balance"
            : isEs
            ? "Registrar Costo / Gasto en Cuenta"
            : "Register Cost / Expense on Account"
        }
        subtitle={
          modalMode === "PROFIT_PAYOUT"
            ? isEs
              ? "Especifica quién recibe el pago de ganancia, el monto en $ o ₡, la cuenta de salida y la fecha."
              : "Specify who receives the profit payout, amount in $ or ₡, source account, and date."
            : modalMode === "TRANSFER"
            ? isEs
              ? "Mueve fondos entre Cuenta Bancaria Colones, Meraki Bank USA y PayPal."
              : "Move funds between Colones Bank Account, Meraki Bank USA, and PayPal."
            : modalMode === "OPENING_BALANCE"
            ? isEs
              ? "Establece el saldo inicial disponible con el que arranca esta cuenta."
              : "Set the starting available cash balance for this account."
            : isEs
            ? "Registra un gasto operativo o costo de compra descontado directamente de una cuenta."
            : "Record an operating expense or purchase cost drawn directly from an account."
        }
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalMode(null)}
              className="zxz-btn-secondary w-full sm:w-auto"
            >
              {isEs ? "Cancelar" : "Cancel"}
            </button>
            <button
              type="submit"
              form="zxz-cash-ledger-form"
              disabled={submitting}
              className="zxz-btn-primary w-full sm:w-auto"
            >
              {submitting
                ? isEs
                  ? "Guardando..."
                  : "Saving..."
                : isEs
                ? "Guardar Registro"
                : "Save Record"}
            </button>
          </>
        }
      >
        <form id="zxz-cash-ledger-form" onSubmit={handleSubmitModal} className="space-y-4">
          {modalMode === "PROFIT_PAYOUT" && (
            <div>
              <label className="zxz-label">
                {isEs ? "Persona / Beneficiario del Retiro *" : "Payout Recipient Name *"}
              </label>
              <input
                type="text"
                required
                value={formRecipient}
                onChange={(e) => setFormRecipient(e.target.value)}
                placeholder={isEs ? "Ej. Santiago Sandoval" : "E.g. Santiago Sandoval"}
                className="zxz-input"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className={modalMode === "TRANSFER" ? "" : "sm:col-span-2"}>
              <label className="zxz-label">
                {modalMode === "TRANSFER"
                  ? isEs
                    ? "Cuenta Origen (Sale)"
                    : "From Account (Out)"
                  : modalMode === "OPENING_BALANCE"
                  ? isEs
                    ? "Cuenta Bancaria / PayPal"
                    : "Bank Account / PayPal"
                  : isEs
                  ? "Cuenta de la que se debita"
                  : "Account Drawn From"}
              </label>
              <BackdoorSelect
                value={formAccountId}
                onChange={(v) => {
                  const nextAcc = v as CashAccountId;
                  setFormAccountId(nextAcc);
                  setFormCurrency(nextAcc === "COLONES_BANK" ? "CRC" : "USD");
                }}
                options={accountSelectOptions}
              />
            </div>

            {modalMode === "TRANSFER" && (
              <div>
                <label className="zxz-label">
                  {isEs ? "Cuenta Destino (Entra)" : "To Account (In)"}
                </label>
                <BackdoorSelect
                  value={formToAccountId}
                  onChange={(v) => setFormToAccountId(v as CashAccountId)}
                  options={accountSelectOptions}
                />
              </div>
            )}

            <div>
              <label className="zxz-label">{isEs ? "Moneda *" : "Currency *"}</label>
              <div className="grid grid-cols-2 gap-1.5 h-10 p-1 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1]">
                <button
                  type="button"
                  onClick={() => setFormCurrency("CRC")}
                  className={`rounded-lg text-xs font-bold transition cursor-pointer ${
                    formCurrency === "CRC"
                      ? "bg-[#0F172A] text-white"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  ₡ CRC
                </button>
                <button
                  type="button"
                  onClick={() => setFormCurrency("USD")}
                  className={`rounded-lg text-xs font-bold transition cursor-pointer ${
                    formCurrency === "USD"
                      ? "bg-[#0F172A] text-white"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  $ USD
                </button>
              </div>
            </div>

            <div>
              <label className="zxz-label">
                {isEs
                  ? `Monto (${formCurrency === "USD" ? "$ USD" : "₡ CRC"}) *`
                  : `Amount (${formCurrency === "USD" ? "$ USD" : "₡ CRC"}) *`}
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder={formCurrency === "USD" ? "0.00" : "0"}
                className="zxz-input font-mono"
              />
            </div>

            <div>
              <label className="zxz-label">{isEs ? "Fecha *" : "Date *"}</label>
              <input
                type="date"
                required
                value={formOccurredAt}
                onChange={(e) => setFormOccurredAt(e.target.value)}
                className="zxz-input font-mono"
              />
            </div>

            {modalMode === "EXPENSE" && (
              <div>
                <label className="zxz-label">{isEs ? "Categoría" : "Category"}</label>
                <BackdoorSelect
                  value={formCategory}
                  onChange={setFormCategory}
                  options={[
                    { value: "PARTS_PURCHASE", label: isEs ? "Compra de Repuestos" : "Parts Purchase" },
                    { value: "SHIPPING_FREIGHT", label: isEs ? "Envío / Casillero" : "Shipping / Freight" },
                    { value: "WORKSHOP_SUPPLIES", label: isEs ? "Insumos de Taller" : "Workshop Supplies" },
                    { value: "SERVICES_TOOLS", label: isEs ? "Servicios / Herramientas" : "Services / Tools" },
                    { value: "OTHER_EXPENSE", label: isEs ? "Otro Gasto Operativo" : "Other Operating Expense" },
                  ]}
                />
              </div>
            )}
          </div>

          {livePreview && (
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="font-sans text-[#64748B]">
                {isEs ? "Conversión en tiempo real:" : "Live conversion:"}
              </span>
              <span className="font-bold text-[#0F172A]">
                {fmtCRC(livePreview.crc)} • {fmtUSD(livePreview.usd)}
              </span>
            </div>
          )}

          {modalMode === "EXPENSE" && (
            <div>
              <label className="zxz-label">
                {isEs ? "# Orden relacionada (opcional)" : "Related Order # (optional)"}
              </label>
              <input
                type="text"
                value={formOrderNumber}
                onChange={(e) => setFormOrderNumber(e.target.value)}
                placeholder="Ej. ZXZ-245719"
                className="zxz-input font-mono"
              />
            </div>
          )}

          <div>
            <label className="zxz-label">
              {isEs ? "Descripción / Notas" : "Description / Notes"}
            </label>
            <input
              type="text"
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder={
                modalMode === "PROFIT_PAYOUT"
                  ? isEs
                    ? "Ej. Retiro mensual de utilidades"
                    : "E.g. Monthly profit distribution"
                  : modalMode === "TRANSFER"
                  ? isEs
                    ? "Ej. Retiro PayPal a Meraki USA"
                    : "E.g. PayPal withdrawal to Meraki USA"
                  : isEs
                  ? "Detalle o comprobante de referencia"
                  : "Details or reference number"
              }
              className="zxz-input"
            />
          </div>
        </form>
      </BackdoorModal>

      {/* Delete Confirmation Dialog */}
      <BackdoorConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        variant="danger"
        title={isEs ? "Eliminar Registro de Caja" : "Delete Cash Record"}
        description={
          isEs
            ? `¿Confirmas eliminar "${deleteTarget?.label}"? Los saldos de las cuentas se recalcularán automáticamente.`
            : `Confirm deleting "${deleteTarget?.label}"? Account balances will be recalculated automatically.`
        }
        confirmLabel={isEs ? "Sí, Eliminar" : "Yes, Delete"}
        cancelLabel={isEs ? "Cancelar" : "Cancel"}
      />
    </div>
  );
}
