import { COMPANY_CONFIG } from "@/config/company";
import { formatCRC, formatUSD, convertCRCToUSD } from "@/lib/i18n";
import { trimDocSku } from "@/lib/utils";
import {
  extractSplitPayment,
  isRemaining30Confirmed,
  extractLastPayment,
  isLastPaymentFinalConfirmed,
} from "@/lib/splitPayment";
import {
  computeOrderInstallationSummary,
  resolveEffectiveLastPaymentAmounts,
  resolveOrderDiscountCRC,
  formatOrderDiscountLabel,
} from "@/lib/orderFinancials";
export { resolveOrderDiscountCRC, formatOrderDiscountLabel };

export interface ReceiptItem {
  id?: string;
  sku?: string;
  slug?: string;
  title?: string;
  name?: string;
  nameEs?: string;
  nameEn?: string;
  quantity?: number;
  priceCRC?: number;
  price?: number;
  unitPriceCRC?: number;
  installationPriceCRC?: number;
  withInstallation?: boolean;
  freeInstallation?: boolean;
  supplierLeadDaysMin?: number | null;
  supplierLeadDaysMax?: number | null;
  originalUnitPriceCRC?: number | null;
  discountType?: string | null;
  discountValue?: number | null;
  itemDiscountCRC?: number | null;
  selectedParameters?: Array<{ name: string; value: string }>;
}

export interface ProformaConfig {
  deliveryEstimate?: string | null;
  customConditions?: string | null;
  updatedAt?: string | null;
  lastSentAt?: string | null;
  lastSentTo?: string | null;
}

export interface ElectronicInvoiceData {
  companyName: string;
  idType: string;
  idNumber: string;
  email: string;
  phone: string;
  economicActivity?: string | null;
  details?: string | null;
}

export interface ReceiptOrderData {
  id: string;
  orderNumber: string;
  status: string;
  createdAt: string | Date;
  customerName?: string | null;
  customerPhone?: string | null;
  guestEmail?: string | null;
  shippingAddress?: string | null;
  serviceType?: string;
  notes?: string | null;
  paidCurrency?: string | null;
  totalCRC: number;
  partsSubtotalCRC: number;
  laborSubtotalCRC: number;
  shippingCostCRC?: number;
  installationCostCRC?: number;
  pickupCostCRC?: number;
  discountType?: string;
  discountValue?: number;
  discountReason?: string | null;
  discountCRC?: number;
  taxCRC?: number;
  requiresElectronicInvoice?: boolean;
  electronicInvoiceJson?: string | Record<string, any> | null;
  paymentProofUrl?: string | null;
  servicePaymentProofUrl?: string | null;
  installationPaymentProofUrl?: string | null;
  isInstallationPaymentConfirmed?: boolean;
  items?: ReceiptItem[];
  itemsJson?: string;
  serviceDocumentsJson?: string | Record<string, any> | null;
  user?: {
    email?: string | null;
    displayName?: string | null;
    phoneNumber?: string | null;
  } | null;
}

export type ReceiptPaymentType =
  | "PROFORMA"
  | "ORDER"
  | "REMAINING_30"
  | "LAST_PAYMENT_FINAL"
  | "INSTALLATION"
  | "SERVICE"
  | "COMPLETE";

export interface ReceiptCompanyInfo {
  legalName?: string | null;
  cedulaJuridica?: string | null;
  phone?: string | null;
  addressEs?: string | null;
  addressEn?: string | null;
  googleMapsLink?: string | null;
}

export interface GenerateReceiptOptions {
  isEmail?: boolean;
  receiptType?: ReceiptPaymentType;
  sellRate?: number;
  companyInfo?: ReceiptCompanyInfo;
}

/**
 * Checks whether an order is eligible for a Pre-Purchase / Proforma receipt.
 * Available in COTIZACION and all subsequent active states (everything except CANCELLED).
 */
export function canGenerateProformaReceipt(order: ReceiptOrderData): boolean {
  const s = String(order?.status || "").toUpperCase();
  return Boolean(s) && s !== "CANCELLED";
}

/**
 * Safely extracts Factura Electrónica (Hacienda CR) data from an order.
 */
export function extractElectronicInvoice(
  order: { requiresElectronicInvoice?: boolean; electronicInvoiceJson?: string | Record<string, any> | null } | null | undefined
): ElectronicInvoiceData | null {
  if (!order?.requiresElectronicInvoice || !order.electronicInvoiceJson) return null;
  try {
    const parsed =
      typeof order.electronicInvoiceJson === "string"
        ? JSON.parse(order.electronicInvoiceJson)
        : order.electronicInvoiceJson;
    if (!parsed || typeof parsed !== "object") return null;
    const companyName = String(parsed.companyName || "").trim();
    const idNumber = String(parsed.idNumber || "").trim();
    if (!companyName && !idNumber) return null;
    return {
      companyName,
      idType: String(parsed.idType || "JURIDICA").trim().toUpperCase(),
      idNumber,
      email: String(parsed.email || "").trim(),
      phone: String(parsed.phone || "").trim(),
      economicActivity: parsed.economicActivity ? String(parsed.economicActivity).trim() : null,
      details: parsed.details ? String(parsed.details).trim() : null,
    };
  } catch {
    return null;
  }
}

/**
 * Computes the 13% VAT breakdown already included in Costa Rica final prices.
 */
export function computeIncludedVatBreakdown(totalCRC: number): { netCRC: number; vatCRC: number } {
  const safeTotal = Math.max(0, Math.round(Number(totalCRC) || 0));
  const netCRC = Math.round(safeTotal / 1.13);
  const vatCRC = Math.max(0, safeTotal - netCRC);
  return { netCRC, vatCRC };
}

/**
 * Extracts editable proforma metadata (delivery estimate, custom conditions, send history)
 * persisted inside Order.serviceDocumentsJson.proforma.
 */
export function extractProformaConfig(order: ReceiptOrderData | { serviceDocumentsJson?: string | Record<string, any> | null }): ProformaConfig {
  if (!order?.serviceDocumentsJson) return {};
  try {
    const parsed =
      typeof order.serviceDocumentsJson === "string"
        ? JSON.parse(order.serviceDocumentsJson)
        : order.serviceDocumentsJson;
    if (parsed?.proforma && typeof parsed.proforma === "object") {
      return {
        deliveryEstimate: typeof parsed.proforma.deliveryEstimate === "string" ? parsed.proforma.deliveryEstimate : null,
        customConditions: typeof parsed.proforma.customConditions === "string" ? parsed.proforma.customConditions : null,
        updatedAt: typeof parsed.proforma.updatedAt === "string" ? parsed.proforma.updatedAt : null,
        lastSentAt: typeof parsed.proforma.lastSentAt === "string" ? parsed.proforma.lastSentAt : null,
        lastSentTo: typeof parsed.proforma.lastSentTo === "string" ? parsed.proforma.lastSentTo : null,
      };
    }
  } catch {}
  return {};
}

/**
 * Resolves the delivery estimate for a Pre-Purchase / Proforma receipt.
 * Uses staff custom date/window if set, otherwise auto-computes from item lead times (default 7 - 21 days).
 */
export function resolveDeliveryEstimateLabel(order: ReceiptOrderData, lang: "es" | "en" = "es"): string {
  const isEs = lang === "es";
  const cfg = extractProformaConfig(order);
  if (cfg.deliveryEstimate && cfg.deliveryEstimate.trim().length > 0) {
    return cfg.deliveryEstimate.trim();
  }

  const items = extractReceiptItems(order);
  let minDays: number | null = null;
  let maxDays: number | null = null;
  for (const it of items) {
    const dMin = Number(it.supplierLeadDaysMin);
    const dMax = Number(it.supplierLeadDaysMax);
    if (Number.isFinite(dMin) && dMin > 0) {
      minDays = minDays === null ? dMin : Math.max(minDays, dMin);
    }
    if (Number.isFinite(dMax) && dMax > 0) {
      maxDays = maxDays === null ? dMax : Math.max(maxDays, dMax);
    }
  }

  if (minDays !== null && maxDays !== null && maxDays >= minDays) {
    return isEs ? `${minDays} a ${maxDays} días` : `${minDays} to ${maxDays} days`;
  }
  return isEs ? "7 a 21 días" : "7 to 21 days";
}

/**
 * Returns a clean status label for the Pre-Purchase / Proforma receipt badge.
 */
export function getProformaStatusLabel(order: ReceiptOrderData, lang: "es" | "en" = "es"): string {
  const isEs = lang === "es";
  const s = String(order?.status || "").toUpperCase();
  if (s === "COTIZACION") {
    return isEs ? "Cotización Formal • Pre-Compra" : "Formal Quotation • Pre-Purchase";
  }
  if (s === "PENDING" || s === "PAYMENT_CONFIRMATION") {
    return isEs ? "Comprobante Previo • Pago en Revisión" : "Pre-Purchase Receipt • Payment Review";
  }
  if (s === "PAYMENT_REJECTED") {
    return isEs ? "Comprobante Previo • Pago Pendiente" : "Pre-Purchase Receipt • Payment Pending";
  }
  return isEs ? "Comprobante Previo & Condiciones" : "Pre-Purchase Receipt & Terms";
}

/**
 * Escapes HTML special characters for safe embedding of staff custom notes/conditions.
 */
function escapeReceiptHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates a clean, structured plain-text summary of the Pre-Purchase / Proforma receipt
 * ready to copy & paste into WhatsApp, email, or client chat.
 */
