import { COMPANY_CONFIG } from "@/config/company";
import { formatCRC, formatUSD, convertCRCToUSD } from "@/lib/i18n";
import { trimDocSku } from "@/lib/utils";
import { extractLastPayment } from "@/lib/splitPayment";
import {
  ReceiptOrderData,
  ReceiptCompanyInfo,
  extractReceiptItems,
  getServiceTypeLabel,
  resolveDeliveryEstimateLabel,
} from "@/lib/orderReceipt";
import {
  computeOrderInstallationSummary,
  resolveEffectiveLastPaymentAmounts,
  resolveOrderDiscountCRC,
  formatOrderDiscountLabel,
} from "@/lib/orderFinancials";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface GenerateAgreementOptions {
  isEmail?: boolean;
  sellRate?: number;
  companyInfo?: ReceiptCompanyInfo;
}

/**
 * Generates a formal bilingual plain-text summary of the Last Payment Agreement
 * ready to share on WhatsApp or email along with the direct PDF link.
 */
export function generateLastPaymentAgreementText(
  order: ReceiptOrderData,
  lang: "es" | "en" = "es",
  sellRate: number = 455.21,
  shareUrl?: string
): string {
  const isEs = lang === "es";
  const resolvedLp = resolveEffectiveLastPaymentAmounts(order);
  const lp = resolvedLp?.lp || null;
  const lpInstall = resolvedLp?.installSummary || computeOrderInstallationSummary(order);
  const items = extractReceiptItems(order);
  const customerName =
    order.customerName || order.user?.displayName || (isEs ? "Cliente" : "Customer");
  const deliveryEstimate = resolveDeliveryEstimateLabel(order, lang);

  const fmt = (crc: number) =>
    `${formatCRC(crc)} (≈ ${formatUSD(convertCRCToUSD(crc, sellRate))})`;

  const lines: string[] = [];
  lines.push(
    isEs
      ? "ZXZ MODS COSTA RICA — ACUERDO FORMAL DE PAGO FINAL (LAST PAYMENT) Y RETENCIÓN DE VEHÍCULO"
      : "ZXZ MODS COSTA RICA — FORMAL FINAL PAYMENT (LAST PAYMENT) & VEHICLE RETENTION AGREEMENT"
  );
  lines.push(`${isEs ? "Orden / Cotización" : "Order / Quote"}: #${order.orderNumber}`);
  lines.push(`${isEs ? "Cliente" : "Customer"}: ${customerName}`);
  lines.push("");

  lines.push(isEs ? "ARTÍCULOS Y SERVICIOS INCLUIDOS:" : "INCLUDED ITEMS & SERVICES:");
  items.forEach((it, idx) => {
    const name = isEs
      ? it.nameEs || it.title || it.name || it.nameEn || `Artículo ${idx + 1}`
      : it.nameEn || it.title || it.name || it.nameEs || `Item ${idx + 1}`;
    const qty = Math.max(1, Number(it.quantity) || 1);
    const unit = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
    const discTag =
      (it as any).itemDiscountCRC > 0
        ? ` (${isEs ? "desc." : "disc."} -${formatCRC((it as any).itemDiscountCRC)})`
        : "";
    lines.push(`• ${qty}x ${name} — ${formatCRC(unit * qty)}${discTag}`);
  });

  if (lp) {
    const orderDiscCRC = resolveOrderDiscountCRC(order);
    lines.push("");
    lines.push(isEs ? "CONDICIONES FINANCIERAS DEL ACUERDO:" : "AGREEMENT FINANCIAL TERMS:");
    lines.push(`• ${isEs ? "Partes / Productos" : "Parts / Products"}: ${formatCRC(lp.totalPartsCRC + orderDiscCRC)}`);
    if (orderDiscCRC > 0) {
      lines.push(`• ${formatOrderDiscountLabel(order, lang)}: -${formatCRC(orderDiscCRC)}`);
    }
    if (lpInstall.installationPriceCRC > 0) {
      lines.push(
        `• ${isEs ? "Instalación Total y Horas Estimadas" : "Total Installation & Est. Hours"}: ${formatCRC(lpInstall.installationPriceCRC)} (${isEs ? lpInstall.formattedHoursEs : lpInstall.formattedHoursEn})`
      );
      if (lpInstall.includedInstallationValueCRC > 0) {
        lines.push(
          `  (${isEs ? `Incluido en productos/combos: ${formatCRC(lpInstall.includedInstallationValueCRC)} • Adicional en Saldo Final: ${formatCRC(lp.installationCostCRC)}` : `Included in products/combos: ${formatCRC(lpInstall.includedInstallationValueCRC)} • Additional in Final Balance: ${formatCRC(lp.installationCostCRC)}`})`
        );
      }
    }
    if (lp.serviceCostCRC > 0) {
      lines.push(`• ${isEs ? "Servicios / Transporte" : "Services / Logistics"}: ${formatCRC(lp.serviceCostCRC)}`);
    }
    lines.push(`• ${isEs ? "Total Consolidado" : "Consolidated Total"}: ${fmt(lp.grandTotalCRC)}`);
    lines.push(
      `• ${isEs ? "Pago Inicial Acordado" : "Agreed Initial Payment"}: ${
        lp.initialAmountCRC > 0
          ? fmt(lp.initialAmountCRC)
          : isEs
          ? "₡0 (100% al finalizar instalación)"
          : "₡0 (100% upon completion)"
      }`
    );
    lines.push(
      `• ${isEs ? "Saldo Final al Terminar Instalación e Inspección" : "Final Balance Upon Completion & Inspection"}: ${fmt(lp.finalBalanceCRC)}`
    );
  }

  lines.push("");
  lines.push(
    isEs
      ? "CLÁUSULA DE RETENCIÓN (IMPOUND): El saldo final consolidado deberá cancelarse al 100% al finalizar la instalación e inspección técnica. En caso de falta de pago, ZxZ Mods queda autorizado a retener y mantener en custodia el vehículo dentro de sus instalaciones hasta que el pago total sea verificado en firme."
      : "VEHICLE RETENTION (IMPOUNDMENT) CLAUSE: The consolidated final balance must be paid in full (100%) upon completion of installation and technical inspection. If payment is not realized, ZxZ Mods is authorized to retain/impound the vehicle at its facility until full payment is verified and cleared."
  );
  lines.push(
    isEs
      ? `Entrega estimada: ${deliveryEstimate} (descuento si excede 28 días) • Garantía: 1 año producto / 3 meses instalación.`
      : `Estimated delivery: ${deliveryEstimate} (discount if >28 days) • Warranty: 1-year product / 3-month installation.`
  );

  if (shareUrl) {
    lines.push("");
    lines.push(`${isEs ? "Ver / Descargar Acuerdo Legal PDF" : "View / Download Legal Agreement PDF"}: ${shareUrl}`);
  }

  return lines.join("\n");
}