export function generateProformaTextSummary(
  order: ReceiptOrderData,
  lang: "es" | "en" = "es",
  sellRate: number = 455.21,
  shareUrl?: string
): string {
  const isEs = lang === "es";
  const splitPayment = extractSplitPayment(order);
  const proformaCfg = extractProformaConfig(order);
  const facturaData = extractElectronicInvoice(order);
  const deliveryEstimate = resolveDeliveryEstimateLabel(order, lang);
  const orderDiscountCRC = resolveOrderDiscountCRC(order);
  const orderDiscountLabel = formatOrderDiscountLabel(order, lang);
  const grossPartsDisplayCRC =
    order.partsSubtotalCRC && order.partsSubtotalCRC > 0
      ? order.partsSubtotalCRC
      : order.totalCRC + orderDiscountCRC;
  const items = extractReceiptItems(order);
  const currency = String(order.paidCurrency || "CRC").toUpperCase() === "USD" ? "USD" : "CRC";
  const fmt = (crc: number) =>
    currency === "USD"
      ? `${formatUSD(convertCRCToUSD(crc, sellRate))} (${formatCRC(crc)})`
      : `${formatCRC(crc)} (≈ ${formatUSD(convertCRCToUSD(crc, sellRate))})`;

  const customerName =
    order.customerName || order.user?.displayName || (isEs ? "Cliente" : "Customer");
  const deliveryMode = getServiceTypeLabel(order.serviceType, lang);

  let vehicleStr = "";
  if (order.serviceDocumentsJson) {
    try {
      const d =
        typeof order.serviceDocumentsJson === "string"
          ? JSON.parse(order.serviceDocumentsJson)
          : order.serviceDocumentsJson;
      if (d?.vehicle) {
        vehicleStr = `${d.vehicle.make || ""} ${d.vehicle.model || ""} ${d.vehicle.year || ""}`.trim();
      }
    } catch {}
  }

  const lines: string[] = [];
  lines.push(
    isEs
      ? `ZXZ MODS COSTA RICA — COMPROBANTE PREVIO DE COMPRA / COTIZACIÓN FORMAL`
      : `ZXZ MODS COSTA RICA — PRE-PURCHASE RECEIPT / FORMAL QUOTATION`
  );
  lines.push(`${isEs ? "Orden / Cotización" : "Order / Quote"}: #${order.orderNumber}`);
  lines.push(`${isEs ? "Cliente" : "Customer"}: ${customerName}`);
  if (vehicleStr) lines.push(`${isEs ? "Vehículo" : "Vehicle"}: ${vehicleStr}`);
  lines.push(`${isEs ? "Modalidad" : "Delivery Mode"}: ${deliveryMode}`);
  lines.push("");

  lines.push(isEs ? "DETALLE DE ARTÍCULOS:" : "ITEMS BREAKDOWN:");
  if (items.length > 0) {
    items.forEach((it, idx) => {
      const name = isEs
        ? it.nameEs || it.title || it.name || it.nameEn || `Artículo ${idx + 1}`
        : it.nameEn || it.title || it.name || it.nameEs || `Item ${idx + 1}`;
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitCost = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
      lines.push(`• ${qty}x ${name} — ${formatCRC(unitCost * qty)}`);
    });
  } else {
    lines.push(isEs ? "• Artículos incluidos según cotización." : "• Items included per quotation.");
  }

  lines.push("");
  lines.push(isEs ? "RESUMEN FINANCIERO:" : "FINANCIAL SUMMARY:");
  if (orderDiscountCRC > 0) {
    lines.push(`${isEs ? "Subtotal de Partes" : "Parts Subtotal"}: ${formatCRC(grossPartsDisplayCRC)}`);
    lines.push(`${orderDiscountLabel}: -${formatCRC(orderDiscountCRC)}`);
  }
  const totalCRC = splitPayment ? splitPayment.totalOrderCRC : order.totalCRC;
  const resolvedLp = resolveEffectiveLastPaymentAmounts(order);
  const lastPayment = resolvedLp?.lp || null;
  if (facturaData) {
    const { netCRC, vatCRC } = computeIncludedVatBreakdown(resolvedLp ? resolvedLp.grandTotalCRC : totalCRC);
    lines.push(`${isEs ? "Subtotal Neto (sin IVA)" : "Net Subtotal (excl. VAT)"}: ${formatCRC(netCRC)}`);
    lines.push(`${isEs ? "IVA (13% incluido)" : "VAT (13% included)"}: ${formatCRC(vatCRC)}`);
  }
  lines.push(`${isEs ? "Total (100%, IVA incluido)" : "Total (100%, VAT included)"}: ${fmt(resolvedLp ? resolvedLp.grandTotalCRC : totalCRC)}`);
  if (resolvedLp && lastPayment) {
    const lpInstall = resolvedLp.installSummary;
    lines.push(`${isEs ? "Plan de Pago" : "Payment Plan"}: Last Payment (${isEs ? "Pago Final al Terminar Instalación" : "Final Payment Upon Completion"})`);
    lines.push(`  • ${isEs ? "Instalación Total y Horas Estimadas" : "Total Installation & Est. Hours"}: ${formatCRC(lpInstall.installationPriceCRC)} • ${isEs ? lpInstall.formattedHoursEs : lpInstall.formattedHoursEn}`);
    if (lpInstall.includedInstallationValueCRC > 0) {
      lines.push(`    (${isEs ? `Incluye ${formatCRC(lpInstall.includedInstallationValueCRC)} en combos/productos • Adicional en saldo final: ${formatCRC(lpInstall.extraPayableInstallationCRC)}` : `Includes ${formatCRC(lpInstall.includedInstallationValueCRC)} in combos/items • Additional in final balance: ${formatCRC(lpInstall.extraPayableInstallationCRC)}`})`);
    }
    lines.push(`  • ${isEs ? "Pago Inicial Acordado" : "Agreed Initial Payment"}: ${fmt(resolvedLp.initialAmountCRC)}`);
    lines.push(`  • ${isEs ? "Saldo Final Consolidado (partes + instalación + servicios)" : "Consolidated Final Balance (parts + installation + services)"}: ${fmt(resolvedLp.finalBalanceCRC)}`);
    lines.push(
      isEs
        ? "  • Cláusula de Retención: Si el saldo final no es cancelado al concluir la instalación e inspección, el vehículo permanecerá retenido en custodia por ZxZ Mods hasta la cancelación total."
        : "  • Retention Clause: If the final balance is not paid upon completion & inspection, the vehicle will be impounded/retained by ZxZ Mods until full payment is received."
    );
  } else if (splitPayment) {
    lines.push(`${isEs ? "Plan de Pago" : "Payment Plan"}: ${isEs ? "Adelanto 70% / Saldo 30%" : "70% Deposit / 30% Balance"}`);
    lines.push(`  • ${isEs ? "Adelanto (70%)" : "Deposit (70%)"}: ${fmt(splitPayment.initial70AmountCRC)}`);
    lines.push(`  • ${isEs ? "Saldo Restante (30%)" : "Remaining Balance (30%)"}: ${fmt(splitPayment.remaining30AmountCRC)}`);
  } else {
    lines.push(`${isEs ? "Plan de Pago" : "Payment Plan"}: ${isEs ? "Pago Único 100%" : "Single 100% Payment"}`);
  }

  if (facturaData) {
    lines.push("");
    lines.push(isEs ? "FACTURA ELECTRÓNICA (HACIENDA CR):" : "ELECTRONIC INVOICE (HACIENDA CR):");
    lines.push(`• ${isEs ? "Razón Social / Nombre" : "Legal Name"}: ${facturaData.companyName}`);
    lines.push(`• ${isEs ? "Identificación" : "Tax ID"} (${facturaData.idType}): ${facturaData.idNumber}`);
    if (facturaData.email) lines.push(`• ${isEs ? "Correo Facturación" : "Billing Email"}: ${facturaData.email}`);
    if (facturaData.phone) lines.push(`• ${isEs ? "Teléfono" : "Phone"}: ${facturaData.phone}`);
    if (facturaData.economicActivity) {
      lines.push(`• ${isEs ? "Actividad Económica" : "Economic Activity"}: ${facturaData.economicActivity}`);
    }
    if (facturaData.details) {
      lines.push(`• ${isEs ? "Notas" : "Notes"}: ${facturaData.details}`);
    }
  }

  lines.push("");
  lines.push(isEs ? "ENTREGA, GARANTÍAS Y CONDICIONES:" : "DELIVERY, WARRANTIES & CONDITIONS:");
  lines.push(
    isEs
      ? `• Tiempo / Fecha Estimada de Entrega: ${deliveryEstimate}. Si el tiempo de entrega excede los 28 días, se emitirá un descuento compensatorio.`
      : `• Estimated Delivery Time / Date: ${deliveryEstimate}. If delivery time exceeds 28 days, a compensatory discount will be issued.`
  );
  lines.push(
    isEs
      ? "• Garantía de Productos: 1 año contra defectos de fabricación."
      : "• Product Warranty: 1 year against manufacturing defects."
  );
  lines.push(
    isEs
      ? "• Garantía de Instalación: 3 meses en mano de obra e instalación realizada en ZxZ Mods."
      : "• Installation Warranty: 3 months on labor and installation performed by ZxZ Mods."
  );
  lines.push(
    isEs
      ? "• Condiciones Generales: Cotización válida por 5 días hábiles. IVA (13%) incluido. Pedidos especiales de importación no son reembolsables una vez ordenados al proveedor."
      : "• General Terms: Quotation valid for 5 business days. 13% VAT included. Special import orders are non-refundable once ordered from the supplier."
  );
  if (proformaCfg.customConditions && proformaCfg.customConditions.trim()) {
    lines.push(
      `${isEs ? "• Condiciones Adicionales" : "• Additional Conditions"}: ${proformaCfg.customConditions.trim()}`
    );
  }

  if (shareUrl) {
    lines.push("");
    lines.push(`${isEs ? "Ver / Descargar comprobante formal" : "View / Download formal receipt"}: ${shareUrl}`);
  }

  lines.push("");
  lines.push(`ZxZ Mods Costa Rica • ventas@zxzmods.com • ${COMPANY_CONFIG.contact.phone}`);
  return lines.join("\n");
}

/**
 * Checks whether the remaining 30% split payment has been confirmed.
 */
export function isRemaining30PaymentConfirmed(order: ReceiptOrderData): boolean {
  return isRemaining30Confirmed(order);
}

/**
 * Checks whether the primary order payment is confirmed.
 */
export function isOrderPaymentConfirmed(order: ReceiptOrderData): boolean {
  const s = String(order.status || "").toUpperCase();
  const unconfirmed = ["COTIZACION", "PENDING", "PAYMENT_CONFIRMATION", "PAYMENT_REJECTED", "CANCELLED"];
  return !unconfirmed.includes(s);
}

/**
 * Checks whether installation payment is confirmed.
 */
export function isInstallationPaymentConfirmed(order: ReceiptOrderData): boolean {
  if (order.isInstallationPaymentConfirmed) return true;
  if (order.serviceDocumentsJson) {
    try {
      const d = typeof order.serviceDocumentsJson === "string" ? JSON.parse(order.serviceDocumentsJson) : order.serviceDocumentsJson;
      if (d?.installationPaymentConfirmed) return true;
    } catch {}
  }
  return false;
}

/**
 * Checks whether logistics/transport service payment is confirmed.
 */
export function isServicePaymentConfirmed(order: ReceiptOrderData): boolean {
  if (order.serviceDocumentsJson) {
    try {
      const d = typeof order.serviceDocumentsJson === "string" ? JSON.parse(order.serviceDocumentsJson) : order.serviceDocumentsJson;
      if (d?.servicePaymentConfirmed) return true;
    } catch {}
  }
  return false;
}

/**
 * Checks whether at least one payment has been officially confirmed.
 */
export function hasAnyConfirmedPayment(order: ReceiptOrderData): boolean {
  return (
    isOrderPaymentConfirmed(order) ||
    isRemaining30PaymentConfirmed(order) ||
    isLastPaymentFinalConfirmed(order) ||
    isInstallationPaymentConfirmed(order) ||
    isServicePaymentConfirmed(order)
  );
}

/**
 * Extracts and normalizes order items safely from array or JSON string.
 */