/**
 * Generates the formal HTML for the Last Payment & Vehicle Retention Legal Agreement.
 * Used for direct email dispatch and aligned with the printable PDF view.
 */
export function generateLastPaymentAgreementHtml(
  order: ReceiptOrderData,
  lang: "es" | "en" = "es",
  options: GenerateAgreementOptions = {}
): string {
  const isEs = lang === "es";
  const isEmail = options.isEmail === true;
  const sellRate = options.sellRate && options.sellRate > 300 ? options.sellRate : 455.21;

  const resolvedLp = resolveEffectiveLastPaymentAmounts(order);
  const lp = resolvedLp?.lp || null;
  const lpInstall = resolvedLp?.installSummary || computeOrderInstallationSummary(order);
  const items = extractReceiptItems(order);
  const deliveryEstimate = resolveDeliveryEstimateLabel(order, lang);
  const deliveryMode = getServiceTypeLabel(order.serviceType, lang);

  const companyLegalName = (options.companyInfo?.legalName || COMPANY_CONFIG.legalName || "").trim();
  const companyCedula = (options.companyInfo?.cedulaJuridica ?? COMPANY_CONFIG.cedulaJuridica ?? "").trim();
  const companyPhone = (options.companyInfo?.phone || COMPANY_CONFIG.contact.phone || "").trim();
  const companyAddress = (
    (isEs ? options.companyInfo?.addressEs : options.companyInfo?.addressEn) ||
    (isEs ? COMPANY_CONFIG.location.addressEs : COMPANY_CONFIG.location.addressEn) ||
    ""
  ).trim();

  const customerName =
    order.customerName || order.user?.displayName || (isEs ? "Cliente" : "Customer");
  const customerEmail = order.guestEmail || order.user?.email || "N/A";
  const customerPhone = order.customerPhone || order.user?.phoneNumber || "N/A";

  let vehicleStr = "";
  if (order.serviceDocumentsJson) {
    try {
      const docs =
        typeof order.serviceDocumentsJson === "string"
          ? JSON.parse(order.serviceDocumentsJson)
          : order.serviceDocumentsJson;
      if (docs?.vehicle) {
        vehicleStr = `${docs.vehicle.make || ""} ${docs.vehicle.model || ""} ${docs.vehicle.year || ""}`.trim();
      }
    } catch {}
  }

  const dateStr = new Date(order.createdAt).toLocaleDateString(isEs ? "es-CR" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const fmt = (crc: number) => formatCRC(crc);
  const fmtUsd = (crc: number) => `≈ ${formatUSD(convertCRCToUSD(crc, sellRate))}`;

  const totalPartsCRC = lp ? lp.totalPartsCRC : Math.max(0, (order.partsSubtotalCRC || order.totalCRC) - (order.discountCRC || 0));
  const installCRC = lp ? lp.installationCostCRC : Math.max(0, (order.installationCostCRC || 0) + (order.laborSubtotalCRC || 0));
  const serviceCRC = lp ? lp.serviceCostCRC : Math.max(0, (order.shippingCostCRC || 0) + (order.pickupCostCRC || 0));
  const grandTotalCRC = lp ? lp.grandTotalCRC : totalPartsCRC + installCRC + serviceCRC;
  const initialAmountCRC = lp ? lp.initialAmountCRC : 0;
  const finalBalanceCRC = lp ? lp.finalBalanceCRC : grandTotalCRC;

  const itemsRows = items
    .map((it, idx) => {
      const name = isEs
        ? it.nameEs || it.title || it.name || it.nameEn || `Artículo ${idx + 1}`
        : it.nameEn || it.title || it.name || it.nameEs || `Item ${idx + 1}`;
      const rawSku = it.sku || it.slug || `ITM-${idx + 1}`;
      const sku = trimDocSku(rawSku, 22);
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unit = Number(it.unitPriceCRC || it.priceCRC || it.price || 0);
      const origUnit = Number((it as any).originalUnitPriceCRC || 0);
      const itemDisc = Number((it as any).itemDiscountCRC || 0);
      const lineTotal = unit * qty;
      return `
        <tr>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">
            <div style="font-weight: 700; color: #0f172a;">${escapeHtml(name)}</div>
            <div style="font-size: 9px; font-family: monospace; color: #64748b;">SKU: ${escapeHtml(sku)}</div>
            ${
              itemDisc > 0
                ? `<div style="font-size: 9px; color: #059669; font-weight: 700;">${isEs ? "Descuento aplicado:" : "Item discount:"} -${fmt(itemDisc)}</div>`
                : ""
            }
          </td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: center; font-weight: 600;">${qty}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace;">
            ${origUnit > unit ? `<span style="text-decoration: line-through; color: #94a3b8; font-size: 9px; display: block;">${fmt(origUnit)}</span>` : ""}
            ${fmt(unit)}
          </td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700; font-family: monospace;">${fmt(lineTotal)}</td>
        </tr>
      `;
    })
    .join("");

  return `
<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${isEs ? "Acuerdo de Pago Final" : "Final Payment Agreement"} #${order.orderNumber} - ZxZ Mods</title>
</head>
<body style="margin:0; padding:${isEmail ? "14px" : "0"}; background:${isEmail ? "#f1f5f9" : "#ffffff"}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color:#0f172a; font-size:11.5px; line-height:1.45;">
  <div style="max-width:650px; margin:0 auto; background:#ffffff; border:1px solid #cbd5e1; border-radius:${isEmail ? "8px" : "0"}; overflow:hidden;">
    <!-- Header -->
    <div style="padding:16px 20px; border-bottom:2px solid #0f172a; display:flex; justify-content:space-between; align-items:flex-start;">
      <div>
        <div style="font-size:15px; font-weight:900; letter-spacing:-0.01em; text-transform:uppercase;">ZXZ <span style="color:#C02030;">MODS</span> COSTA RICA</div>
        <div style="font-size:10px; color:#475569; margin-top:2px;">ZxZ Mods${companyCedula ? ` • Cédula: ${escapeHtml(companyCedula)}` : ""}${companyLegalName ? ` (${escapeHtml(companyLegalName)})` : ""}</div>
        <div style="font-size:10px; color:#64748b;">${escapeHtml(companyAddress)}</div>
        <div style="font-size:10px; color:#64748b;">ventas@zxzmods.com • ${escapeHtml(companyPhone)}</div>
      </div>
      <div style="text-align:right;">
        <div style="display:inline-block; background:#eff6ff; color:#1e3a8a; border:1px solid #bfdbfe; padding:3px 8px; border-radius:4px; font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:0.04em;">
          ${isEs ? "ACUERDO LAST PAYMENT" : "LAST PAYMENT AGREEMENT"}
        </div>
        <div style="font-size:13px; font-weight:800; font-family:monospace; margin-top:4px;">#${order.orderNumber}</div>
        <div style="font-size:10px; color:#64748b;">${dateStr}</div>
      </div>
    </div>

    <!-- Document Title Banner -->
    <div style="padding:12px 20px; background:#0f172a; color:#ffffff;">
      <div style="font-size:12px; font-weight:800; letter-spacing:0.03em; text-transform:uppercase;">
        ${isEs ? "ACUERDO DE PAGO FINAL CONSOLIDADO (LAST PAYMENT) Y DERECHO DE RETENCIÓN DE VEHÍCULO" : "CONSOLIDATED FINAL PAYMENT (LAST PAYMENT) & VEHICLE IMPOUNDMENT / RETENTION AGREEMENT"}
      </div>
      <div style="font-size:10px; color:#cbd5e1; margin-top:2px;">
        ${isEs ? "Documento vinculante que detalla los montos pactados, el saldo final al cierre de instalación y las garantías legales de cumplimiento." : "Binding agreement detailing agreed amounts, consolidated final balance upon installation completion, and vehicle retention security terms."}
      </div>
    </div>

    <!-- Parties Info -->
    <div style="display:table; width:100%; border-bottom:1px solid #e2e8f0; background:#f8fafc;">
      <div style="display:table-cell; width:50%; padding:10px 20px; border-right:1px solid #e2e8f0; vertical-align:top; font-size:10.5px;">
        <div style="font-size:9px; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:4px;">${isEs ? "Datos del Cliente" : "Customer Details"}</div>
        <div><strong>${isEs ? "Nombre:" : "Name:"}</strong> ${escapeHtml(customerName)}</div>
        <div><strong>${isEs ? "Correo:" : "Email:"}</strong> ${escapeHtml(customerEmail)}</div>
        <div><strong>${isEs ? "Teléfono:" : "Phone:"}</strong> ${escapeHtml(customerPhone)}</div>
        ${vehicleStr ? `<div><strong>${isEs ? "Vehículo:" : "Vehicle:"}</strong> ${escapeHtml(vehicleStr)}</div>` : ""}
      </div>
      <div style="display:table-cell; width:50%; padding:10px 20px; vertical-align:top; font-size:10.5px;">
        <div style="font-size:9px; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:4px;">${isEs ? "Resumen del Acuerdo" : "Agreement Summary"}</div>
        <div><strong>${isEs ? "Modalidad:" : "Payment Mode:"}</strong> Last Payment (${isEs ? "Pago Final al Terminar" : "Final Payment Upon Completion"})</div>
        <div><strong>${isEs ? "Servicio:" : "Service Mode:"}</strong> ${escapeHtml(deliveryMode)}</div>
        <div><strong>${isEs ? "Entrega Estimada:" : "Estimated Delivery:"}</strong> ${escapeHtml(deliveryEstimate)}</div>
        <div><strong>${isEs ? "Instalación y Horas Estimadas:" : "Installation & Est. Hours:"}</strong> ${fmt(lpInstall.installationPriceCRC)} (${escapeHtml(isEs ? lpInstall.formattedHoursEs : lpInstall.formattedHoursEn)})</div>
        <div><strong>${isEs ? "Comprobantes:" : "Required Proofs:"}</strong> ${initialAmountCRC > 0 ? (isEs ? "Inicial + Final Consolidado" : "Initial + Consolidated Final") : (isEs ? "Único Pago Final Consolidado" : "Single Consolidated Final Payment")}</div>
      </div>
    </div>

    <!-- Itemized Breakdown -->
    <div style="padding:12px 20px;">
      <div style="font-size:10px; font-weight:800; text-transform:uppercase; color:#334155; margin-bottom:6px;">
        ${isEs ? "Detalle de Artículos y Servicios Pactados" : "Itemized Breakdown of Agreed Parts & Services"}
      </div>
      <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
        <thead>
          <tr style="background:#f8fafc; border-top:1px solid #cbd5e1; border-bottom:1px solid #cbd5e1; font-size:9px; text-transform:uppercase; color:#475569;">
            <th style="padding:6px 8px; text-align:left;">${isEs ? "Descripción" : "Description"}</th>
            <th style="padding:6px 8px; text-align:center;">${isEs ? "Cant." : "Qty"}</th>
            <th style="padding:6px 8px; text-align:right;">${isEs ? "Unitario" : "Unit"}</th>
            <th style="padding:6px 8px; text-align:right;">${isEs ? "Subtotal" : "Total"}</th>
          </tr>
        </thead>
        <tbody>
          ${itemsRows}
          ${
            lpInstall.installationPriceCRC > 0
              ? `<tr><td colspan="3" style="padding:6px 8px; border-bottom:1px solid #e2e8f0;"><div style="font-weight:700; color:#0f172a;">${isEs ? `Mano de Obra / Instalación Especializada (${escapeHtml(lpInstall.formattedHoursEs)})` : `Specialized Installation / Labor (${escapeHtml(lpInstall.formattedHoursEn)})`}</div><div style="font-size:9px; color:#64748b;">${lpInstall.includedInstallationValueCRC > 0 ? (isEs ? `Instalación total productos + combos: ${fmt(lpInstall.installationPriceCRC)} • Incluido en piezas/combos: ${fmt(lpInstall.includedInstallationValueCRC)} • Cargo adicional consolidado en Saldo Final` : `Total products + combos installation: ${fmt(lpInstall.installationPriceCRC)} • Included in items/combos: ${fmt(lpInstall.includedInstallationValueCRC)} • Additional fee consolidated in Final Balance`) : (isEs ? "Consolidada en el Saldo Final al concluir la instalación e inspección" : "Consolidated in Final Balance upon installation & inspection completion")}</div></td><td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right; font-weight:700; font-family:monospace;">${installCRC > 0 ? fmt(installCRC) : (isEs ? "Incluida" : "Included")}</td></tr>`
              : ""
          }
          ${
            serviceCRC > 0
              ? `<tr><td colspan="3" style="padding:6px 8px; border-bottom:1px solid #e2e8f0; font-weight:700;">${isEs ? "Servicio de Transporte / Logística (incluido en Saldo Final)" : "Transport / Logistics Service (included in Final Balance)"}</td><td style="padding:6px 8px; border-bottom:1px solid #e2e8f0; text-align:right; font-weight:700; font-family:monospace;">${fmt(serviceCRC)}</td></tr>`
              : ""
          }
        </tbody>
      </table>

      <!-- Payment Deal Box -->
      <div style="margin-top:12px; padding:12px 14px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px;">
        ${
          resolveOrderDiscountCRC(order) > 0
            ? `<div style="display:flex; justify-content:space-between; font-size:11px; color:#059669; font-weight:700; margin-bottom:4px;"><span>${escapeHtml(formatOrderDiscountLabel(order, lang))}:</span><strong style="font-family:monospace;">-${fmt(resolveOrderDiscountCRC(order))}</strong></div>`
            : ""
        }
        <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:4px;">
          <span>${isEs ? "Total Consolidado del Acuerdo (IVA 13% incluido):" : "Consolidated Agreement Total (13% VAT included):"}</span>
          <strong style="font-family:monospace;">${fmt(grandTotalCRC)} (${fmtUsd(grandTotalCRC)})</strong>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:11px; color:#065f46; margin-bottom:4px;">
          <span>${isEs ? "Pago Inicial Acordado:" : "Agreed Initial Payment:"}</span>
          <strong style="font-family:monospace;">${fmt(initialAmountCRC)} (${fmtUsd(initialAmountCRC)})</strong>
        </div>
        <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:900; color:#1e3a8a; border-top:2px solid #0f172a; padding-top:6px; margin-top:6px;">
          <span>${isEs ? "SALDO FINAL AL TERMINAR INSTALACIÓN E INSPECCIÓN:" : "FINAL BALANCE DUE UPON COMPLETION & INSPECTION:"}</span>
          <span style="font-family:monospace;">${fmt(finalBalanceCRC)}</span>
        </div>
        <div style="text-align:right; font-size:10px; color:#475569;">${fmtUsd(finalBalanceCRC)}</div>
      </div>
    </div>

    <!-- Binding Legal & Vehicle Impoundment Clauses -->
    <div style="margin:0 20px 14px 20px; padding:12px 14px; background:#fef2f2; border:1px solid #fecaca; border-radius:6px; font-size:10px; color:#450a0a; line-height:1.45;">
      <div style="font-weight:900; text-transform:uppercase; font-size:10px; color:#991b1b; margin-bottom:6px;">
        ${isEs ? "CLÁUSULAS LEGALES DE CUMPLIMIENTO Y RETENCIÓN DE VEHÍCULO (COSTA RICA)" : "BINDING LEGAL COMPLIANCE & VEHICLE IMPOUNDMENT / RETENTION CLAUSES (COSTA RICA)"}
      </div>
      <div style="margin-bottom:5px;">
        <strong>1. ${isEs ? "Liquidación Total al Finalizar Instalación e Inspección:" : "Full Settlement Upon Installation & Inspection:"}</strong>
        ${isEs
          ? "El cliente se compromete a cancelar el 100% del Saldo Final Consolidado (repuestos pendientes, mano de obra de instalación y servicios de transporte/logística acordados) una vez concluidos los trabajos e inspeccionado el vehículo en el taller ZxZ Mods, previo a su retiro o entrega."
          : "The customer agrees to pay 100% of the Consolidated Final Balance (remaining parts, installation labor, and agreed transport/logistics services) once all work and technical inspection are completed at ZxZ Mods workshop, prior to vehicle release or delivery."}
      </div>
      <div style="margin-bottom:5px;">
        <strong>2. ${isEs ? "Derecho de Retención y Custodia (Impoundment) por Falta de Pago:" : "Right of Retention & Vehicle Impoundment Upon Non-Payment:"}</strong>
        ${isEs
          ? `En caso de que el pago final no sea realizado y verificado en firme en las cuentas oficiales de ${escapeHtml(companyLegalName || "ZxZ Mods")}, la empresa queda expresamente facultada y autorizada para retener, inmovilizar y mantener en custodia (impound) el vehículo del cliente dentro de sus instalaciones —al amparo del derecho de retención previsto en el Código de Comercio y Código Civil de la República de Costa Rica— hasta la cancelación total de lo adeudado.`
          : `If the final payment is not realized and verified in cleared funds in the official accounts of ${escapeHtml(companyLegalName || "ZxZ Mods")}, the company is expressly authorized to retain and impound the customer's vehicle at its facility—under the statutory right of retention (derecho de retención) of the Commercial and Civil Codes of Costa Rica—until the full balance is paid in full.`}
      </div>
      <div style="margin-bottom:5px;">
        <strong>3. ${isEs ? "Custodia Prolongada y Mora:" : "Extended Storage & Late Settlement:"}</strong>
        ${isEs
          ? "Transcurridos cinco (5) días hábiles desde la notificación oficial de finalización del vehículo sin recibirse el pago final, la empresa podrá aplicar cargos diarios razonables de custodia/bodegaje y emprender las acciones legales de cobro correspondientes."
          : "After five (5) business days from official completion notice without receipt of full final payment, the company may apply reasonable daily storage/impoundment fees and pursue applicable legal collection remedies."}
      </div>
      <div style="margin-bottom:5px;">
        <strong>4. ${isEs ? "Comprobantes Únicos Requeridos:" : "Single Consolidated Payment Flow:"}</strong>
        ${isEs
          ? "Bajo la modalidad Last Payment únicamente se requiere comprobante del pago inicial pactado (si es mayor a ₡0) y un único comprobante del saldo final consolidado al terminar la instalación."
          : "Under Last Payment mode, only the agreed initial payment proof (if greater than ₡0) and one consolidated final payment proof upon completion of installation are required."}
      </div>
      <div>
        <strong>5. ${isEs ? "Garantías y Plazo de Entrega:" : "Warranties & Delivery Guarantee:"}</strong>
        ${isEs
          ? `Entrega estimada: ${escapeHtml(deliveryEstimate)} (si excede 28 días se emitirá un descuento compensatorio). Garantía oficial: 1 año en productos contra defectos de fabricación y 3 meses en mano de obra de instalación.`
          : `Estimated delivery: ${escapeHtml(deliveryEstimate)} (compensatory discount issued if >28 days). Official warranty: 1 year on products against manufacturing defects and 3 months on workshop installation labor.`}
      </div>
    </div>

    <!-- Signature Block -->
    <div style="padding:10px 20px 18px 20px; display:table; width:100%;">
      <div style="display:table-cell; width:50%; padding-right:16px; vertical-align:bottom;">
        <div style="border-top:1px solid #0f172a; padding-top:4px; margin-top:26px; font-size:10px;">
          <strong>${isEs ? "Firma del Cliente / Propietario" : "Customer / Vehicle Owner Signature"}</strong><br/>
          <span style="color:#64748b;">${escapeHtml(customerName)} • ${isEs ? "Cédula:" : "ID:"} ______________________</span>
        </div>
      </div>
      <div style="display:table-cell; width:50%; padding-left:16px; vertical-align:bottom;">
        <div style="border-top:1px solid #0f172a; padding-top:4px; margin-top:26px; font-size:10px;">
          <strong>${isEs ? "Autorizado por ZxZ Mods Costa Rica" : "Authorized by ZxZ Mods Costa Rica"}</strong><br/>
          <span style="color:#64748b;">${escapeHtml(companyLegalName || "ZxZ Mods")} ${companyCedula ? `• ${escapeHtml(companyCedula)}` : ""}</span>
        </div>
      </div>
    </div>
  </div>
</body>
</html>
  `.trim();
}