export function extractReceiptItems(order: ReceiptOrderData): ReceiptItem[] {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items;
  }
  if (order.itemsJson) {
    try {
      const parsed = typeof order.itemsJson === "string" ? JSON.parse(order.itemsJson) : order.itemsJson;
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return [];
}

/**
 * Formats delivery/service mode into friendly bilingual label.
 */
export function getServiceTypeLabel(serviceType?: string, lang: "es" | "en" = "es"): string {
  const isEs = lang === "es";
  switch (String(serviceType || "").toUpperCase()) {
    case "STORE_PICKUP":
      return isEs ? "Retiro en Taller (Santa Ana, Pozos)" : "Workshop Pickup (Santa Ana, Pozos)";
    case "HOME_SERVICE":
      return isEs ? "Instalación / Servicio a Domicilio" : "Home Installation / Mobile Service";
    case "UTV_PICKUP":
      return isEs ? "Recogida y Entrega de UTV en Plataforma" : "UTV Flatbed Pickup & Delivery";
    case "SHIPPING":
      return isEs ? "Envío Nacional por Encomienda" : "National Courier Shipping";
    default:
      return isEs ? "Atención en Taller ZxZ Mods" : "ZxZ Mods Workshop Service";
  }
}

/**
 * Generates an Amazon-style, minimalist, compact, low-attention formal receipt HTML.
 * Used for both email dispatch and printable browser view.
 */
export function generateReceiptHtml(
  order: ReceiptOrderData,
  lang: "es" | "en" = "es",
  options: GenerateReceiptOptions = {}
): string {
  const isEs = lang === "es";
  const isEmail = options.isEmail === true;
  const requestedType = options.receiptType || "ORDER";
  const isProforma = requestedType === "PROFORMA";

  const companyLegalName = (options.companyInfo?.legalName || COMPANY_CONFIG.legalName || "").trim();
  const companyCedula = (options.companyInfo?.cedulaJuridica ?? COMPANY_CONFIG.cedulaJuridica ?? "").trim();
  const companyPhone = (options.companyInfo?.phone || COMPANY_CONFIG.contact.phone || "").trim();
  const companyAddressEs = (options.companyInfo?.addressEs || COMPANY_CONFIG.location.addressEs || "").trim();
  const companyAddressEn = (options.companyInfo?.addressEn || COMPANY_CONFIG.location.addressEn || "").trim();
  const companyMapsLink = (options.companyInfo?.googleMapsLink || COMPANY_CONFIG.location.googleMapsLink || "").trim();

  const orderPaid = isOrderPaymentConfirmed(order);
  const remaining30Paid = isRemaining30PaymentConfirmed(order);
  const resolvedLastPayment = resolveEffectiveLastPaymentAmounts(order);
  const lastPayment = resolvedLastPayment?.lp || null;
  const lastPaymentFinalPaid = isLastPaymentFinalConfirmed(order);
  const installPaid = isInstallationPaymentConfirmed(order);
  const servicePaid = isServicePaymentConfirmed(order);
  const splitPayment = extractSplitPayment(order);
  const proformaCfg = extractProformaConfig(order);
  const facturaData = extractElectronicInvoice(order);
  const deliveryEstimate = resolveDeliveryEstimateLabel(order, lang);
  const orderDiscountCRC = resolveOrderDiscountCRC(order);
  const orderDiscountLabel = formatOrderDiscountLabel(order, lang);
  const grossPartsDisplayCRC =
    order.partsSubtotalCRC && order.partsSubtotalCRC > 0
      ? order.partsSubtotalCRC
      : order.totalCRC + orderDiscountCRC;

  // If no payment confirmed at all AND not requesting a PROFORMA receipt, return the unconfirmed state notice
  if (!isProforma && !hasAnyConfirmedPayment(order)) {
    return `
<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${isEs ? "Comprobante Pendiente" : "Receipt Pending"} #${order.orderNumber} - ZxZ Mods</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: ${isEmail ? "#f4f5f7" : "#ffffff"}; margin: 0; padding: 20px; color: #111827; }
    .unconfirmed-card { max-width: 520px; margin: 40px auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 32px 24px; text-align: center; }
    .badge { font-size: 11px; font-weight: 700; color: #b45309; background: #fef3c7; border: 1px solid #fde68a; padding: 3px 10px; border-radius: 999px; text-transform: uppercase; display: inline-block; margin-bottom: 12px; }
    h2 { font-size: 16px; margin: 0 0 8px 0; color: #111827; }
    p { font-size: 12px; color: #6b7280; line-height: 1.5; margin: 0 0 16px 0; }
  </style>
</head>
<body>
  <div class="unconfirmed-card">
    <span class="badge">${isEs ? "Pendiente de Validación" : "Pending Verification"}</span>
    <h2>${isEs ? "Comprobante Oficial No Disponible" : "Official Receipt Not Available Yet"}</h2>
    <p>${isEs 
      ? "El comprobante oficial de pago se generará y enviará automáticamente una vez que el taller valide y confirme la acreditación de tus fondos." 
      : "The official payment receipt will be generated and dispatched automatically once our workshop verifies and confirms your wire transfer funds."}</p>
    <div style="font-size: 11px; font-family: monospace; color: #9ca3af;">Orden: #${order.orderNumber}</div>
  </div>
</body>
</html>
    `.trim();
  }

  // Determine effective receipt type
  let effectiveType: ReceiptPaymentType = requestedType;
  if (requestedType === "ORDER" && !orderPaid && (installPaid || servicePaid)) {
    effectiveType = installPaid ? "INSTALLATION" : "SERVICE";
  }

  const currency = String(order.paidCurrency || "CRC").toUpperCase() === "USD" ? "USD" : "CRC";
  const sellRate = options.sellRate && options.sellRate > 300 ? options.sellRate : 455.21;

  const formatPrice = (crcAmount: number) => {
    if (currency === "USD") {
      return formatUSD(convertCRCToUSD(crcAmount, sellRate));
    }
    return formatCRC(crcAmount);
  };

  const secondaryPrice = (crcAmount: number) => {
    if (currency === "USD") {
      return formatCRC(crcAmount);
    }
    return `≈ ${formatUSD(convertCRCToUSD(crcAmount, sellRate))}`;
  };

  const dateStr = new Date(order.createdAt).toLocaleDateString(isEs ? "es-CR" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const customerName =
    order.customerName ||
    order.user?.displayName ||
    (isEs ? "Cliente Estimado" : "Valued Customer");
  const customerEmail = order.guestEmail || order.user?.email || "N/A";
  const customerPhone = order.customerPhone || order.user?.phoneNumber || "N/A";
  const deliveryMode = getServiceTypeLabel(order.serviceType, lang);

  // Extract vehicle if stored in service documents
  let vehicleStr = "";
  let docsData: any = {};
  if (order.serviceDocumentsJson) {
    try {
      docsData =
        typeof order.serviceDocumentsJson === "string"
          ? JSON.parse(order.serviceDocumentsJson)
          : order.serviceDocumentsJson;
      if (docsData?.vehicle) {
        vehicleStr = `${docsData.vehicle.make || ""} ${docsData.vehicle.model || ""} ${docsData.vehicle.year || ""}`.trim();
      }
    } catch {}
  }

  // Configure receipt title & items based on effectiveType
  let receiptTitle = "";
  let paymentStatusLabel = "";
  let itemsRowsHtml = "";
  let summaryRowsHtml = "";
  let totalAmountCRC = 0;

  const items = extractReceiptItems(order);

  if (effectiveType === "PROFORMA") {
    receiptTitle = isEs
      ? "COMPROBANTE PREVIO DE COMPRA / COTIZACIÓN FORMAL"
      : "PRE-PURCHASE RECEIPT / FORMAL QUOTATION";
    paymentStatusLabel = getProformaStatusLabel(order, lang);
    const fullTotalCRC = splitPayment ? splitPayment.totalOrderCRC : order.totalCRC;
    totalAmountCRC = fullTotalCRC;

    itemsRowsHtml = items.length > 0 ? items.map((it, idx) => {
      const itemName = isEs ? it.nameEs || it.title || it.name || it.nameEn || "Artículo" : it.nameEn || it.title || it.name || it.nameEs || "Item";
      const rawSku = it.sku || it.slug || (it.id ? String(it.id).slice(0, 10) : `ITM-${idx + 1}`);
      const itemSku = trimDocSku(rawSku, 22);
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitCost = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
      const lineSubtotal = unitCost * qty;
      const paramsText = Array.isArray(it.selectedParameters) && it.selectedParameters.length > 0
        ? it.selectedParameters.map((p) => `${p.name}: ${p.value}`).join(" | ")
        : "";

      return `
        <tr>
          <td>
            <div class="item-name">${itemName}</div>
            <div class="item-sku">SKU: ${itemSku}${paramsText ? ` • ${paramsText}` : ""}</div>
            ${it.freeInstallation ? `<span class="item-badge">${isEs ? "Instalación Incluida" : "Installation Included"}</span>` : ""}
          </td>
          <td style="text-align: center; font-weight: 600;">${qty}</td>
          <td style="text-align: right; font-family: monospace;">${formatPrice(unitCost)}</td>
          <td style="text-align: right; font-weight: 700;">${formatPrice(lineSubtotal)}</td>
        </tr>
      `;
    }).join("") : `
      <tr>
        <td colspan="4" style="text-align: center; color: #9ca3af; padding: 14px;">
          ${isEs ? "Artículos incluidos según cotización." : "Items included per quotation."}
        </td>
      </tr>
    `;

    summaryRowsHtml = `
      <div class="summary-row">
        <span>${isEs ? "Subtotal de Partes:" : "Parts Subtotal:"}</span>
        <span>${formatPrice(grossPartsDisplayCRC)}</span>
      </div>
      ${resolvedLastPayment && resolvedLastPayment.extraPayableInstallationCRC > 0 ? `
        <div class="summary-row">
          <span>${isEs ? "Instalación Adicional:" : "Additional Installation:"}</span>
          <span>${formatPrice(resolvedLastPayment.extraPayableInstallationCRC)}</span>
        </div>
      ` : (order.laborSubtotalCRC || 0) > 0 ? `
        <div class="summary-row">
          <span>${isEs ? "Mano de Obra / Instalación:" : "Labor / Installation:"}</span>
          <span>${formatPrice(order.laborSubtotalCRC)}</span>
        </div>
      ` : ""}
      ${(order.shippingCostCRC || 0) > 0 ? `
        <div class="summary-row">
          <span>${isEs ? "Logística / Envío:" : "Logistics / Shipping:"}</span>
          <span>${formatPrice(order.shippingCostCRC || 0)}</span>
        </div>
      ` : ""}
      ${(order.pickupCostCRC || 0) > 0 ? `
        <div class="summary-row">
          <span>${isEs ? "Transporte UTV:" : "UTV Transport:"}</span>
          <span>${formatPrice(order.pickupCostCRC || 0)}</span>
        </div>
      ` : ""}
      ${orderDiscountCRC > 0 ? `
        <div class="summary-row" style="color: #059669; font-weight: 600;">
          <span>${orderDiscountLabel}:</span>
          <span>-${formatPrice(orderDiscountCRC)}</span>
        </div>
      ` : ""}
      <div class="summary-row total">
        <span>${isEs ? "TOTAL COTIZADO (100%):" : "QUOTED TOTAL (100%):"}</span>
        <span>${formatPrice(resolvedLastPayment ? resolvedLastPayment.grandTotalCRC : fullTotalCRC)}</span>
      </div>
      <div class="secondary-total">${secondaryPrice(resolvedLastPayment ? resolvedLastPayment.grandTotalCRC : fullTotalCRC)}</div>
      ${resolvedLastPayment && lastPayment ? (() => {
        const lpInstall = resolvedLastPayment.installSummary;
        return `
        <div style="margin-top: 8px; padding: 7px 9px; border-radius: 6px; background: #eff6ff; border: 1px solid #bfdbfe; color: #0f172a; font-size: 10px; line-height: 1.45;">
          <div style="font-weight: 800; text-transform: uppercase; font-size: 9px; letter-spacing: 0.03em; color: #1e3a8a; margin-bottom: 3px;">
            ${isEs ? "Modalidad Seleccionada: Last Payment (Pago Final)" : "Selected Payment Plan: Last Payment (Final Balance)"}
          </div>
          <div style="display:flex; justify-content:space-between; font-weight: 700; color: #334155; margin-bottom: 2px;">
            <span>${isEs ? "Instalación Total y Horas Estimadas:" : "Total Installation & Est. Hours:"}</span>
            <span>${formatPrice(lpInstall.installationPriceCRC)} (${isEs ? lpInstall.formattedHoursEs : lpInstall.formattedHoursEn})</span>
          </div>
          ${lpInstall.includedInstallationValueCRC > 0 ? `
          <div style="font-size: 9px; color: #475569; text-align: right; margin-bottom: 3px;">
            ${isEs
              ? `Incluye ${formatPrice(lpInstall.includedInstallationValueCRC)} en combos/productos • Adicional: ${formatPrice(lpInstall.extraPayableInstallationCRC)}`
              : `Includes ${formatPrice(lpInstall.includedInstallationValueCRC)} in combos/items • Additional: ${formatPrice(lpInstall.extraPayableInstallationCRC)}`}
          </div>
          ` : ""}
          <div style="display:flex; justify-content:space-between; font-weight: 700; color: #065f46;">
            <span>${isEs ? "Pago Inicial Acordado:" : "Agreed Initial Payment:"}</span>
            <span>${formatPrice(resolvedLastPayment.initialAmountCRC)}</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-weight: 800; color: #1e3a8a; margin-top: 2px;">
            <span>${isEs ? "Saldo Final Consolidado:" : "Consolidated Final Balance:"}</span>
            <span>${formatPrice(resolvedLastPayment.finalBalanceCRC)}</span>
          </div>
          <div style="margin-top: 4px; font-size: 9px; color: #991b1b; font-weight: 600;">
            ${isEs
              ? "Se cancela al terminar la instalación e inspección (incluye partes restantes, instalación y servicios). En caso de no pago, el vehículo permanecerá retenido por la empresa hasta cancelar."
              : "Paid upon completion of installation & inspection (includes remaining parts, installation & services). Vehicle remains retained/impounded by the company until full payment."}
          </div>
        </div>
      `;
      })() : splitPayment ? `
        <div style="margin-top: 8px; padding: 7px 9px; border-radius: 6px; background: #f8fafc; border: 1px solid #cbd5e1; color: #0f172a; font-size: 10px; line-height: 1.45;">
          <div style="font-weight: 800; text-transform: uppercase; font-size: 9px; letter-spacing: 0.03em; color: #1e3a8a; margin-bottom: 3px;">
            ${isEs ? "Modalidad Seleccionada: Plan 70% / 30%" : "Selected Payment Plan: 70% / 30% Split"}
          </div>
          <div style="display:flex; justify-content:space-between; font-weight: 700;">
            <span>${isEs ? "Adelanto Inicial (70%):" : "Initial Deposit (70%):"}</span>
            <span>${formatPrice(splitPayment.initial70AmountCRC)}</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-weight: 700; margin-top: 2px;">
            <span>${isEs ? "Saldo Restante (30%):" : "Remaining Balance (30%):"}</span>
            <span>${formatPrice(splitPayment.remaining30AmountCRC)}</span>
          </div>
        </div>
      ` : `
        <div style="margin-top: 6px; font-size: 9.5px; color: #4b5563; text-align: right;">
          ${isEs ? "Modalidad de pago: Pago único 100% (IVA incluido)" : "Payment plan: Single 100% payment (VAT included)"}
        </div>
      `}
    `;
  } else if (effectiveType === "INSTALLATION") {
    receiptTitle = isEs ? "COMPROBANTE DE INSTALACIÓN & MANO DE OBRA" : "LABOR & INSTALLATION RECEIPT";
    paymentStatusLabel = isEs ? "Pago de Mano de Obra Confirmado" : "Labor & Installation Payment Confirmed";

    const baseLabor = docsData.installationPaymentLaborCRC || order.installationCostCRC || order.laborSubtotalCRC || 0;
    const ivaCost = docsData.installationPaymentIvaCRC !== undefined ? docsData.installationPaymentIvaCRC : Math.round(baseLabor * 0.13);
    totalAmountCRC = docsData.installationPaymentPaidAmountCRC || (baseLabor + ivaCost);

    itemsRowsHtml = `
      <tr>
        <td>
          <div class="item-name">${isEs ? "Servicio Técnico Especializado - Instalación & Montaje" : "Specialized Technical Installation & Labor"}</div>
          <div class="item-sku">SKU: INST-SRV • ${isEs ? "Garantía de Taller: 60 días" : "Workshop Warranty: 60 days"}</div>
          ${vehicleStr ? `<div class="brand-subtitle">${isEs ? "Vehículo:" : "Vehicle:"} ${vehicleStr}</div>` : ""}
        </td>
        <td style="text-align: center; font-weight: 600;">1</td>
        <td style="text-align: right; font-family: monospace;">${formatPrice(baseLabor)}</td>
        <td style="text-align: right; font-weight: 700;">${formatPrice(baseLabor)}</td>
      </tr>
    `;

    summaryRowsHtml = `
      <div class="summary-row">
        <span>${isEs ? "Mano de Obra Neta:" : "Net Labor Cost:"}</span>
        <span>${formatPrice(baseLabor)}</span>
      </div>
      <div class="summary-row">
        <span>${isEs ? "IVA (13%):" : "VAT (13%):"}</span>
        <span>${formatPrice(ivaCost)}</span>
      </div>
      <div class="summary-row total">
        <span>${isEs ? "TOTAL INSTALACIÓN:" : "TOTAL INSTALLATION:"}</span>
        <span>${formatPrice(totalAmountCRC)}</span>
      </div>
      <div class="secondary-total">${secondaryPrice(totalAmountCRC)}</div>
    `;
  } else if (effectiveType === "SERVICE") {
    receiptTitle = isEs ? "COMPROBANTE DE SERVICIO DE TRANSPORTE" : "TRANSPORT & LOGISTICS RECEIPT";
    paymentStatusLabel = isEs ? "Pago de Servicio Confirmado" : "Transport Service Payment Confirmed";
    totalAmountCRC = order.shippingCostCRC || order.pickupCostCRC || 0;

    itemsRowsHtml = `
      <tr>
        <td>
          <div class="item-name">${deliveryMode}</div>
          <div class="item-sku">SKU: LOG-SRV • ${isEs ? "Logística Oficial ZxZ" : "Official ZxZ Logistics"}</div>
          ${order.shippingAddress ? `<div class="brand-subtitle">${order.shippingAddress}</div>` : ""}
        </td>
        <td style="text-align: center; font-weight: 600;">1</td>
        <td style="text-align: right; font-family: monospace;">${formatPrice(totalAmountCRC)}</td>
        <td style="text-align: right; font-weight: 700;">${formatPrice(totalAmountCRC)}</td>
      </tr>
    `;

    summaryRowsHtml = `
      <div class="summary-row total">
        <span>${isEs ? "TOTAL SERVICIO LOGÍSTICA:" : "TOTAL LOGISTICS SERVICE:"}</span>
        <span>${formatPrice(totalAmountCRC)}</span>
      </div>
      <div class="secondary-total">${secondaryPrice(totalAmountCRC)}</div>
    `;
  } else if (effectiveType === "LAST_PAYMENT_FINAL" && lastPayment) {
    receiptTitle = isEs
      ? "COMPROBANTE OFICIAL DE PAGO FINAL CONSOLIDADO (100% CANCELADO)"
      : "OFFICIAL CONSOLIDATED FINAL PAYMENT RECEIPT (100% PAID)";
    paymentStatusLabel = isEs
      ? "Last Payment Final Confirmado • Cancelado 100%"
      : "Last Payment Final Confirmed • Paid in Full (100%)";
    totalAmountCRC = lastPayment.finalBalanceCRC;

    itemsRowsHtml = items.length > 0 ? items.map((it, idx) => {
      const itemName = isEs ? it.nameEs || it.title || it.name || it.nameEn || "Artículo" : it.nameEn || it.title || it.name || it.nameEs || "Item";
      const rawSku = it.sku || it.slug || (it.id ? String(it.id).slice(0, 10) : `ITM-${idx + 1}`);
      const itemSku = trimDocSku(rawSku, 22);
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitCost = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
      const origUnit = Number(it.originalUnitPriceCRC || 0);
      const itemDisc = Number(it.itemDiscountCRC || 0);
      const lineSubtotal = unitCost * qty;
      return `
        <tr>
          <td>
            <div class="item-name">${itemName}</div>
            <div class="item-sku">SKU: ${itemSku}${itemDisc > 0 ? ` • <span style="color:#059669;font-weight:700;">${isEs ? "Desc." : "Disc."} -${formatPrice(itemDisc)}</span>` : ""}</div>
          </td>
          <td style="text-align: center; font-weight: 600;">${qty}</td>
          <td style="text-align: right; font-family: monospace;">${origUnit > unitCost ? `<div style="text-decoration:line-through;color:#9ca3af;font-size:9px;">${formatPrice(origUnit)}</div>` : ""}${formatPrice(unitCost)}</td>
          <td style="text-align: right; font-weight: 700;">${formatPrice(lineSubtotal)}</td>
        </tr>
      `;
    }).join("") : "";

    summaryRowsHtml = `
      <div class="summary-row">
        <span>${isEs ? "Total Consolidado (Partes + Instal. + Servicios):" : "Consolidated Total (Parts + Install + Services):"}</span>
        <span>${formatPrice(lastPayment.grandTotalCRC)}</span>
      </div>
      ${lastPayment.initialAmountCRC > 0 ? `
        <div class="summary-row" style="color: #059669; font-weight: 600;">
          <span>${isEs ? "Pago Inicial Previo:" : "Prior Initial Payment:"}</span>
          <span>-${formatPrice(lastPayment.initialAmountCRC)}</span>
        </div>
      ` : ""}
      <div class="summary-row total">
        <span>${isEs ? "PAGO FINAL CONFIRMADO:" : "FINAL PAYMENT CONFIRMED:"}</span>
        <span>${formatPrice(lastPayment.finalBalanceCRC)}</span>
      </div>
      <div class="secondary-total">${secondaryPrice(lastPayment.finalBalanceCRC)}</div>
      <div style="margin-top: 8px; padding: 6px 8px; border-radius: 6px; background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-size: 10px; font-weight: 700; text-align: center;">
        ✓ ${isEs ? "ACUERDO LAST PAYMENT 100% CANCELADO — Saldo pendiente: ₡0" : "LAST PAYMENT AGREEMENT 100% PAID IN FULL — Remaining balance: ₡0"}
      </div>
    `;
  } else if (effectiveType === "REMAINING_30" && splitPayment) {
    receiptTitle = isEs
      ? "COMPROBANTE OFICIAL DE SALDO FINAL (30% — CANCELADO 100%)"
      : "OFFICIAL FINAL 30% BALANCE RECEIPT (100% PAID)";
    paymentStatusLabel = isEs
      ? "Saldo 30% Confirmado • Pedido Cancelado 100%"
      : "30% Balance Confirmed • Paid in Full (100%)";
    totalAmountCRC = splitPayment.remaining30AmountCRC;

    itemsRowsHtml = items.length > 0 ? items.map((it, idx) => {
      const itemName = isEs ? it.nameEs || it.title || it.name || it.nameEn || "Artículo" : it.nameEn || it.title || it.name || it.nameEs || "Item";
      const rawSku = it.sku || it.slug || (it.id ? String(it.id).slice(0, 10) : `ITM-${idx + 1}`);
      const itemSku = trimDocSku(rawSku, 22);
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitCost = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
      const lineSubtotal = unitCost * qty;
      return `
        <tr>
          <td>
            <div class="item-name">${itemName}</div>
            <div class="item-sku">SKU: ${itemSku}</div>
          </td>
          <td style="text-align: center; font-weight: 600;">${qty}</td>
          <td style="text-align: right; font-family: monospace;">${formatPrice(unitCost)}</td>
          <td style="text-align: right; font-weight: 700;">${formatPrice(lineSubtotal)}</td>
        </tr>
      `;
    }).join("") : `
      <tr>
        <td colspan="4" style="text-align: center; color: #9ca3af; padding: 14px;">
          ${isEs ? "Artículos de la orden confirmados." : "Confirmed order items."}
        </td>
      </tr>
    `;

    summaryRowsHtml = `
      <div class="summary-row">
        <span>${isEs ? "Total del Pedido (100%):" : "Full Order Total (100%):"}</span>
        <span>${formatPrice(splitPayment.totalOrderCRC)}</span>
      </div>
      <div class="summary-row" style="color: #059669; font-weight: 600;">
        <span>${isEs ? "Adelanto Previo (70% Confirmado):" : "Prior Deposit (70% Confirmed):"}</span>
        <span>-${formatPrice(splitPayment.initial70AmountCRC)}</span>
      </div>
      <div class="summary-row total">
        <span>${isEs ? "SALDO 30% PAGADO:" : "30% BALANCE PAID:"}</span>
        <span>${formatPrice(splitPayment.remaining30AmountCRC)}</span>
      </div>
      <div class="secondary-total">${secondaryPrice(splitPayment.remaining30AmountCRC)}</div>
      <div style="margin-top: 8px; padding: 6px 8px; border-radius: 6px; background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-size: 10px; font-weight: 700; text-align: center;">
        ✓ ${isEs ? "PEDIDO 100% CANCELADO — Saldo pendiente: ₡0" : "ORDER 100% PAID IN FULL — Remaining balance: ₡0"}
      </div>
    `;
  } else if (effectiveType === "COMPLETE") {
    receiptTitle = isEs ? "COMPROBANTE OFICIAL DE PAGO CONSOLIDADO" : "OFFICIAL CONSOLIDATED PAYMENT RECEIPT";
    paymentStatusLabel = isEs ? "Pagos Registrados y Confirmados" : "Payments Verified & Confirmed";
    totalAmountCRC = order.totalCRC;

    // Render all parts
    const partsRows = items.map((it, idx) => {
      const itemName = isEs ? it.nameEs || it.title || it.name || it.nameEn || "Artículo" : it.nameEn || it.title || it.name || it.nameEs || "Item";
      const rawSku = it.sku || it.slug || (it.id ? String(it.id).slice(0, 10) : `ITM-${idx + 1}`);
      const itemSku = trimDocSku(rawSku, 22);
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitCost = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
      const lineSubtotal = unitCost * qty;
      return `
        <tr>
          <td>
            <div class="item-name">${itemName}</div>
            <div class="item-sku">SKU: ${itemSku}</div>
          </td>
          <td style="text-align: center; font-weight: 600;">${qty}</td>
          <td style="text-align: right; font-family: monospace;">${formatPrice(unitCost)}</td>
          <td style="text-align: right; font-weight: 700;">${formatPrice(lineSubtotal)}</td>
        </tr>
      `;
    }).join("");

    // Add labor line if installed & confirmed
    const installRow = installPaid && (order.installationCostCRC || order.laborSubtotalCRC) ? `
      <tr style="background:#fcfcfc;">
        <td>
          <div class="item-name">${isEs ? "Mano de Obra de Instalación (Confirmado)" : "Installation Labor (Confirmed)"}</div>
          <div class="item-sku">SKU: INST-SRV</div>
        </td>
        <td style="text-align: center; font-weight: 600;">1</td>
        <td style="text-align: right; font-family: monospace;">${formatPrice(order.installationCostCRC || order.laborSubtotalCRC || 0)}</td>
        <td style="text-align: right; font-weight: 700;">${formatPrice(order.installationCostCRC || order.laborSubtotalCRC || 0)}</td>
      </tr>
    ` : "";

    itemsRowsHtml = partsRows + installRow;

    const consolidatedPaidPartsCRC = splitPayment
      ? remaining30Paid
        ? splitPayment.totalOrderCRC
        : splitPayment.initial70AmountCRC
      : order.totalCRC;

    summaryRowsHtml = `
      <div class="summary-row">
        <span>${isEs ? "Partes / Repuestos:" : "Parts Subtotal:"}</span>
        <span>${formatPrice(order.partsSubtotalCRC || order.totalCRC)}</span>
      </div>
      ${(order.laborSubtotalCRC || 0) > 0 ? `
        <div class="summary-row">
          <span>${isEs ? "Mano de Obra:" : "Labor Subtotal:"}</span>
          <span>${formatPrice(order.laborSubtotalCRC)}</span>
        </div>
      ` : ""}
      ${(order.shippingCostCRC || 0) > 0 ? `
        <div class="summary-row">
          <span>${isEs ? "Logística / Envío:" : "Shipping:"}</span>
          <span>${formatPrice(order.shippingCostCRC || 0)}</span>
        </div>
      ` : ""}
      ${orderDiscountCRC > 0 ? `
        <div class="summary-row" style="color: #059669; font-weight: 600;">
          <span>${orderDiscountLabel}:</span>
          <span>-${formatPrice(orderDiscountCRC)}</span>
        </div>
      ` : ""}
      ${splitPayment ? `
        <div class="summary-row" style="color: #065f46; font-weight: 600;">
          <span>${isEs ? "Pago #1 (Adelanto 70%):" : "Payment #1 (70% Deposit):"}</span>
          <span>${formatPrice(splitPayment.initial70AmountCRC)}</span>
        </div>
        <div class="summary-row" style="color: ${remaining30Paid ? "#065f46" : "#b45309"}; font-weight: 600;">
          <span>${isEs ? (remaining30Paid ? "Pago #2 (Saldo 30% Confirmado):" : "Saldo 30% Pendiente:") : (remaining30Paid ? "Payment #2 (30% Confirmed):" : "30% Balance Pending:")}</span>
          <span>${formatPrice(splitPayment.remaining30AmountCRC)}</span>
        </div>
      ` : ""}
      <div class="summary-row total">
        <span>${isEs ? "TOTAL PAGADO:" : "TOTAL PAID:"}</span>
        <span>${formatPrice(consolidatedPaidPartsCRC)}</span>
      </div>
      <div class="secondary-total">${secondaryPrice(consolidatedPaidPartsCRC)}</div>
    `;
  } else {
    // Default ORDER payment receipt
    const fullPartsNetCRC = Math.max(0, grossPartsDisplayCRC - orderDiscountCRC);
    if (lastPayment) {
      receiptTitle = isEs
        ? "COMPROBANTE OFICIAL DE PAGO INICIAL (LAST PAYMENT)"
        : "OFFICIAL INITIAL PAYMENT RECEIPT (LAST PAYMENT)";
      paymentStatusLabel = isEs
        ? "Pago Inicial Confirmado • Plan Last Payment"
        : "Initial Payment Confirmed • Last Payment Plan";
      totalAmountCRC = lastPayment.initialAmountCRC;
    } else if (splitPayment) {
      receiptTitle = isEs
        ? "COMPROBANTE OFICIAL DE ADELANTO (70%)"
        : "OFFICIAL 70% DEPOSIT RECEIPT";
      paymentStatusLabel = isEs
        ? "Adelanto 70% Confirmado • Plan 70/30"
        : "70% Deposit Confirmed • 70/30 Plan";
      totalAmountCRC = splitPayment.initial70AmountCRC;
    } else {
      receiptTitle = isEs ? "COMPROBANTE OFICIAL DE COMPRA" : "OFFICIAL PURCHASE RECEIPT";
      paymentStatusLabel = isEs ? "Pago de Productos Confirmado" : "Products Payment Confirmed";
      totalAmountCRC = fullPartsNetCRC;
    }

    itemsRowsHtml = items.length > 0 ? items.map((it, idx) => {
      const itemName = isEs ? it.nameEs || it.title || it.name || it.nameEn || "Artículo" : it.nameEn || it.title || it.name || it.nameEs || "Item";
      const rawSku = it.sku || it.slug || (it.id ? String(it.id).slice(0, 10) : `ITM-${idx + 1}`);
      const itemSku = trimDocSku(rawSku, 22);
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitCost = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
      const lineSubtotal = unitCost * qty;
      const paramsText = Array.isArray(it.selectedParameters) && it.selectedParameters.length > 0
        ? it.selectedParameters.map((p) => `${p.name}: ${p.value}`).join(" | ")
        : "";

      return `
        <tr>
          <td>
            <div class="item-name">${itemName}</div>
            <div class="item-sku">SKU: ${itemSku}${paramsText ? ` • ${paramsText}` : ""}</div>
            ${it.freeInstallation ? `<span class="item-badge">${isEs ? "Instalación Incluida" : "Installation Included"}</span>` : ""}
          </td>
          <td style="text-align: center; font-weight: 600;">${qty}</td>
          <td style="text-align: right; font-family: monospace;">${formatPrice(unitCost)}</td>
          <td style="text-align: right; font-weight: 700;">${formatPrice(lineSubtotal)}</td>
        </tr>
      `;
    }).join("") : `
      <tr>
        <td colspan="4" style="text-align: center; color: #9ca3af; padding: 14px;">
          ${isEs ? "Artículos de la orden confirmados." : "Confirmed order items."}
        </td>
      </tr>
    `;

    summaryRowsHtml = lastPayment
      ? `
      <div class="summary-row">
        <span>${isEs ? "Total Consolidado (Partes + Instal. + Servicios):" : "Consolidated Total (Parts + Install + Services):"}</span>
        <span>${formatPrice(lastPayment.grandTotalCRC)}</span>
      </div>
      <div class="summary-row total">
        <span>${isEs ? "PAGO INICIAL CONFIRMADO:" : "INITIAL PAYMENT CONFIRMED:"}</span>
        <span>${formatPrice(lastPayment.initialAmountCRC)}</span>
      </div>
      <div class="secondary-total">${secondaryPrice(lastPayment.initialAmountCRC)}</div>
      <div style="margin-top: 8px; padding: 7px 9px; border-radius: 6px; background: ${lastPaymentFinalPaid ? "#ecfdf5" : "#eff6ff"}; border: 1px solid ${lastPaymentFinalPaid ? "#a7f3d0" : "#bfdbfe"}; color: ${lastPaymentFinalPaid ? "#065f46" : "#1e3a8a"}; font-size: 10px; line-height: 1.4;">
        <div style="display:flex; justify-content:space-between; font-weight: 800;">
          <span>${isEs ? "Saldo Final Consolidado:" : "Consolidated Final Balance:"}</span>
          <span>${formatPrice(lastPayment.finalBalanceCRC)}</span>
        </div>
        <div style="margin-top: 2px; font-weight: 500;">
          ${
            lastPaymentFinalPaid
              ? isEs
                ? "✓ Saldo final confirmado — Pedido cancelado al 100%."
                : "✓ Final balance confirmed — Order 100% paid in full."
              : isEs
              ? "Pendiente de cancelar al concluir la instalación e inspección. Sujeto a cláusula de retención del vehículo hasta pago total."
              : "Due upon completion of installation & inspection. Subject to vehicle retention/impoundment clause until paid in full."
          }
        </div>
      </div>
    `
      : splitPayment
      ? `
      <div class="summary-row">
        <span>${isEs ? "Subtotal de Partes:" : "Parts Subtotal:"}</span>
        <span>${formatPrice(grossPartsDisplayCRC)}</span>
      </div>
      ${orderDiscountCRC > 0 ? `
        <div class="summary-row" style="color: #059669; font-weight: 600;">
          <span>${orderDiscountLabel}:</span>
          <span>-${formatPrice(orderDiscountCRC)}</span>
        </div>
      ` : ""}
      <div class="summary-row" style="font-weight: 700; color: #111827;">
        <span>${isEs ? "Total del Pedido (100%):" : "Full Order Total (100%):"}</span>
        <span>${formatPrice(splitPayment.totalOrderCRC)}</span>
      </div>
      <div class="summary-row total">
        <span>${isEs ? "ADELANTO PAGADO (70%):" : "DEPOSIT PAID (70%):"}</span>
        <span>${formatPrice(splitPayment.initial70AmountCRC)}</span>
      </div>
      <div class="secondary-total">${secondaryPrice(splitPayment.initial70AmountCRC)}</div>
      <div style="margin-top: 8px; padding: 7px 9px; border-radius: 6px; background: ${remaining30Paid ? "#ecfdf5" : "#fffbeb"}; border: 1px solid ${remaining30Paid ? "#a7f3d0" : "#fde68a"}; color: ${remaining30Paid ? "#065f46" : "#92400e"}; font-size: 10px; line-height: 1.4;">
        <div style="display:flex; justify-content:space-between; font-weight: 800;">
          <span>${isEs ? "Saldo Restante (30%):" : "Remaining Balance (30%):"}</span>
          <span>${formatPrice(splitPayment.remaining30AmountCRC)}</span>
        </div>
        <div style="margin-top: 2px; font-weight: 500;">
          ${
            remaining30Paid
              ? isEs
                ? "✓ Saldo 30% confirmado — Pedido cancelado al 100%."
                : "✓ 30% balance confirmed — Order 100% paid in full."
              : isEs
              ? "Pendiente de cancelar al emitirse el Certificado de Revisión ZxZ, antes de la entrega o instalación."
              : "Due once the ZxZ Check Certificate is issued, prior to delivery or installation."
          }
        </div>
      </div>
    `
      : `
      <div class="summary-row">
        <span>${isEs ? "Subtotal de Partes:" : "Parts Subtotal:"}</span>
        <span>${formatPrice(grossPartsDisplayCRC)}</span>
      </div>
      ${orderDiscountCRC > 0 ? `
        <div class="summary-row" style="color: #059669; font-weight: 600;">
          <span>${orderDiscountLabel}:</span>
          <span>-${formatPrice(orderDiscountCRC)}</span>
        </div>
      ` : ""}
      <div class="summary-row total">
        <span>${isEs ? "TOTAL COMPRA:" : "TOTAL PURCHASE:"}</span>
        <span>${formatPrice(totalAmountCRC)}</span>
      </div>
      <div class="secondary-total">${secondaryPrice(totalAmountCRC)}</div>
    `;
  }

  const paymentMethodLabel = isEs ? "Transferencia Bancaria (IBAN)" : "Bank Wire Transfer (IBAN)";

  const vatBreakdownHtml =
    facturaData && effectiveType !== "INSTALLATION"
      ? (() => {
          const vatBaseTotal = effectiveType === "PROFORMA"
            ? (splitPayment ? splitPayment.totalOrderCRC : order.totalCRC)
            : totalAmountCRC;
          const { netCRC, vatCRC } = computeIncludedVatBreakdown(vatBaseTotal);
          return `
            <div style="margin-top: 6px; padding-top: 5px; border-top: 1px dashed #cbd5e1; font-size: 9.5px; color: #475569;">
              <div style="display:flex; justify-content:space-between; margin-bottom: 2px;">
                <span>${isEs ? "Base Imponible (sin IVA):" : "Net Taxable Base (excl. VAT):"}</span>
                <span>${formatPrice(netCRC)}</span>
              </div>
              <div style="display:flex; justify-content:space-between; font-weight: 700; color: #1e3a8a;">
                <span>${isEs ? "IVA (13% incluido):" : "VAT (13% included):"}</span>
                <span>${formatPrice(vatCRC)}</span>
              </div>
            </div>
          `;
        })()
      : "";

  const facturaBlockHtml = facturaData
    ? `
    <div style="margin: 0; padding: 9px 18px; border-bottom: 1px solid #bfdbfe; background-color: #eff6ff; font-size: 10.5px; color: #0f172a;">
      <div style="font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; color: #1e3a8a; margin-bottom: 4px;">
        ${isEs ? "Factura Electrónica Solicitada (Hacienda CR • IVA 13% Incluido)" : "Electronic Invoice Requested (Hacienda CR • 13% VAT Included)"}
      </div>
      <div style="display: table; width: 100%;">
        <div style="display: table-cell; width: 50%; vertical-align: top; padding-right: 10px;">
          <div style="margin-bottom: 2px;"><span style="color: #475569;">${isEs ? "Razón Social / Nombre:" : "Legal Name:"}</span> <strong>${escapeReceiptHtml(facturaData.companyName)}</strong></div>
          <div style="margin-bottom: 2px;"><span style="color: #475569;">${isEs ? "Identificación" : "Tax ID"} (${escapeReceiptHtml(facturaData.idType)}):</span> <strong style="font-family: monospace;">${escapeReceiptHtml(facturaData.idNumber)}</strong></div>
          ${facturaData.economicActivity ? `<div><span style="color: #475569;">${isEs ? "Actividad Económica:" : "Economic Activity:"}</span> <strong>${escapeReceiptHtml(facturaData.economicActivity)}</strong></div>` : ""}
        </div>
        <div style="display: table-cell; width: 50%; vertical-align: top;">
          ${facturaData.email ? `<div style="margin-bottom: 2px;"><span style="color: #475569;">${isEs ? "Correo Facturación:" : "Billing Email:"}</span> <strong>${escapeReceiptHtml(facturaData.email)}</strong></div>` : ""}
          ${facturaData.phone ? `<div style="margin-bottom: 2px;"><span style="color: #475569;">${isEs ? "Teléfono:" : "Phone:"}</span> <strong>${escapeReceiptHtml(facturaData.phone)}</strong></div>` : ""}
          ${facturaData.details ? `<div><span style="color: #475569;">${isEs ? "Notas:" : "Notes:"}</span> <span>${escapeReceiptHtml(facturaData.details)}</span></div>` : ""}
        </div>
      </div>
    </div>
    `
    : "";

  return `
<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${receiptTitle} #${order.orderNumber} - ZxZ Mods</title>
  <style>
    body {
      margin: 0;
      padding: ${isEmail ? "12px" : "0"};
      background-color: ${isEmail ? "#f4f5f7" : "#ffffff"};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #111827;
      line-height: 1.35;
      font-size: 11.5px;
      -webkit-font-smoothing: antialiased;
    }
    .receipt-wrapper {
      max-width: 620px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: ${isEmail ? "8px" : "0"};
      overflow: hidden;
      box-shadow: ${isEmail ? "0 1px 4px rgba(0, 0, 0, 0.05)" : "none"};
    }
    .receipt-header {
      padding: 14px 18px 12px 18px;
      border-bottom: 2px solid #111827;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
    .brand-title {
      font-size: 15px;
      font-weight: 900;
      letter-spacing: -0.01em;
      color: #111827;
      margin: 0 0 2px 0;
      text-transform: uppercase;
    }
    .brand-title span {
      color: #C02030;
    }
    .brand-subtitle {
      font-size: 10px;
      color: #6b7280;
      margin: 0;
      line-height: 1.35;
    }
    .receipt-meta {
      text-align: right;
    }
    .receipt-badge {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      background: #ecfdf5;
      color: #065f46;
      padding: 2px 6px;
      border-radius: 3px;
      border: 1px solid #a7f3d0;
      display: inline-block;
      margin-bottom: 3px;
    }
    .order-number {
      font-size: 13px;
      font-weight: 800;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      color: #111827;
      margin: 0;
    }
    .order-date {
      font-size: 10px;
      color: #6b7280;
      margin-top: 1px;
    }
    .info-grid {
      display: table;
      width: 100%;
      border-bottom: 1px solid #e5e7eb;
      background-color: #fafafa;
    }
    .info-col {
      display: table-cell;
      width: 50%;
      padding: 10px 18px;
      vertical-align: top;
      font-size: 11px;
    }
    .info-col:first-child {
      border-right: 1px solid #e5e7eb;
    }
    .info-title {
      font-size: 9px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #6b7280;
      margin-bottom: 4px;
    }
    .info-line {
      margin-bottom: 2px;
      color: #1f2937;
      line-height: 1.35;
    }
    .info-label {
      color: #6b7280;
      font-weight: 500;
    }
    .info-value {
      font-weight: 600;
      color: #111827;
    }
    .table-container {
      padding: 10px 18px;
    }
    .table-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #374151;
      margin-bottom: 6px;
    }
    table.receipt-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    table.receipt-table th {
      background-color: #f9fafb;
      color: #4b5563;
      font-weight: 700;
      text-transform: uppercase;
      font-size: 9px;
      letter-spacing: 0.04em;
      padding: 6px 8px;
      border-top: 1px solid #e5e7eb;
      border-bottom: 1px solid #e5e7eb;
      text-align: left;
    }
    table.receipt-table td {
      padding: 6px 8px;
      border-bottom: 1px solid #f3f4f6;
      vertical-align: top;
      color: #1f2937;
    }
    .item-name {
      font-weight: 700;
      color: #111827;
      margin-bottom: 1px;
    }
    .item-sku {
      font-size: 9px;
      font-family: ui-monospace, SFMono-Regular, monospace;
      color: #6b7280;
    }
    .item-badge {
      font-size: 8.5px;
      font-weight: 700;
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;
      padding: 1px 4px;
      border-radius: 3px;
      display: inline-block;
      margin-top: 2px;
    }
    .summary-section {
      padding: 0 18px 8px 18px;
    }
    .summary-box {
      margin-left: auto;
      max-width: 260px;
      border-top: 1px solid #e5e7eb;
      padding-top: 6px;
    }
    .summary-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 3px;
      font-size: 11px;
      color: #4b5563;
    }
    .summary-row.total {
      margin-top: 5px;
      padding-top: 5px;
      border-top: 2px solid #111827;
      color: #111827;
      font-weight: 800;
      font-size: 13px;
    }
    .secondary-total {
      font-size: 10px;
      color: #6b7280;
      text-align: right;
      font-weight: 500;
      margin-top: 1px;
    }
    .terms-box {
      margin: 6px 18px 10px 18px;
      padding: 8px 12px;
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      font-size: 9.5px;
      color: #4b5563;
      line-height: 1.35;
    }
    .terms-heading {
      font-size: 9.5px;
      font-weight: 700;
      color: #111827;
      margin: 0 0 4px 0;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .terms-item {
      margin-bottom: 3px;
    }
    .terms-item:last-child {
      margin-bottom: 0;
    }
    .receipt-footer {
      padding: 8px 18px;
      background-color: #ffffff;
      border-top: 1px solid #e5e7eb;
      text-align: center;
      font-size: 9.5px;
      color: #6b7280;
      line-height: 1.35;
    }
    @media print {
      body {
        padding: 0 !important;
        background-color: #ffffff !important;
      }
      .receipt-wrapper {
        border: none !important;
        box-shadow: none !important;
        max-width: 100% !important;
      }
      .no-print {
        display: none !important;
      }
    }
  </style>
</head>
<body>
  <div class="receipt-wrapper">
    <!-- Header -->
    <div class="receipt-header">
      <div>
        <h1 class="brand-title">ZXZ <span>MODS</span> COSTA RICA</h1>
        <p class="brand-subtitle">ZxZ Mods${companyCedula ? ` • Cédula: ${escapeReceiptHtml(companyCedula)}` : ""}${companyLegalName ? ` <span style="font-size: 8.5px; opacity: 0.85;">(${escapeReceiptHtml(companyLegalName)})</span>` : ""}</p>
        <p class="brand-subtitle">${escapeReceiptHtml(isEs ? companyAddressEs : companyAddressEn)}</p>
        <p class="brand-subtitle">${isEs ? "Email Oficial:" : "Official Email:"} ventas@zxzmods.com • ${isEs ? "Tel / WhatsApp:" : "Phone / WhatsApp:"} ${escapeReceiptHtml(companyPhone)}</p>
      </div>
      <div class="receipt-meta">
        <span class="receipt-badge" style="${isProforma ? "background: #eff6ff; color: #1e3a8a; border-color: #bfdbfe;" : ""}">${paymentStatusLabel}</span>
        <div class="order-number">#${order.orderNumber}</div>
        <div class="order-date">${dateStr}</div>
      </div>
    </div>

    <!-- 2-Column Info: Buyer & Payment Details -->
    <div class="info-grid">
      <div class="info-col">
        <div class="info-title">${isEs ? "Comprador / Facturado A" : "Billed To / Buyer"}</div>
        <div class="info-line"><span class="info-label">${isEs ? "Nombre:" : "Name:"}</span> <span class="info-value">${customerName}</span></div>
        <div class="info-line"><span class="info-label">${isEs ? "Correo:" : "Email:"}</span> <span class="info-value">${customerEmail}</span></div>
        <div class="info-line"><span class="info-label">${isEs ? "Teléfono:" : "Phone:"}</span> <span class="info-value">${customerPhone}</span></div>
        ${vehicleStr ? `<div class="info-line"><span class="info-label">${isEs ? "Vehículo:" : "Vehicle:"}</span> <span class="info-value">${vehicleStr}</span></div>` : ""}
      </div>

      <div class="info-col">
        <div class="info-title">${isProforma ? (isEs ? "Detalles de Cotización & Entrega" : "Quotation & Delivery Info") : (isEs ? "Detalles del Pago & Entrega" : "Payment & Delivery Info")}</div>
        <div class="info-line"><span class="info-label">${isEs ? "Estado:" : "Status:"}</span> <span class="info-value">${paymentStatusLabel}</span></div>
        <div class="info-line"><span class="info-label">${isEs ? "Plan de Pago:" : "Payment Plan:"}</span> <span class="info-value">${lastPayment ? (isEs ? "Last Payment (Pago Final Consolidado)" : "Last Payment (Consolidated Final Balance)") : splitPayment ? (isEs ? "Adelanto 70% / Saldo 30%" : "70% Upfront / 30% Balance") : (isEs ? "Pago Único 100%" : "Single 100% Payment")}</span></div>
        ${isProforma ? `<div class="info-line"><span class="info-label">${isEs ? "Entrega Estimada:" : "Estimated Delivery:"}</span> <span class="info-value">${escapeReceiptHtml(deliveryEstimate)}</span></div>` : ""}
        <div class="info-line"><span class="info-label">${isEs ? "Método de Pago:" : "Payment Method:"}</span> <span class="info-value">${paymentMethodLabel}</span></div>
        <div class="info-line"><span class="info-label">${isEs ? "Moneda:" : "Currency:"}</span> <span class="info-value">${currency === "USD" ? "Dólares ($ USD)" : "Colones (₡ CRC)"}</span></div>
        <div class="info-line"><span class="info-label">${isEs ? "Modalidad:" : "Delivery Mode:"}</span> <span class="info-value">${deliveryMode}</span></div>
        ${order.shippingAddress ? `<div class="info-line"><span class="info-label">${isEs ? "Dirección:" : "Address:"}</span> <span class="info-value">${order.shippingAddress}</span></div>` : ""}
      </div>
    </div>

    ${facturaBlockHtml}

    <!-- Table of Items -->
    <div class="table-container">
      <div class="table-title">${isProforma ? (isEs ? "Detalle de Artículos Cotizados" : "Breakdown of Quoted Items") : (isEs ? "Detalle del Pago y Conceptos Acreditados" : "Breakdown of Paid & Confirmed Items")}</div>
      <table class="receipt-table">
        <thead>
          <tr>
            <th style="width: 52%;">${isEs ? "Descripción" : "Description"}</th>
            <th style="width: 10%; text-align: center;">${isEs ? "Cant." : "Qty"}</th>
            <th style="width: 18%; text-align: right;">${isEs ? "Precio Unit." : "Unit Price"}</th>
            <th style="width: 20%; text-align: right;">${isEs ? "Subtotal" : "Total"}</th>
          </tr>
        </thead>
        <tbody>
          ${itemsRowsHtml}
        </tbody>
      </table>
    </div>

    <!-- Financial Breakdown -->
    <div class="summary-section">
      <div class="summary-box">
        ${summaryRowsHtml}
        ${vatBreakdownHtml}
      </div>
    </div>

    <!-- Terms, Warranties & Conditions (Compact Box) -->
    ${isProforma ? `
    <div class="terms-box" style="background: #f8fafc; border-color: #cbd5e1;">
      <div class="terms-heading" style="color: #0f172a;">${isEs ? "CONFIRMACIÓN DE ENTREGA, GARANTÍAS Y CONDICIONES" : "DELIVERY CONFIRMATION, WARRANTIES & CONDITIONS"}</div>
      <div class="terms-item">
        <strong>${isEs ? "1. Plazo de Entrega & Garantía de Puntualidad:" : "1. Delivery Time & Punctuality Guarantee:"}</strong>
        ${isEs
          ? `Tiempo / fecha estimada de entrega: <strong>${escapeReceiptHtml(deliveryEstimate)}</strong>. Si el tiempo de entrega excede los 28 días, se emitirá un descuento compensatorio.`
          : `Estimated delivery time / date: <strong>${escapeReceiptHtml(deliveryEstimate)}</strong>. If delivery time exceeds 28 days, a compensatory discount will be issued.`}
      </div>
      <div class="terms-item">
        <strong>${isEs ? "2. Garantía de Productos (1 Año):" : "2. Product Warranty (1 Year):"}</strong>
        ${isEs
          ? "Todos los productos cuentan con 1 año de garantía contra defectos de fabricación."
          : "All products include a 1-year warranty against manufacturing defects."}
      </div>
      <div class="terms-item">
        <strong>${isEs ? "3. Garantía de Instalación (3 Meses):" : "3. Installation Warranty (3 Months):"}</strong>
        ${isEs
          ? "3 meses de garantía en mano de obra e instalación realizada en el taller ZxZ Mods."
          : "3-month warranty on labor and installation performed by ZxZ Mods workshop."}
      </div>
      <div class="terms-item">
        <strong>${isEs ? "4. Condiciones Comerciales y Validez:" : "4. Commercial Terms & Validity:"}</strong>
        ${isEs
          ? "Precios con IVA (13%) incluido. Cotización válida por 5 días hábiles. Los pedidos de importación especial no son reembolsables una vez ordenados al proveedor."
          : "Prices include 13% VAT. Quotation valid for 5 business days. Special import orders are non-refundable once placed with the supplier."}
      </div>
      ${proformaCfg.customConditions && proformaCfg.customConditions.trim() ? `
      <div class="terms-item" style="margin-top: 4px; padding-top: 4px; border-top: 1px dashed #cbd5e1;">
        <strong>${isEs ? "5. Condiciones Adicionales Acordadas:" : "5. Additional Agreed Conditions:"}</strong>
        ${escapeReceiptHtml(proformaCfg.customConditions.trim()).replace(/\n/g, "<br/>")}
      </div>
      ` : ""}
    </div>
    ` : `
    <div class="terms-box">
      <div class="terms-heading">${isEs ? "TÉRMINOS Y CONDICIONES GENERALES" : "TERMS & CONDITIONS"}</div>
      <div class="terms-item">
        <strong>${isEs ? "1. Garantía Oficial ZxZ Mods:" : "1. Official Warranty:"}</strong>
        ${isEs ? "1 año de garantía en productos contra defectos de fabricación y 3 meses en mano de obra e instalación en taller ZxZ Mods; soporte de por vida en software ECU ZxZ." : "1-year warranty on products against manufacturing defects and 3 months on ZxZ Mods workshop installation/labor; lifetime support on ZxZ ECU software."}
      </div>
      <div class="terms-item">
        <strong>${isEs ? "2. Tiempos de Entrega & Importación:" : "2. Delivery & Import Times:"}</strong>
        ${isEs ? `Entrega estimada: ${escapeReceiptHtml(deliveryEstimate)}. Si el tiempo de entrega excede los 28 días, se emitirá un descuento compensatorio.` : `Estimated delivery: ${escapeReceiptHtml(deliveryEstimate)}. If delivery time exceeds 28 days, a compensatory discount will be issued.`}
      </div>
      <div class="terms-item">
        <strong>${isEs ? "3. Atención al Cliente y Facturación:" : "3. Customer Support & Billing:"}</strong>
        ${isEs ? `Consultas a ventas@zxzmods.com o WhatsApp al ${escapeReceiptHtml(companyPhone)}. Ubicación: ${escapeReceiptHtml(companyAddressEs)}.` : `Questions to ventas@zxzmods.com or WhatsApp at ${escapeReceiptHtml(companyPhone)}. Located at ${escapeReceiptHtml(companyAddressEn)}.`}
      </div>
      <div class="terms-item">
        <strong>${isEs ? "4. Política de No Devoluciones:" : "4. No Return Policy:"}</strong>
        ${isEs ? "Todas las ventas son finales. No se aceptan devoluciones en componentes eléctricos, repuestos instalados ni órdenes especiales de importación una vez confirmados o entregados. Cobertura estricta bajo garantía por defectos de fábrica." : "All sales are final. No returns on electrical parts, installed parts, or direct import orders once placed or delivered. Strictly covered by warranty for manufacturing defects."}
      </div>
    </div>
    `}

    <!-- Receipt Footer -->
    <div class="receipt-footer">
      <div style="font-weight: 700; color: #111827;">${isEs ? "¡Gracias por confiar en ZxZ Mods Costa Rica!" : "Thank you for shopping with ZxZ Mods Costa Rica!"}</div>
      <div style="margin-top: 2px; color: #9ca3af;">
        ${isProforma
          ? (isEs
              ? "Comprobante previo de compra y confirmación de garantías y condiciones. No constituye recibo de pago hasta la confirmación de fondos."
              : "Pre-purchase receipt confirming delivery estimate, warranties, and terms. Does not constitute a payment receipt until funds are verified.")
          : (isEs
              ? "Comprobante formal de pago generado automáticamente para registros del cliente."
              : "Formal payment receipt generated automatically for customer records.")}
      </div>
      <div style="margin-top: 4px; color: #4b5563;">
        <span>${isEs ? "Soporte:" : "Support:"} <strong>${escapeReceiptHtml(companyPhone)}</strong></span>
        •
        <a href="${COMPANY_CONFIG.contact.social.facebook}" target="_blank" rel="noopener noreferrer" style="color: #4b5563; text-decoration: none; margin: 0 4px; font-weight: 600;">Facebook</a>
        •
        <a href="${COMPANY_CONFIG.contact.social.instagram}" target="_blank" rel="noopener noreferrer" style="color: #4b5563; text-decoration: none; margin: 0 4px; font-weight: 600;">Instagram</a>
        •
        <a href="${companyMapsLink}" target="_blank" rel="noopener noreferrer" style="color: #4b5563; text-decoration: none; margin: 0 4px; font-weight: 600;">Google Maps</a>
      </div>
    </div>
  </div>
</body>
</html>
  `.trim();
}
