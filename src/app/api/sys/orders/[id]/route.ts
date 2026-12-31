import { NextResponse } from "next/server";
import { requireStealthSession, verifyMasterElevationPassword } from "@/lib/stealthAuth";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { syncMonthlyClosure } from "@/lib/monthlyFinance";
import { shouldSkipInstallationPayment, isServiceRequiringInstallation } from "@/lib/orderWorkflow";
import { sendOrderReceiptEmail } from "@/lib/email";
import {
  sendOrderStepNotificationEmail,
  resolveProfileEmail,
  resolveOrderLanguage,
} from "@/lib/orderStepEmails";
import { COMPANY_CONFIG } from "@/config/company";
import { generateSecureClaimToken } from "@/lib/orders";
import {
  extractSplitPayment,
  computeSplitPaymentAmounts,
  createInitialSplitPaymentData,
  extractLastPayment,
  computeLastPaymentAmounts,
  createInitialLastPaymentData,
  PaymentPlanType,
  LastPaymentInitialMode,
} from "@/lib/splitPayment";
import { normalizeOrderItemWithDiscount } from "@/lib/itemDiscount";
import { computeOrderInstallationSummaryFromDb } from "@/lib/orderInstallServer";
import {
  extractStaffFinanceUn,
  normalizePaymentDestinationId,
  getPaymentStageLabel,
  PaymentStageKey,
  PaymentDestinationId,
} from "@/lib/staffOrderControls";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const orderId = params.id;
    const body = await request.json().catch(() => ({}));
    const {
      status,
      partsStatus,
      supplierNotes,
      staffNotes,
      itemsJson,
      totalCRC,
      partsSubtotalCRC,
      laborSubtotalCRC,
      customerName,
      customerPhone,
      guestEmail,
      shippingAddress,
      serviceType,
      installationCostCRC,
      shippingCostCRC,
      pickupCostCRC,
      discountType,
      discountValue,
      discountReason,
      notes,
      commentsJson,
      paidCurrency,
    } = body;

    const existingOrder = await prisma.order.findUnique({
      where: { id: orderId },
    });

    if (!existingOrder) {
      return NextResponse.json({ success: false, error: "Order not found" }, { status: 404 });
    }

    // Build merged view of Payment Destinations (*un) = existing DB destinations + any supplied in this PATCH body
    const existingStaffFinUn = extractStaffFinanceUn(existingOrder);
    const mergedDestinations: Partial<Record<PaymentStageKey, PaymentDestinationId>> = {};
    if (existingStaffFinUn.paymentDestinations) {
      for (const [k, v] of Object.entries(existingStaffFinUn.paymentDestinations)) {
        if (v?.accountId) {
          mergedDestinations[k as PaymentStageKey] = v.accountId;
        }
      }
    }
    const incomingDestMap: Array<[PaymentStageKey, unknown]> = [
      ["PRIMARY", body.primaryPaymentDestination],
      ["REMAINING_30", body.remaining30PaymentDestination],
      ["LAST_FINAL", body.lastFinalPaymentDestination],
      ["SERVICE", body.servicePaymentDestination],
      ["INSTALLATION", body.installationPaymentDestination],
    ];
    if (body.paymentDestination && typeof body.paymentDestination === "object") {
      const st = String(body.paymentDestination.stage || "").toUpperCase() as PaymentStageKey;
      const norm = normalizePaymentDestinationId(body.paymentDestination.accountId);
      if (norm && ["PRIMARY", "REMAINING_30", "LAST_FINAL", "SERVICE", "INSTALLATION"].includes(st)) {
        mergedDestinations[st] = norm;
      }
    }
    if (body.paymentDestinations && typeof body.paymentDestinations === "object") {
      for (const [k, v] of Object.entries(body.paymentDestinations)) {
        const st = String(k).toUpperCase() as PaymentStageKey;
        const rawAcc = typeof v === "string" ? v : (v as any)?.accountId;
        const norm = normalizePaymentDestinationId(rawAcc);
        if (norm && ["PRIMARY", "REMAINING_30", "LAST_FINAL", "SERVICE", "INSTALLATION"].includes(st)) {
          mergedDestinations[st] = norm;
        }
      }
    }
    for (const [st, rawVal] of incomingDestMap) {
      const norm = normalizePaymentDestinationId(rawVal);
      if (norm) mergedDestinations[st] = norm;
    }

    const existingLpForGuards = extractLastPayment(existingOrder);
    const existingSpForGuards = extractSplitPayment(existingOrder);

    const missingDestinationResponse = (stage: PaymentStageKey) => {
      const planType = existingSpForGuards
        ? "SPLIT_70_30"
        : existingLpForGuards
        ? "LAST_PAYMENT"
        : "FULL_100";
      const labelEs = getPaymentStageLabel(stage, "es", planType);
      return NextResponse.json(
        {
          success: false,
          error: `No se puede avanzar ni confirmar (${labelEs}): debes seleccionar primero el Destino del Pago (*un) para registrar el saldo en la cuenta correspondiente.`,
        },
        { status: 400 }
      );
    };

    const updateData: any = {};
    if (status !== undefined) {
      const targetUpper = String(status).toUpperCase();
      const currentUpper = String(existingOrder.status).toUpperCase();
      const requiresInstall = isServiceRequiringInstallation(existingOrder.serviceType);
      const skipInstallationPayment = shouldSkipInstallationPayment(
        existingOrder,
        existingOrder.installationCostCRC,
        existingOrder.laborSubtotalCRC
      );

      let isInstPaymentConfirmed = false;
      if (skipInstallationPayment || body.confirmInstallationPayment === true) {
        isInstPaymentConfirmed = true;
      } else if (existingOrder.serviceDocumentsJson) {
        try {
          const parsed =
            typeof existingOrder.serviceDocumentsJson === "string"
              ? JSON.parse(existingOrder.serviceDocumentsJson)
              : existingOrder.serviceDocumentsJson;
          if (parsed?.installationPaymentConfirmed) {
            isInstPaymentConfirmed = true;
          }
        } catch {}
      }

      // RULE 1: Can't advance without order payment & payment destination (*un) in 'confirmacion de pago' state
      const isZeroInitialLastPayment =
        Boolean(existingLpForGuards) && (existingLpForGuards?.initialAmountCRC ?? 0) === 0;
      const isPrimaryNonZero =
        !isZeroInitialLastPayment &&
        (existingLpForGuards
          ? (existingLpForGuards.initialAmountCRC || 0) > 0
          : existingSpForGuards
          ? (existingSpForGuards.initial70AmountCRC || existingOrder.totalCRC || 0) > 0
          : (Number(existingOrder.totalCRC) || 0) > 0);

      if (
        currentUpper === "PAYMENT_CONFIRMATION" &&
        targetUpper !== "PAYMENT_CONFIRMATION" &&
        targetUpper !== "PAYMENT_REJECTED" &&
        targetUpper !== "CANCELLED"
      ) {
        if (isPrimaryNonZero) {
          const effectiveOrderProof = (
            body.paymentProofUrl !== undefined
              ? body.paymentProofUrl
              : body.bacAuthorizationCode
              ? `BAC_COMPRA_CLICK_AUTH: ${body.bacAuthorizationCode}`
              : existingOrder.paymentProofUrl
          );
          if (!effectiveOrderProof || !String(effectiveOrderProof).trim()) {
            return NextResponse.json(
              {
                success: false,
                error: "No se puede avanzar el pedido desde 'Confirmación de Pago': se requiere adjuntar el comprobante de pago de la orden o autorización BAC Compra Click.",
              },
              { status: 400 }
            );
          }
          if (!mergedDestinations.PRIMARY) {
            return missingDestinationResponse("PRIMARY");
          }
        }
      }

      // RULE BUY PROOF: Can't advance from 'NEED_TO_GET_ORDER' without supplier purchase proof images (*un)
      if (
        currentUpper === "NEED_TO_GET_ORDER" &&
        targetUpper !== "NEED_TO_GET_ORDER" &&
        targetUpper !== "PAYMENT_REJECTED" &&
        targetUpper !== "CANCELLED"
      ) {
        let hasPurchaseProof = false;
        if (Array.isArray(body.purchaseProofUrls) && body.purchaseProofUrls.length > 0) {
          hasPurchaseProof = body.purchaseProofUrls.some((u: any) => typeof u === "string" && u.trim().length > 0);
        } else if (body.addPurchaseProofUrl && typeof body.addPurchaseProofUrl === "string" && body.addPurchaseProofUrl.trim().length > 0) {
          hasPurchaseProof = true;
        } else if (existingOrder.serviceDocumentsJson) {
          try {
            const parsed = typeof existingOrder.serviceDocumentsJson === "string" ? JSON.parse(existingOrder.serviceDocumentsJson) : existingOrder.serviceDocumentsJson;
            if (Array.isArray(parsed?.purchaseProofUrls) && parsed.purchaseProofUrls.length > 0) {
              hasPurchaseProof = parsed.purchaseProofUrls.some((u: any) => typeof u === "string" && u.trim().length > 0);
            }
          } catch {}
        }

        if (!hasPurchaseProof) {
          return NextResponse.json(
            {
              success: false,
              error: "No se puede avanzar el pedido desde 'Por Ordenar Piezas (*un)': se requiere adjuntar al menos un comprobante de compra de repuestos (proveedor).",
            },
            { status: 400 }
          );
        }
      }

      // RULE 1B (SPLIT 70/30): Can't advance to PROGRAM_SERVICE or beyond without 30% remaining payment proof
      const existingSplitOrder = extractSplitPayment(existingOrder);
      const stagesRequiring30Paid = [
        "PROGRAM_SERVICE",
        "CONFIRM_SERVICE_PAYMENT",
        "WAITING_ON_DELIVERY",
        "PICKUP_DATE_SET",
        "HOME_INSTALL_SET",
        "INSTALLING",
        "INSTALLATION_PAYMENT",
        "READY_TO_SET_RETURN_DATE",
        "READY_FOR_PICKUP",
        "READY_TO_PICK_UP",
        "COMPLETED",
      ];
      if (existingSplitOrder && stagesRequiring30Paid.includes(targetUpper)) {
        const effectiveRem30Proof =
          body.remaining30ProofUrl !== undefined
            ? body.remaining30ProofUrl
            : existingSplitOrder.remaining30ProofUrl;
        if (!effectiveRem30Proof || !String(effectiveRem30Proof).trim()) {
          return NextResponse.json(
            {
              success: false,
              error:
                "No se puede avanzar a 'Programar Servicio': este pedido es Plan 70%/30% y requiere adjuntar y confirmar el comprobante del 30% restante en la etapa 'Pago del 30% Restante'.",
            },
            { status: 400 }
          );
        }
        if ((existingSplitOrder.remaining30AmountCRC || 0) > 0 && !mergedDestinations.REMAINING_30) {
          return missingDestinationResponse("REMAINING_30");
        }
      }

      // RULE 2: Can't advance without service payment proof & destination (*un) in 'confirmar pago de servicio' state
      if (
        !existingLpForGuards &&
        currentUpper === "CONFIRM_SERVICE_PAYMENT" &&
        targetUpper !== "CONFIRM_SERVICE_PAYMENT" &&
        targetUpper !== "CANCELLED"
      ) {
        const effectiveServiceProof = (body.servicePaymentProofUrl !== undefined ? body.servicePaymentProofUrl : existingOrder.servicePaymentProofUrl);
        if (!effectiveServiceProof || !String(effectiveServiceProof).trim()) {
          return NextResponse.json(
            {
              success: false,
              error: "No se puede avanzar el pedido desde 'Confirmar Pago de Servicio': se requiere adjuntar el comprobante de pago de servicio.",
            },
            { status: 400 }
          );
        }
        const serviceCostCheck =
          (Number(existingOrder.shippingCostCRC) || 0) + (Number(existingOrder.pickupCostCRC) || 0);
        if (serviceCostCheck > 0 && !mergedDestinations.SERVICE) {
          return missingDestinationResponse("SERVICE");
        }
      }

      // RULE 2B (LAST PAYMENT): Can't advance to COMPLETED without final payment destination (*un) if balance > 0
      if (
        existingLpForGuards &&
        targetUpper === "COMPLETED" &&
        (existingLpForGuards.finalBalanceCRC || 0) > 0 &&
        !mergedDestinations.LAST_FINAL
      ) {
        return missingDestinationResponse("LAST_FINAL");
      }

      // RULE 3: In any service that requires installation, installation payment is a requirement.
      // - Pickup service: installation payment goes after 'instalando piezas' (advancing past INSTALLATION_PAYMENT requires payment)
      // - Only installation: payment can be done during 'listo para retiro' or 'pago de instalacion', and 'pago de instalacion' goes after. If paid during 'listo para retiro' it can advance to COMPLETED, otherwise must pass through INSTALLATION_PAYMENT.
      // - In any service requiring installation, advancing to COMPLETED strictly requires confirmed installation payment.
      const isTargetRequiringInstallPayment =
        !existingLpForGuards &&
        requiresInstall &&
        !skipInstallationPayment &&
        (
          targetUpper === "COMPLETED" ||
          targetUpper === "READY_TO_SET_RETURN_DATE" ||
          (currentUpper === "INSTALLATION_PAYMENT" && targetUpper !== "INSTALLATION_PAYMENT" && targetUpper !== "CANCELLED")
        );

      if (isTargetRequiringInstallPayment) {
        const effectiveInstallProof = (body.installationPaymentProofUrl !== undefined ? body.installationPaymentProofUrl : existingOrder.installationPaymentProofUrl);
        if (!effectiveInstallProof || !String(effectiveInstallProof).trim()) {
          return NextResponse.json(
            {
              success: false,
              error: "No se puede avanzar el pedido: se requiere adjuntar el comprobante de pago de instalación para este servicio.",
            },
            { status: 400 }
          );
        }

        if (!isInstPaymentConfirmed) {
          return NextResponse.json(
            {
              success: false,
              error:
                "No se puede avanzar el pedido: el pago de mano de obra de instalación debe ser confirmado por el staff.",
            },
            { status: 400 }
          );
        }

        const { summary: installCheckSummary } = await computeOrderInstallationSummaryFromDb({
          itemsJson: existingOrder.itemsJson,
          installationCostCRC: existingOrder.installationCostCRC,
          laborSubtotalCRC: existingOrder.laborSubtotalCRC,
          serviceDocumentsJson: existingOrder.serviceDocumentsJson,
        });
        const payableInstallCheck = Math.max(
          installCheckSummary.extraPayableInstallationCRC,
          Number(existingOrder.installationCostCRC) || 0,
          Number(existingOrder.laborSubtotalCRC) || 0
        );
        if (payableInstallCheck > 0 && !mergedDestinations.INSTALLATION) {
          return missingDestinationResponse("INSTALLATION");
        }
      }
      updateData.status = status;
    }
    if (partsStatus !== undefined) updateData.partsStatus = partsStatus;
    if (supplierNotes !== undefined) updateData.supplierNotes = supplierNotes;
    if (staffNotes !== undefined) updateData.staffNotes = staffNotes;
    if (itemsJson !== undefined) {
      try {
        const parsedItems = typeof itemsJson === "string" ? JSON.parse(itemsJson) : itemsJson;
        if (Array.isArray(parsedItems)) {
          updateData.itemsJson = JSON.stringify(
            parsedItems.map((it: any) => normalizeOrderItemWithDiscount(it))
          );
        } else {
          updateData.itemsJson = typeof itemsJson === "string" ? itemsJson : JSON.stringify(itemsJson);
        }
      } catch {
        updateData.itemsJson = typeof itemsJson === "string" ? itemsJson : JSON.stringify(itemsJson);
      }
    }
    if (totalCRC !== undefined) updateData.totalCRC = Math.round(Number(totalCRC) || 0);
    if (partsSubtotalCRC !== undefined) updateData.partsSubtotalCRC = Math.round(Number(partsSubtotalCRC) || 0);
    if (laborSubtotalCRC !== undefined) updateData.laborSubtotalCRC = Math.round(Number(laborSubtotalCRC) || 0);
    if (customerName !== undefined) updateData.customerName = customerName;
    if (customerPhone !== undefined) updateData.customerPhone = customerPhone;
    if (guestEmail !== undefined) updateData.guestEmail = guestEmail;
    if (shippingAddress !== undefined) updateData.shippingAddress = shippingAddress;
    if (serviceType !== undefined) updateData.serviceType = serviceType;
    if (paidCurrency !== undefined) {
      updateData.paidCurrency = paidCurrency ? (String(paidCurrency).toUpperCase() === "USD" ? "USD" : "CRC") : null;
    }
    if (body.paymentProofUrl !== undefined) {
      updateData.paymentProofUrl = body.paymentProofUrl ? String(body.paymentProofUrl) : null;
      if (body.paymentProofUrl && String(body.paymentProofUrl).trim() && body.paymentProofUrl !== existingOrder.paymentProofUrl) {
        let currentDocs: any = {};
        try {
          const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
          currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
        } catch {}
        if (!currentDocs.paymentProofSubmittedAt) {
          currentDocs.paymentProofSubmittedAt = new Date().toISOString();
          updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
        }
      }
    } else if (body.bacAuthorizationCode) {
      updateData.paymentProofUrl = `BAC_COMPRA_CLICK_AUTH: ${String(body.bacAuthorizationCode).trim()}`;
    }
    if (body.servicePaymentProofUrl !== undefined) {
      updateData.servicePaymentProofUrl = body.servicePaymentProofUrl ? String(body.servicePaymentProofUrl) : null;
    }
    if (body.installationPaymentProofUrl !== undefined) {
      updateData.installationPaymentProofUrl = body.installationPaymentProofUrl ? String(body.installationPaymentProofUrl) : null;
    }
    if (body.paymentRejectionReason !== undefined) {
      updateData.paymentRejectionReason = body.paymentRejectionReason ? String(body.paymentRejectionReason) : null;
    } else if (body.rejectionReason) {
      updateData.paymentRejectionReason = String(body.rejectionReason);
    } else if (status && status !== "PAYMENT_REJECTED" && existingOrder.paymentRejectionReason) {
      updateData.paymentRejectionReason = null;
    }

    if (installationCostCRC !== undefined) updateData.installationCostCRC = Math.round(Number(installationCostCRC) || 0);
    if (shippingCostCRC !== undefined) updateData.shippingCostCRC = Math.round(Number(shippingCostCRC) || 0);
    if (pickupCostCRC !== undefined) updateData.pickupCostCRC = Math.round(Number(pickupCostCRC) || 0);
    if (body.generateClaimToken === true && !existingOrder.isRedeemed) {
      updateData.claimToken = existingOrder.claimToken || generateSecureClaimToken();
    }
    if (discountType !== undefined) updateData.discountType = discountType;
    if (discountValue !== undefined) {
      const numDisc = Math.round(Number(discountValue) || 0);
      updateData.discountValue = numDisc;

      // STRICT USER REQUIREMENT: Applying a discount requires Master password authorization with rate limiting
      if (numDisc > 0 && numDisc !== existingOrder.discountValue) {
        const forwarded = request.headers.get("x-forwarded-for");
        const ip = forwarded ? forwarded.split(",")[0].trim() : "127.0.0.1";

        const elevation = await verifyMasterElevationPassword({
          ip,
          password: body.masterPassword,
          actorId: auth.session.userId,
          actorEmail: auth.session.email,
          actionDescription: `Autorización de descuento de ₡${numDisc} en pedido ${existingOrder.orderNumber}`,
        });

        if (!elevation.success) {
          return NextResponse.json(
            { success: false, error: elevation.error, retryAfterSeconds: elevation.retryAfterSeconds },
            { status: elevation.status }
          );
        }

        updateData.discountAppliedBy = auth.session.email;
      }
    }
    if (discountReason !== undefined) updateData.discountReason = discountReason;

    // Always compute & persist discountCRC whenever discount fields or partsSubtotalCRC change
    if (
      discountType !== undefined ||
      discountValue !== undefined ||
      body.discountCRC !== undefined ||
      partsSubtotalCRC !== undefined
    ) {
      const effDiscType = String(
        updateData.discountType ?? existingOrder.discountType ?? "NONE"
      ).toUpperCase();
      const effDiscVal =
        effDiscType === "NONE"
          ? 0
          : Math.max(0, Math.round(Number(updateData.discountValue ?? existingOrder.discountValue) || 0));
      const effPartsGross = Math.max(
        0,
        Math.round(Number(updateData.partsSubtotalCRC ?? existingOrder.partsSubtotalCRC) || 0)
      );

      if (effDiscType === "NONE" || effDiscVal <= 0) {
        updateData.discountValue = 0;
        updateData.discountCRC = 0;
      } else if (body.discountCRC !== undefined && Number(body.discountCRC) >= 0) {
        const explicitDisc = Math.round(Number(body.discountCRC));
        updateData.discountCRC = effPartsGross > 0 ? Math.min(effPartsGross, explicitDisc) : explicitDisc;
      } else if (effDiscType === "PERCENTAGE") {
        updateData.discountCRC = Math.round((effPartsGross * Math.min(100, effDiscVal)) / 100);
      } else if (effDiscType === "FIXED") {
        updateData.discountCRC = effPartsGross > 0 ? Math.min(effPartsGross, effDiscVal) : effDiscVal;
      }
    }
    if (notes !== undefined) updateData.notes = notes;
    if (commentsJson !== undefined) updateData.commentsJson = typeof commentsJson === "string" ? commentsJson : JSON.stringify(commentsJson);

    if (body.serviceDocumentsJson !== undefined) {
      updateData.serviceDocumentsJson = typeof body.serviceDocumentsJson === "string" 
        ? body.serviceDocumentsJson 
        : JSON.stringify(body.serviceDocumentsJson);
    }

    // Payment Plan Selection (FULL_100 vs SPLIT_70_30) & live 70%/30% recalculation when totalCRC changes
    if (
      body.paymentPlan !== undefined ||
      body.lastPaymentInitialMode !== undefined ||
      body.lastPaymentInitialValue !== undefined ||
      updateData.totalCRC !== undefined ||
      updateData.installationCostCRC !== undefined ||
      updateData.shippingCostCRC !== undefined ||
      updateData.pickupCostCRC !== undefined
    ) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}

      const effectiveTotalCRC =
        updateData.totalCRC !== undefined
          ? Math.max(0, Math.round(Number(updateData.totalCRC) || 0))
          : existingOrder.totalCRC;
      const effectivePartsNetCRC =
        updateData.partsSubtotalCRC !== undefined || updateData.discountCRC !== undefined
          ? Math.max(
              0,
              Math.round(Number(updateData.partsSubtotalCRC ?? existingOrder.partsSubtotalCRC) || 0) -
                Math.round(Number(updateData.discountCRC ?? existingOrder.discountCRC) || 0)
            )
          : Math.max(0, (existingOrder.partsSubtotalCRC || existingOrder.totalCRC) - (existingOrder.discountCRC || 0));
      const effectiveInstallCRC = Math.max(
        0,
        Math.round(Number(updateData.installationCostCRC ?? existingOrder.installationCostCRC) || 0) +
          Math.round(Number(updateData.laborSubtotalCRC ?? existingOrder.laborSubtotalCRC) || 0)
      );
      const effectiveServiceCRC = Math.max(
        0,
        Math.round(Number(updateData.shippingCostCRC ?? existingOrder.shippingCostCRC) || 0) +
          Math.round(Number(updateData.pickupCostCRC ?? existingOrder.pickupCostCRC) || 0)
      );

      if (body.paymentPlan !== undefined) {
        const rawPlan = String(body.paymentPlan || "").toUpperCase();
        const normalizedPlan: PaymentPlanType =
          rawPlan === "LAST_PAYMENT"
            ? "LAST_PAYMENT"
            : rawPlan === "SPLIT_70_30"
            ? "SPLIT_70_30"
            : "FULL_100";
        currentDocs.paymentPlan = normalizedPlan;
        currentDocs.staffSelectedPaymentPlan = true;

        if (normalizedPlan === "SPLIT_70_30") {
          const freshSplit = computeSplitPaymentAmounts(effectiveTotalCRC);
          const existingSp = extractSplitPayment({ ...existingOrder, serviceDocumentsJson: JSON.stringify(currentDocs) });
          currentDocs.splitPayment = {
            ...createInitialSplitPaymentData(effectiveTotalCRC),
            ...(existingSp || {}),
            enabled: true,
            plan: "SPLIT_70_30",
            depositPercent: 70,
            remainingPercent: 30,
            totalOrderCRC: freshSplit.totalOrderCRC,
            initial70AmountCRC: freshSplit.initial70AmountCRC,
            remaining30AmountCRC: freshSplit.remaining30AmountCRC,
          };
          delete currentDocs.lastPayment;
        } else if (normalizedPlan === "LAST_PAYMENT") {
          const existingLp = extractLastPayment({ ...existingOrder, serviceDocumentsJson: JSON.stringify(currentDocs) });
          const lpMode: LastPaymentInitialMode =
            body.lastPaymentInitialMode !== undefined
              ? String(body.lastPaymentInitialMode).toUpperCase() === "PERCENTAGE"
                ? "PERCENTAGE"
                : "AMOUNT"
              : existingLp?.initialMode || "AMOUNT";
          const lpVal =
            body.lastPaymentInitialValue !== undefined
              ? Math.max(0, Number(body.lastPaymentInitialValue) || 0)
              : existingLp?.initialInputValue || 0;
          const freshLp = computeLastPaymentAmounts({
            partsNetCRC: effectivePartsNetCRC,
            installationCostCRC: effectiveInstallCRC,
            serviceCostCRC: effectiveServiceCRC,
            initialMode: lpMode,
            initialInputValue: lpVal,
          });
          const isStillQuoteOrNoProof =
            String(updateData.status || existingOrder.status || "").toUpperCase() === "COTIZACION" ||
            !(existingOrder.paymentProofUrl && existingOrder.paymentProofUrl.trim());
          currentDocs.lastPayment = {
            ...createInitialLastPaymentData({
              partsNetCRC: effectivePartsNetCRC,
              installationCostCRC: effectiveInstallCRC,
              serviceCostCRC: effectiveServiceCRC,
              initialMode: lpMode,
              initialInputValue: lpVal,
            }),
            ...(existingLp || {}),
            enabled: true,
            plan: "LAST_PAYMENT",
            ...freshLp,
            ...(isStillQuoteOrNoProof
              ? {
                  initialConfirmed: false,
                  initialConfirmedAt: null,
                  initialConfirmedBy: null,
                }
              : {}),
          };
          delete currentDocs.splitPayment;
        } else {
          delete currentDocs.splitPayment;
          delete currentDocs.lastPayment;
        }
        updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      } else {
        const existingSp = extractSplitPayment({ ...existingOrder, serviceDocumentsJson: JSON.stringify(currentDocs) });
        const existingLp = extractLastPayment({ ...existingOrder, serviceDocumentsJson: JSON.stringify(currentDocs) });
        if (existingLp) {
          const lpMode: LastPaymentInitialMode =
            body.lastPaymentInitialMode !== undefined
              ? String(body.lastPaymentInitialMode).toUpperCase() === "PERCENTAGE"
                ? "PERCENTAGE"
                : "AMOUNT"
              : existingLp.initialMode;
          const lpVal =
            body.lastPaymentInitialValue !== undefined
              ? Math.max(0, Number(body.lastPaymentInitialValue) || 0)
              : existingLp.initialInputValue;
          const freshLp = computeLastPaymentAmounts({
            partsNetCRC: effectivePartsNetCRC,
            installationCostCRC: effectiveInstallCRC,
            serviceCostCRC: effectiveServiceCRC,
            initialMode: lpMode,
            initialInputValue: lpVal,
          });
          const isStillQuoteOrNoProof =
            String(updateData.status || existingOrder.status || "").toUpperCase() === "COTIZACION" ||
            !(existingOrder.paymentProofUrl && existingOrder.paymentProofUrl.trim());
          currentDocs.paymentPlan = "LAST_PAYMENT";
          currentDocs.lastPayment = {
            ...existingLp,
            ...freshLp,
            ...(isStillQuoteOrNoProof
              ? {
                  initialConfirmed: false,
                  initialConfirmedAt: null,
                  initialConfirmedBy: null,
                }
              : {}),
          };
          updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
        } else if (existingSp && updateData.totalCRC !== undefined) {
          const freshSplit = computeSplitPaymentAmounts(effectiveTotalCRC);
          currentDocs.paymentPlan = "SPLIT_70_30";
          currentDocs.splitPayment = {
            ...existingSp,
            totalOrderCRC: freshSplit.totalOrderCRC,
            initial70AmountCRC: freshSplit.initial70AmountCRC,
            remaining30AmountCRC: freshSplit.remaining30AmountCRC,
          };
          updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
        }
      }
    }

    // Staff upload / confirmation / rejection of Last Payment Final Consolidated Proof
    if (
      body.lastPaymentFinalProofUrl !== undefined ||
      body.confirmLastPaymentFinal === true ||
      body.rejectLastPaymentFinal === true
    ) {
      const existingLp = extractLastPayment(
        updateData.serviceDocumentsJson ? { ...existingOrder, serviceDocumentsJson: updateData.serviceDocumentsJson } : existingOrder
      );
      if (existingLp) {
        let currentDocs: any = {};
        try {
          const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
          currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
        } catch {}
        const nextLp: any = {
          ...existingLp,
          ...(currentDocs.lastPayment || {}),
        };
        if (body.lastPaymentFinalProofUrl !== undefined) {
          nextLp.finalProofUrl = body.lastPaymentFinalProofUrl ? String(body.lastPaymentFinalProofUrl).trim() : null;
          if (nextLp.finalProofUrl) {
            nextLp.finalPaidAt = nextLp.finalPaidAt || new Date().toISOString();
            nextLp.finalRejected = false;
            nextLp.finalRejectionReason = null;
          }
        }
        if (body.confirmLastPaymentFinal === true) {
          if ((existingLp.finalBalanceCRC || 0) > 0 && !mergedDestinations.LAST_FINAL) {
            return missingDestinationResponse("LAST_FINAL");
          }
          nextLp.finalConfirmed = true;
          nextLp.finalConfirmedAt = new Date().toISOString();
          nextLp.finalConfirmedBy = auth.session.email || auth.session.role;
          nextLp.finalRejected = false;
          nextLp.finalRejectionReason = null;
          nextLp.initialConfirmed = true;
          // Also mark bundled installation & service as paid/confirmed so no separate proof is requested
          currentDocs.installationPaymentConfirmed = true;
          currentDocs.installationPaymentConfirmedAt = new Date().toISOString();
          currentDocs.installationPaymentConfirmedBy = auth.session.email || auth.session.role;
          currentDocs.servicePaymentConfirmed = true;
          currentDocs.servicePaymentConfirmedAt = new Date().toISOString();
          currentDocs.servicePaymentConfirmedBy = auth.session.email || auth.session.role;
        }
        if (body.rejectLastPaymentFinal === true) {
          nextLp.finalConfirmed = false;
          nextLp.finalRejected = true;
          nextLp.finalRejectedAt = new Date().toISOString();
          nextLp.finalRejectedBy = auth.session.email || auth.session.role;
          nextLp.finalRejectionReason = String(body.lastPaymentFinalRejectionReason || "").trim() || "Comprobante final rechazado";
        }
        currentDocs.paymentPlan = "LAST_PAYMENT";
        currentDocs.lastPayment = nextLp;
        updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      }
    }
    // Backdoor-only Hacienda registration toggle (determines IVA & Renta vs full tax-free profit)
    if (body.haciendaRegistered !== undefined) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      const nextBool = Boolean(body.haciendaRegistered);
      currentDocs.haciendaRegistered = nextBool;
      currentDocs.haciendaUpdatedAt = new Date().toISOString();
      currentDocs.haciendaUpdatedBy = auth.session.email || auth.session.role;
      // Sync tranche overrides too when toggling global switch
      if (currentDocs.staffFinanceUn?.trancheHacienda) {
        currentDocs.staffFinanceUn = {
          ...currentDocs.staffFinanceUn,
          trancheHacienda: {
            initial70: nextBool,
            remaining30: nextBool,
            lpInitial: nextBool,
            lpFinal: nextBool,
          },
        };
      }
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }

    // Backdoor-only (*un) Per-Tranche Factura Electrónica / Hacienda toggles (70% vs 30%, Last Payment Initial vs Final)
    if (body.trancheHacienda && typeof body.trancheHacienda === "object") {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      const prevSf =
        currentDocs.staffFinanceUn && typeof currentDocs.staffFinanceUn === "object"
          ? { ...currentDocs.staffFinanceUn }
          : {};
      const prevTr =
        prevSf.trancheHacienda && typeof prevSf.trancheHacienda === "object"
          ? { ...prevSf.trancheHacienda }
          : {};
      const incoming = body.trancheHacienda;
      if (typeof incoming.initial70 === "boolean") prevTr.initial70 = incoming.initial70;
      if (typeof incoming.remaining30 === "boolean") prevTr.remaining30 = incoming.remaining30;
      if (typeof incoming.lpInitial === "boolean") prevTr.lpInitial = incoming.lpInitial;
      if (typeof incoming.lpFinal === "boolean") prevTr.lpFinal = incoming.lpFinal;

      prevSf.trancheHacienda = prevTr;
      currentDocs.staffFinanceUn = prevSf;
      // Keep top-level haciendaRegistered synced (true if any active tranche is declared)
      const spCheck = extractSplitPayment({ ...existingOrder, serviceDocumentsJson: JSON.stringify(currentDocs) });
      const lpCheck = extractLastPayment({ ...existingOrder, serviceDocumentsJson: JSON.stringify(currentDocs) });
      if (spCheck) {
        currentDocs.haciendaRegistered = Boolean(prevTr.initial70 || prevTr.remaining30);
      } else if (lpCheck) {
        currentDocs.haciendaRegistered = Boolean(prevTr.lpInitial || prevTr.lpFinal);
      }
      currentDocs.haciendaUpdatedAt = new Date().toISOString();
      currentDocs.haciendaUpdatedBy = auth.session.email || auth.session.role;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }

    // Backdoor-only (*un) Final Payout Amount Override (e.g., cash rounding ₡325,470 -> ₡325,000; client order.totalCRC untouched)
    if (body.finalPayoutOverrideCRC !== undefined || body.finalPayoutNote !== undefined) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      const prevSf =
        currentDocs.staffFinanceUn && typeof currentDocs.staffFinanceUn === "object"
          ? { ...currentDocs.staffFinanceUn }
          : {};

      if (body.finalPayoutOverrideCRC !== undefined) {
        if (body.finalPayoutOverrideCRC === null || body.finalPayoutOverrideCRC === "") {
          delete prevSf.finalPayoutOverrideCRC;
          delete prevSf.finalPayoutNote;
          prevSf.finalPayoutUpdatedAt = new Date().toISOString();
          prevSf.finalPayoutUpdatedBy = auth.session.email || auth.session.role;
        } else {
          const parsedAmt = Math.round(Number(body.finalPayoutOverrideCRC));
          if (Number.isFinite(parsedAmt) && parsedAmt >= 0) {
            prevSf.finalPayoutOverrideCRC = parsedAmt;
            prevSf.finalPayoutUpdatedAt = new Date().toISOString();
            prevSf.finalPayoutUpdatedBy = auth.session.email || auth.session.role;
          }
        }
      }
      if (body.finalPayoutNote !== undefined && prevSf.finalPayoutOverrideCRC !== undefined) {
        const cleanNote = String(body.finalPayoutNote || "").trim().slice(0, 200);
        prevSf.finalPayoutNote = cleanNote || null;
      }

      currentDocs.staffFinanceUn = prevSf;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }

    // Backdoor-only (*un) Payment Destination account recording (for future Accounts Balance ledger)
    if (
      body.paymentDestination !== undefined ||
      body.paymentDestinations !== undefined ||
      body.primaryPaymentDestination !== undefined ||
      body.remaining30PaymentDestination !== undefined ||
      body.lastFinalPaymentDestination !== undefined ||
      body.servicePaymentDestination !== undefined ||
      body.installationPaymentDestination !== undefined
    ) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      const prevSf =
        currentDocs.staffFinanceUn && typeof currentDocs.staffFinanceUn === "object"
          ? { ...currentDocs.staffFinanceUn }
          : {};
      const prevDests =
        prevSf.paymentDestinations && typeof prevSf.paymentDestinations === "object"
          ? { ...prevSf.paymentDestinations }
          : {};
      const nowIso = new Date().toISOString();
      const actor = auth.session.email || auth.session.role;

      const setDest = (stage: PaymentStageKey, rawAcc: unknown, amountCRC?: unknown, currency?: unknown) => {
        if (rawAcc === null || rawAcc === "") {
          delete prevDests[stage];
          return;
        }
        const norm = normalizePaymentDestinationId(rawAcc);
        if (!norm) return;
        const amtNum =
          amountCRC !== undefined && amountCRC !== null && Number.isFinite(Number(amountCRC))
            ? Math.max(0, Math.round(Number(amountCRC)))
            : prevDests[stage]?.amountCRC;
        prevDests[stage] = {
          accountId: norm,
          amountCRC: amtNum,
          currency:
            currency === "USD" || currency === "CRC"
              ? currency
              : norm === "MERAKI_USA_BANK" || norm === "PAYPAL"
              ? "USD"
              : "CRC",
          recordedAt: nowIso,
          recordedBy: actor,
        };
      };

      if (body.paymentDestination && typeof body.paymentDestination === "object") {
        const st = String(body.paymentDestination.stage || "").toUpperCase() as PaymentStageKey;
        if (["PRIMARY", "REMAINING_30", "LAST_FINAL", "SERVICE", "INSTALLATION"].includes(st)) {
          setDest(st, body.paymentDestination.accountId, body.paymentDestination.amountCRC, body.paymentDestination.currency);
        }
      }
      if (body.paymentDestinations && typeof body.paymentDestinations === "object") {
        for (const [k, v] of Object.entries(body.paymentDestinations)) {
          const st = String(k).toUpperCase() as PaymentStageKey;
          if (!["PRIMARY", "REMAINING_30", "LAST_FINAL", "SERVICE", "INSTALLATION"].includes(st)) continue;
          if (typeof v === "string" || v === null) {
            setDest(st, v);
          } else if (v && typeof v === "object") {
            setDest(st, (v as any).accountId, (v as any).amountCRC, (v as any).currency);
          }
        }
      }
      if (body.primaryPaymentDestination !== undefined) setDest("PRIMARY", body.primaryPaymentDestination);
      if (body.remaining30PaymentDestination !== undefined) setDest("REMAINING_30", body.remaining30PaymentDestination);
      if (body.lastFinalPaymentDestination !== undefined) setDest("LAST_FINAL", body.lastFinalPaymentDestination);
      if (body.servicePaymentDestination !== undefined) setDest("SERVICE", body.servicePaymentDestination);
      if (body.installationPaymentDestination !== undefined) setDest("INSTALLATION", body.installationPaymentDestination);

      prevSf.paymentDestinations = prevDests;
      currentDocs.staffFinanceUn = prevSf;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }

    // Backdoor-only Installation 100% Profit toggle (default true: owner does install with ₡0 worker labour deducted)
    if (body.installationFullProfit !== undefined) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      currentDocs.installationFullProfit = Boolean(body.installationFullProfit);
      currentDocs.installationFullProfitUpdatedAt = new Date().toISOString();
      currentDocs.installationFullProfitUpdatedBy = auth.session.email || auth.session.role;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }

    // Last Payment installation cost & hours synchronization (auto-summed from products & combos, with optional manual staff override)
    if (
      body.lastPaymentInstallCostCRC !== undefined ||
      body.lastPaymentTotalInstallCRC !== undefined ||
      body.lastPaymentEstimatedHours !== undefined ||
      body.lastPaymentManualOverride !== undefined ||
      body.paymentPlan === "LAST_PAYMENT" ||
      body.items !== undefined ||
      body.itemsJson !== undefined
    ) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}

      const effectiveItemsJson = updateData.itemsJson ?? existingOrder.itemsJson;
      const isLastPaymentActive =
        currentDocs.paymentPlan === "LAST_PAYMENT" ||
        currentDocs.lastPayment?.enabled === true;

      if (
        isLastPaymentActive ||
        body.lastPaymentInstallCostCRC !== undefined ||
        body.lastPaymentTotalInstallCRC !== undefined ||
        body.lastPaymentEstimatedHours !== undefined ||
        body.lastPaymentManualOverride !== undefined
      ) {
        const { summary: dbInstallSummary } = await computeOrderInstallationSummaryFromDb({
          itemsJson: effectiveItemsJson,
          installationCostCRC: updateData.installationCostCRC ?? existingOrder.installationCostCRC,
          laborSubtotalCRC: updateData.laborSubtotalCRC ?? existingOrder.laborSubtotalCRC,
          serviceDocumentsJson: currentDocs,
        });

        const explicitManualFlag =
          body.lastPaymentManualOverride !== undefined
            ? Boolean(body.lastPaymentManualOverride)
            : Boolean(currentDocs.lastPayment?.manualInstallOverride);

        let finalTotalInstallCRC = dbInstallSummary.autoTotalInstallationCRC;
        let finalIncludedInstallCRC = dbInstallSummary.autoIncludedInstallationCRC;
        let finalPayableInstallCRC = dbInstallSummary.autoExtraPayableInstallationCRC;
        let finalEstimatedHours = dbInstallSummary.autoEstimatedHours;

        if (explicitManualFlag) {
          const manualTotalInput =
            body.lastPaymentTotalInstallCRC !== undefined
              ? Math.max(0, Math.round(Number(body.lastPaymentTotalInstallCRC) || 0))
              : body.lastPaymentInstallCostCRC !== undefined
              ? Math.max(0, Math.round(Number(body.lastPaymentInstallCostCRC) || 0))
              : typeof currentDocs.lastPayment?.totalInstallationValueCRC === "number"
              ? Math.max(0, Math.round(currentDocs.lastPayment.totalInstallationValueCRC))
              : dbInstallSummary.autoTotalInstallationCRC;

          finalTotalInstallCRC = manualTotalInput;
          finalIncludedInstallCRC = Math.min(manualTotalInput, dbInstallSummary.autoIncludedInstallationCRC);
          finalPayableInstallCRC =
            body.lastPaymentInstallCostCRC !== undefined && body.lastPaymentTotalInstallCRC !== undefined
              ? Math.max(0, Math.round(Number(body.lastPaymentInstallCostCRC) || 0))
              : Math.max(0, manualTotalInput - finalIncludedInstallCRC);

          if (body.lastPaymentEstimatedHours !== undefined) {
            finalEstimatedHours = Math.max(
              0,
              Math.round((Number(body.lastPaymentEstimatedHours) || 0) * 10) / 10
            );
          } else if (
            typeof currentDocs.lastPayment?.estimatedInstallHours === "number" &&
            currentDocs.lastPayment.estimatedInstallHours > 0
          ) {
            finalEstimatedHours = currentDocs.lastPayment.estimatedInstallHours;
          }
        }

        updateData.installationCostCRC = finalPayableInstallCRC;
        currentDocs.installationDurationMinutes = Math.round(finalEstimatedHours * 60);

        if (currentDocs.lastPayment && typeof currentDocs.lastPayment === "object") {
          const lpParts =
            updateData.partsSubtotalCRC !== undefined || updateData.discountCRC !== undefined
              ? Math.max(
                  0,
                  Math.round(Number(updateData.partsSubtotalCRC ?? existingOrder.partsSubtotalCRC) || 0) -
                    Math.round(Number(updateData.discountCRC ?? existingOrder.discountCRC) || 0)
                )
              : Number(currentDocs.lastPayment.totalPartsCRC) ||
                Math.max(
                  0,
                  (existingOrder.partsSubtotalCRC || existingOrder.totalCRC) -
                    (existingOrder.discountCRC || 0)
                );
          const lpService =
            Math.max(
              0,
              Math.round(Number(updateData.shippingCostCRC ?? existingOrder.shippingCostCRC) || 0) +
                Math.round(Number(updateData.pickupCostCRC ?? existingOrder.pickupCostCRC) || 0)
            ) || Number(currentDocs.lastPayment.serviceCostCRC) || 0;

          const freshLp = computeLastPaymentAmounts({
            partsNetCRC: lpParts,
            installationCostCRC: finalPayableInstallCRC,
            serviceCostCRC: lpService,
            initialMode: currentDocs.lastPayment.initialMode || "AMOUNT",
            initialInputValue: currentDocs.lastPayment.initialInputValue ?? 0,
          });
          currentDocs.lastPayment = {
            ...currentDocs.lastPayment,
            ...freshLp,
            totalInstallationValueCRC: finalTotalInstallCRC,
            includedInstallationValueCRC: finalIncludedInstallCRC,
            manualInstallOverride: explicitManualFlag,
            estimatedInstallHours: finalEstimatedHours > 0 ? finalEstimatedHours : null,
          };
        }
        updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      }
    }

    if (body.proformaDeliveryEstimate !== undefined || body.proformaCustomConditions !== undefined) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      const existingProforma =
        currentDocs.proforma && typeof currentDocs.proforma === "object"
          ? { ...currentDocs.proforma }
          : {};
      if (body.proformaDeliveryEstimate !== undefined) {
        const cleanDelivery = String(body.proformaDeliveryEstimate || "").trim().slice(0, 160);
        existingProforma.deliveryEstimate = cleanDelivery || null;
      }
      if (body.proformaCustomConditions !== undefined) {
        const cleanConditions = String(body.proformaCustomConditions || "").trim().slice(0, 1500);
        existingProforma.customConditions = cleanConditions || null;
      }
      existingProforma.updatedAt = new Date().toISOString();
      currentDocs.proforma = existingProforma;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }

    // Factura Electrónica (Hacienda CR) — Staff can add/edit in COTIZACION or any active state
    if (body.requiresElectronicInvoice !== undefined) {
      const reqFactura = Boolean(body.requiresElectronicInvoice);
      updateData.requiresElectronicInvoice = reqFactura;
      const effectiveTotalCRC =
        updateData.totalCRC !== undefined
          ? Math.max(0, Math.round(Number(updateData.totalCRC) || 0))
          : Math.max(0, Number(existingOrder.totalCRC) || 0);

      if (reqFactura) {
        const raw =
          typeof body.electronicInvoice === "object" && body.electronicInvoice !== null
            ? body.electronicInvoice
            : null;
        if (raw && (String(raw.companyName || "").trim() || String(raw.idNumber || "").trim())) {
          const sanitized = {
            companyName: String(raw.companyName || "").trim().slice(0, 180),
            idType: String(raw.idType || "JURIDICA").trim().toUpperCase().slice(0, 20),
            idNumber: String(raw.idNumber || "").trim().slice(0, 40),
            email: String(raw.email || "").trim().slice(0, 160),
            phone: String(raw.phone || "").trim().slice(0, 40),
            economicActivity: String(raw.economicActivity || "").trim().slice(0, 180) || null,
            details: String(raw.details || "").trim().slice(0, 500) || null,
          };
          updateData.electronicInvoiceJson = JSON.stringify(sanitized);
        }
        updateData.taxCRC = Math.round(effectiveTotalCRC - effectiveTotalCRC / 1.13);
      } else {
        updateData.electronicInvoiceJson = null;
        updateData.taxCRC = 0;
      }
    } else if (updateData.totalCRC !== undefined && existingOrder.requiresElectronicInvoice) {
      const effectiveTotalCRC = Math.max(0, Math.round(Number(updateData.totalCRC) || 0));
      updateData.taxCRC = Math.round(effectiveTotalCRC - effectiveTotalCRC / 1.13);
    }
    if (body.confirmServicePayment === true) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      currentDocs.servicePaymentConfirmed = true;
      currentDocs.servicePaymentConfirmedAt = new Date().toISOString();
      currentDocs.servicePaymentConfirmedBy = auth.session.email || auth.session.role;
      currentDocs.servicePaymentRejected = false;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }
    if (body.confirmInstallationPayment === true) {
      const { summary: instConfirmSummary } = await computeOrderInstallationSummaryFromDb({
        itemsJson: existingOrder.itemsJson,
        installationCostCRC: existingOrder.installationCostCRC,
        laborSubtotalCRC: existingOrder.laborSubtotalCRC,
        serviceDocumentsJson: existingOrder.serviceDocumentsJson,
      });
      const instPayable = Math.max(
        instConfirmSummary.extraPayableInstallationCRC,
        Number(existingOrder.installationCostCRC) || 0,
        Number(existingOrder.laborSubtotalCRC) || 0
      );
      if (instPayable > 0 && !mergedDestinations.INSTALLATION) {
        return missingDestinationResponse("INSTALLATION");
      }
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" 
          ? JSON.parse(baseDoc) 
          : (baseDoc || {});
      } catch {}
      currentDocs.installationPaymentConfirmed = true;
      currentDocs.installationPaymentConfirmedAt = new Date().toISOString();
      currentDocs.installationPaymentConfirmedBy = auth.session.email || auth.session.role;
      currentDocs.installationPaymentRejected = false;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }

    // Staff upload of 30% remaining payment proof (preserves paymentProofUrl for 70% deposit!)
    if (body.remaining30ProofUrl !== undefined) {
      const splitData = extractSplitPayment(existingOrder);
      if (splitData) {
        let currentDocs: any = {};
        try {
          const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
          currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
        } catch {}
        currentDocs.paymentPlan = "SPLIT_70_30";
        currentDocs.splitPayment = {
          ...splitData,
          ...(currentDocs.splitPayment || {}),
          remaining30ProofUrl: body.remaining30ProofUrl ? String(body.remaining30ProofUrl) : null,
          remaining30PaidAt: body.remaining30ProofUrl ? new Date().toISOString() : null,
          remaining30Rejected: false,
          remaining30RejectionReason: null,
        };
        updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      }
    }

    // Confirm 30% remaining balance payment (explicit flag or advancing out of REMAINING_30_PAYMENT with proof)
    const existingSplitForConfirm = extractSplitPayment(existingOrder);
    const prevUpperPreConfirm = String(existingOrder.status || "").toUpperCase();
    const targetUpperPreConfirm = status !== undefined ? String(status).toUpperCase() : prevUpperPreConfirm;
    const isAdvancingPastRem30 =
      Boolean(existingSplitForConfirm) &&
      !existingSplitForConfirm?.remaining30Confirmed &&
      (prevUpperPreConfirm === "REMAINING_30_PAYMENT" ||
        (prevUpperPreConfirm === "PAYMENT_REJECTED" &&
          (() => {
            try {
              const d =
                typeof existingOrder.serviceDocumentsJson === "string"
                  ? JSON.parse(existingOrder.serviceDocumentsJson)
                  : existingOrder.serviceDocumentsJson;
              return d?.rejectionPaymentType === "REMAINING_30";
            } catch {
              return false;
            }
          })())) &&
      targetUpperPreConfirm !== "REMAINING_30_PAYMENT" &&
      targetUpperPreConfirm !== "PAYMENT_REJECTED" &&
      targetUpperPreConfirm !== "CANCELLED";

    const isConfirmingRemaining30Payment =
      Boolean(existingSplitForConfirm) &&
      (body.confirmRemaining30Payment === true || isAdvancingPastRem30);

    if (isConfirmingRemaining30Payment && existingSplitForConfirm) {
      const effectiveProof30 =
        body.remaining30ProofUrl !== undefined
          ? body.remaining30ProofUrl
          : existingSplitForConfirm.remaining30ProofUrl;
      if (!effectiveProof30 || !String(effectiveProof30).trim()) {
        return NextResponse.json(
          {
            success: false,
            error: "No se puede confirmar el 30% restante: se requiere adjuntar el comprobante de pago del 30%.",
          },
          { status: 400 }
        );
      }
      if ((existingSplitForConfirm.remaining30AmountCRC || 0) > 0 && !mergedDestinations.REMAINING_30) {
        return missingDestinationResponse("REMAINING_30");
      }
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      currentDocs.paymentPlan = "SPLIT_70_30";
      currentDocs.splitPayment = {
        ...existingSplitForConfirm,
        ...(currentDocs.splitPayment || {}),
        remaining30ProofUrl: String(effectiveProof30),
        remaining30Confirmed: true,
        remaining30ConfirmedAt: new Date().toISOString(),
        remaining30ConfirmedBy: auth.session.email || auth.session.role,
        remaining30Rejected: false,
        remaining30RejectionReason: null,
        remaining30ReceiptEmailSent: true,
        remaining30ReceiptEmailSentAt: new Date().toISOString(),
      };
      currentDocs.paymentCorrected = false;
      currentDocs.hasNewProofToReview = false;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      if (status === undefined) {
        updateData.status = "PROGRAM_SERVICE";
      }
    }

    if (body.rejectPaymentType === "REMAINING_30") {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      const sp = extractSplitPayment(existingOrder);
      currentDocs.splitPayment = {
        ...(sp || {}),
        ...(currentDocs.splitPayment || {}),
        remaining30Rejected: true,
        remaining30RejectedAt: new Date().toISOString(),
        remaining30RejectedBy: auth.session.email || auth.session.role,
        remaining30RejectionReason: body.paymentRejectionReason || "",
        remaining30Confirmed: false,
      };
      currentDocs.paymentCorrected = false;
      currentDocs.hasNewProofToReview = false;
      currentDocs.preRejectionStatus = "REMAINING_30_PAYMENT";
      currentDocs.rejectionPaymentType = "REMAINING_30";
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      updateData.status = "PAYMENT_REJECTED";
      if (body.paymentRejectionReason) {
        updateData.paymentRejectionReason = `[Saldo 30% Rechazado]: ${body.paymentRejectionReason}`;
      }
    } else if (body.rejectPaymentType === "SERVICE") {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      currentDocs.servicePaymentRejected = true;
      currentDocs.servicePaymentRejectedAt = new Date().toISOString();
      currentDocs.servicePaymentRejectedBy = auth.session.email || auth.session.role;
      currentDocs.servicePaymentRejectionReason = body.paymentRejectionReason || "";
      currentDocs.servicePaymentConfirmed = false;
      currentDocs.paymentCorrected = false;
      currentDocs.hasNewProofToReview = false;
      currentDocs.preRejectionStatus = existingOrder.status !== "PAYMENT_REJECTED" ? existingOrder.status : (currentDocs.preRejectionStatus || "CONFIRM_SERVICE_PAYMENT");
      currentDocs.rejectionPaymentType = "SERVICE";
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      updateData.status = "PAYMENT_REJECTED";
      if (body.paymentRejectionReason) {
        updateData.paymentRejectionReason = `[Servicio Rechazado]: ${body.paymentRejectionReason}`;
      }
    } else if (body.rejectPaymentType === "INSTALLATION") {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      currentDocs.installationPaymentRejected = true;
      currentDocs.installationPaymentRejectedAt = new Date().toISOString();
      currentDocs.installationPaymentRejectedBy = auth.session.email || auth.session.role;
      currentDocs.installationPaymentRejectionReason = body.paymentRejectionReason || "";
      currentDocs.installationPaymentConfirmed = false;
      currentDocs.paymentCorrected = false;
      currentDocs.hasNewProofToReview = false;
      currentDocs.preRejectionStatus = existingOrder.status !== "PAYMENT_REJECTED" ? existingOrder.status : (currentDocs.preRejectionStatus || "INSTALLATION_PAYMENT");
      currentDocs.rejectionPaymentType = "INSTALLATION";
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      updateData.status = "PAYMENT_REJECTED";
      if (body.paymentRejectionReason) {
        updateData.paymentRejectionReason = `[Instalación Rechazada]: ${body.paymentRejectionReason}`;
      }
    } else if (body.status === "PAYMENT_REJECTED" || body.rejectPaymentType === "ORDER") {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      currentDocs.orderPaymentRejected = true;
      currentDocs.orderPaymentRejectedAt = new Date().toISOString();
      currentDocs.orderPaymentRejectedBy = auth.session.email || auth.session.role;
      currentDocs.orderPaymentRejectionReason = body.paymentRejectionReason || "";
      currentDocs.paymentCorrected = false;
      currentDocs.hasNewProofToReview = false;
      if (!currentDocs.preRejectionStatus || existingOrder.status !== "PAYMENT_REJECTED") {
        currentDocs.preRejectionStatus = existingOrder.status !== "PAYMENT_REJECTED" ? existingOrder.status : (currentDocs.preRejectionStatus || "PAYMENT_CONFIRMATION");
      }
      currentDocs.rejectionPaymentType = "ORDER";
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      updateData.status = "PAYMENT_REJECTED";
    }

    if (status && status !== "PAYMENT_REJECTED" && existingOrder.status === "PAYMENT_REJECTED") {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      currentDocs.orderPaymentRejected = false;
      currentDocs.servicePaymentRejected = false;
      currentDocs.installationPaymentRejected = false;
      currentDocs.paymentCorrected = false;
      currentDocs.hasNewProofToReview = false;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      updateData.paymentRejectionReason = null;
    }

    const prevStatusUpper = String(existingOrder.status || "").toUpperCase();
    const targetStatusUpper = status !== undefined ? String(status).toUpperCase() : prevStatusUpper;

    const isConfirmingOrderPayment =
      (prevStatusUpper === "PAYMENT_CONFIRMATION" &&
        targetStatusUpper !== "PAYMENT_CONFIRMATION" &&
        targetStatusUpper !== "PAYMENT_REJECTED" &&
        targetStatusUpper !== "CANCELLED") ||
      body.confirmOrderPayment === true;

    let shouldSendReceiptEmail = false;
    if (isConfirmingOrderPayment) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      if (currentDocs.splitPayment && typeof currentDocs.splitPayment === "object") {
        currentDocs.splitPayment.initial70Confirmed = true;
        currentDocs.splitPayment.initial70ConfirmedAt = new Date().toISOString();
        currentDocs.splitPayment.initial70ConfirmedBy = auth.session.email || auth.session.role;
        updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
      }
      if (!currentDocs.receiptEmailSent) {
        currentDocs.receiptEmailSent = true;
        currentDocs.receiptEmailSentAt = new Date().toISOString();
        updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
        shouldSendReceiptEmail = true;
      }
    }
    if (body.orderPartsCostCRC !== undefined) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      currentDocs.orderPartsCostCRC = Math.max(0, Math.round(Number(body.orderPartsCostCRC) || 0));
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }
    if (body.purchaseProofUrls !== undefined) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      const urls = Array.isArray(body.purchaseProofUrls)
        ? body.purchaseProofUrls.filter((u: any) => typeof u === "string" && u.trim().length > 0)
        : [];
      currentDocs.purchaseProofUrls = urls;
      currentDocs.purchaseProofsCount = urls.length;
      currentDocs.purchaseProofsUpdatedAt = new Date().toISOString();
      currentDocs.purchaseProofsUpdatedBy = auth.session.email || auth.session.role;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }
    if (body.addPurchaseProofUrl) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      const existingUrls: string[] = Array.isArray(currentDocs.purchaseProofUrls) ? [...currentDocs.purchaseProofUrls] : [];
      if (!existingUrls.includes(body.addPurchaseProofUrl)) {
        existingUrls.push(body.addPurchaseProofUrl);
      }
      currentDocs.purchaseProofUrls = existingUrls;
      currentDocs.purchaseProofsCount = existingUrls.length;
      currentDocs.purchaseProofsUpdatedAt = new Date().toISOString();
      currentDocs.purchaseProofsUpdatedBy = auth.session.email || auth.session.role;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }
    if (body.removePurchaseProofUrl) {
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      const existingUrls: string[] = Array.isArray(currentDocs.purchaseProofUrls) ? currentDocs.purchaseProofUrls : [];
      currentDocs.purchaseProofUrls = existingUrls.filter((u: string) => u !== body.removePurchaseProofUrl);
      currentDocs.purchaseProofsCount = currentDocs.purchaseProofUrls.length;
      currentDocs.purchaseProofsUpdatedAt = new Date().toISOString();
      currentDocs.purchaseProofsUpdatedBy = auth.session.email || auth.session.role;
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);
    }

    if (body.installationDurationMinutes !== undefined) {
      const newDurationMin = Math.max(15, Math.round(Number(body.installationDurationMinutes) || 60));
      let currentDocs: any = {};
      try {
        const baseDoc = updateData.serviceDocumentsJson || existingOrder.serviceDocumentsJson;
        currentDocs = typeof baseDoc === "string" ? JSON.parse(baseDoc) : (baseDoc || {});
      } catch {}
      currentDocs.installationDurationMinutes = newDurationMin;
      currentDocs.estimatedInstallationHours = Number((newDurationMin / 60).toFixed(1));
      currentDocs.installationDurationSetBy = auth.session.email || auth.session.role;
      currentDocs.installationDurationSetAt = new Date().toISOString();
      updateData.serviceDocumentsJson = JSON.stringify(currentDocs);

      // If there's an existing active ServiceSchedule for this order, recalculate its duration and blocked ranges
      try {
        const schedule = await prisma.serviceSchedule.findFirst({
          where: {
            OR: [
              { orderId: existingOrder.id },
              { orderId: existingOrder.orderNumber },
            ],
          },
        });
        if (schedule) {
          const isHomeInstall = schedule.serviceType === "HOME_INSTALL" || existingOrder.serviceType === "HOME_INSTALL";
          const isPickup = schedule.serviceType === "PICKUP" || existingOrder.serviceType === "PICKUP" || existingOrder.serviceType === "UTV_PICKUP";
          
          if (isHomeInstall) {
            // Home installs block full day: 8:00 AM (480) to 8:00 PM (1200)
            await prisma.serviceSchedule.update({
              where: { id: schedule.id },
              data: {
                installationDurationMin: newDurationMin,
                durationMinutes: 720,
                blockedStartMin: 480,
                blockedEndMin: 1200,
                carryoverNextDayMinutes: 0,
                carryoverDate: null,
              },
            });
          } else {
            // Workshop installation
            const startMin = schedule.timeMinutes || 480;
            const travelMin = schedule.travelDurationMin || 0;
            const workshopArrivalMin = isPickup ? (startMin + travelMin + 30) : startMin;
            const finishMin = workshopArrivalMin + newDurationMin + 30; // 30 min buffer
            
            let carryoverMin = 0;
            let carryoverDateStr: string | null = null;
            let effectiveBlockedEndMin = finishMin;
            
            // Closing time is 20:00 (1200 min)
            if (finishMin > 1200) {
              carryoverMin = finishMin - 1200;
              effectiveBlockedEndMin = 1200;
              const schedDate = new Date(`${schedule.date}T00:00:00`);
              schedDate.setDate(schedDate.getDate() + 1);
              carryoverDateStr = schedDate.toISOString().split("T")[0];
            }

            await prisma.serviceSchedule.update({
              where: { id: schedule.id },
              data: {
                installationDurationMin: newDurationMin,
                durationMinutes: newDurationMin,
                workshopArrivalMinutes: workshopArrivalMin,
                blockedEndMin: effectiveBlockedEndMin,
                carryoverNextDayMinutes: carryoverMin,
                carryoverDate: carryoverDateStr,
              },
            });
          }
        }
      } catch (schedErr) {
        console.error("[UPDATE_SERVICE_SCHEDULE_DURATION_ERROR]:", schedErr);
      }
    }

    if (body.isCertified !== undefined) {
      updateData.isCertified = Boolean(body.isCertified);
    }
    if (body.zxzCertificationJson !== undefined) {
      updateData.zxzCertificationJson = typeof body.zxzCertificationJson === "string"
        ? body.zxzCertificationJson
        : JSON.stringify(body.zxzCertificationJson);
    }

    // AUTOMATIC ZXZ CERTIFICATION PRODUCT:
    // Timing rule: attached only strictly AFTER the state 'en taller para revision' (IN_WAREHOUSE_CHECK)
    const stagesAfterWarehouseCheck = [
      "REMAINING_30_PAYMENT",
      "PROGRAM_SERVICE",
      "CONFIRM_SERVICE_PAYMENT",
      "WAITING_ON_DELIVERY",
      "PICKUP_DATE_SET",
      "HOME_INSTALL_SET",
      "INSTALLING",
      "INSTALLATION_PAYMENT",
      "READY_TO_SET_RETURN_DATE",
      "READY_FOR_PICKUP",
      "READY_TO_PICK_UP",
      "COMPLETED"
    ];

    const effectiveNextStatus = updateData.status || status;
    const isTargetAfterWarehouseCheck = effectiveNextStatus && stagesAfterWarehouseCheck.includes(String(effectiveNextStatus).toUpperCase());
    const shouldAutoAttachCert = (!existingOrder.isCertified || !existingOrder.zxzCertificationJson) && (isTargetAfterWarehouseCheck || body.attachCertification === true);

    if (shouldAutoAttachCert) {
      let itemsList: any[] = [];
      try {
        const raw = existingOrder.itemsJson || itemsJson;
        itemsList = typeof raw === "string" ? JSON.parse(raw) : (raw || []);
      } catch {}

      const certNumber = `ZXZ-CERT-${existingOrder.orderNumber.replace(/[^A-Za-z0-9]/g, "")}`;
      const certData = {
        certificationNumber: certNumber,
        certifiedAt: new Date().toISOString(),
        certifiedBy: auth.session.email || "Staff Técnico ZxZ Mods",
        inspectorRole: auth.session.role,
        status: "VERIFIED_OK",
        warehouseLocation: "Taller & Bodega Central ZxZ Mods, Alajuela, Costa Rica",
        inspectionSummary: "Mercadería recibida de importación e inspeccionada en bodega técnica. Se verificó la integridad física de los componentes, sellos de fábrica, códigos de parte y accesorios de montaje. Certificado de conformidad aprobado sin defectos.",
        itemsVerified: Array.isArray(itemsList) ? itemsList.map((it: any) => ({
          name: it.title || it.name || "Pieza / Componente ZxZ",
          sku: it.sku || "N/A",
          quantity: it.quantity || 1,
          condition: "EXCELLENT_NEW",
          sealed: true,
          verified: true,
        })) : [],
      };

      updateData.isCertified = true;
      updateData.zxzCertificationJson = JSON.stringify(certData);
    }

    updateData.updatedAt = new Date();

    const updatedOrder = await prisma.order.update({
      where: { id: orderId },
      data: updateData,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            phoneNumber: true,
          },
        },
      },
    });

    // Record audit trail
    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "UPDATE_ORDER_STATUS",
      entityType: "ORDER",
      entityId: orderId,
      oldData: {
        status: existingOrder.status,
        totalCRC: existingOrder.totalCRC,
        notes: existingOrder.notes,
      },
      newData: {
        status: updatedOrder.status,
        totalCRC: updatedOrder.totalCRC,
        notes: updatedOrder.notes,
      },
      details: `Order #${existingOrder.orderNumber} updated by ${auth.session.role} ${auth.session.email}`,
    });

    if (
      body.confirmServicePayment === true ||
      (existingOrder.status === "CONFIRM_SERVICE_PAYMENT" && status && status !== "CONFIRM_SERVICE_PAYMENT")
    ) {
      await prisma.serviceSchedule.updateMany({
        where: {
          OR: [{ orderId: existingOrder.id }, { orderId: existingOrder.orderNumber }],
        },
        data: {
          paymentStatus: "PAID",
        },
      });
    }

    let userVehicle: any = null;
    if (updatedOrder.userId) {
      userVehicle =
        (await prisma.garageVehicle.findFirst({
          where: { userId: updatedOrder.userId, isActive: true },
        })) ||
        (await prisma.garageVehicle.findFirst({
          where: { userId: updatedOrder.userId },
        }));
    }

    const currentSchedule = await prisma.serviceSchedule.findFirst({
      where: {
        OR: [{ orderId: updatedOrder.id }, { orderId: updatedOrder.orderNumber }],
        status: { not: "CANCELLED" },
      },
      orderBy: { createdAt: "desc" },
    });

    let isInstallationPaymentConfirmed = false;
    let purchaseProofUrls: string[] = [];
    const finalDocJson = updateData.serviceDocumentsJson || updatedOrder.serviceDocumentsJson;
    if (finalDocJson) {
      try {
        const parsed = typeof finalDocJson === "string" ? JSON.parse(finalDocJson) : finalDocJson;
        if (parsed?.installationPaymentConfirmed) {
          isInstallationPaymentConfirmed = true;
        }
        if (Array.isArray(parsed?.purchaseProofUrls)) {
          purchaseProofUrls = parsed.purchaseProofUrls;
        }
      } catch {}
    }

    // Automatically re-sync monthly financial closure for the order's month/year
    const orderMonth = updatedOrder.createdAt.getUTCMonth() + 1;
    const orderYear = updatedOrder.createdAt.getUTCFullYear();
    await syncMonthlyClosure(orderMonth, orderYear).catch((err) => {
      console.error("[SYS_ORDER_UPDATE_SYNC_CLOSURE_ERROR]:", err);
    });

    // -------------------------------------------------------------
    // AUTOMATIC ORDER STEP NOTIFICATIONS & CONFIRMATION RECEIPT
    // -------------------------------------------------------------
    const newStatusUpper = String(updatedOrder.status || "").toUpperCase();
    const orderLang = resolveOrderLanguage(updatedOrder);

    // 1. Primary order payment confirmed -> Send receipt + confirmation email
    if (isConfirmingOrderPayment) {
      void resolveProfileEmail(updatedOrder).then((profileEmail) => {
        if (profileEmail) {
          void sendOrderReceiptEmail({
            to: profileEmail,
            order: updatedOrder,
            lang: orderLang,
            receiptType: "ORDER",
          }).catch((err) => console.error("[CONFIRMATION_RECEIPT_EMAIL_ERR]:", err));
        }
      });
      void sendOrderStepNotificationEmail({
        step: "ORDER_PAYMENT_CONFIRMED",
        order: updatedOrder,
        lang: orderLang,
      }).catch((err) => console.error("[STEP_EMAIL_ORDER_PAY_CONFIRM_ERR]:", err));
    }

    // 1B. Remaining 30% split payment confirmed -> Send Final 30% Receipt (100% Paid) + step email
    if (isConfirmingRemaining30Payment && !isConfirmingOrderPayment) {
      void resolveProfileEmail(updatedOrder).then((profileEmail) => {
        if (profileEmail) {
          void sendOrderReceiptEmail({
            to: profileEmail,
            order: updatedOrder,
            lang: orderLang,
            receiptType: "REMAINING_30",
          }).catch((err) => console.error("[CONFIRMATION_REM30_RECEIPT_ERR]:", err));
        }
      });
      void sendOrderStepNotificationEmail({
        step: "REMAINING_30_CONFIRMED",
        order: updatedOrder,
        lang: orderLang,
      }).catch((err) => console.error("[STEP_EMAIL_REM30_CONFIRM_ERR]:", err));
    }

    // 1B-LP. Last Payment Final Consolidated Payment confirmed -> Send Final Consolidated Receipt (100% Paid)
    if (body.confirmLastPaymentFinal === true) {
      void resolveProfileEmail(updatedOrder).then((profileEmail) => {
        if (profileEmail) {
          void sendOrderReceiptEmail({
            to: profileEmail,
            order: updatedOrder,
            lang: orderLang,
            receiptType: "LAST_PAYMENT_FINAL",
          }).catch((err) => console.error("[CONFIRMATION_LAST_PAYMENT_FINAL_RECEIPT_ERR]:", err));
        }
      });
    }

    // 1C. Remaining 30% payment stage reached (after Check Certificate) -> Notify customer to pay 30%
    if (newStatusUpper === "REMAINING_30_PAYMENT" && prevStatusUpper !== "REMAINING_30_PAYMENT") {
      void sendOrderStepNotificationEmail({
        step: "REMAINING_30_PAYMENT",
        order: updatedOrder,
        lang: orderLang,
      }).catch((err) => console.error("[STEP_EMAIL_REM30_STAGE_ERR]:", err));
    }

    // 2. Service payment confirmed -> Send service payment receipt + step email
    const isConfirmingServicePayment =
      body.confirmServicePayment === true ||
      (prevStatusUpper === "CONFIRM_SERVICE_PAYMENT" &&
        newStatusUpper !== "CONFIRM_SERVICE_PAYMENT" &&
        newStatusUpper !== "PAYMENT_REJECTED" &&
        newStatusUpper !== "CANCELLED");

    if (isConfirmingServicePayment && !isConfirmingOrderPayment) {
      void resolveProfileEmail(updatedOrder).then((profileEmail) => {
        if (profileEmail) {
          void sendOrderReceiptEmail({
            to: profileEmail,
            order: updatedOrder,
            lang: orderLang,
            receiptType: "SERVICE",
          }).catch((err) => console.error("[CONFIRMATION_SRV_RECEIPT_ERR]:", err));
        }
      });
      void sendOrderStepNotificationEmail({
        step: "SERVICE_PAYMENT_CONFIRMED",
        order: updatedOrder,
        lang: orderLang,
      }).catch((err) => console.error("[STEP_EMAIL_SRV_PAY_CONFIRM_ERR]:", err));
    }

    // 3. Installation payment confirmed -> Send installation payment receipt + step email
    const isConfirmingInstallationPayment =
      body.confirmInstallationPayment === true ||
      (prevStatusUpper === "INSTALLATION_PAYMENT" &&
        newStatusUpper !== "INSTALLATION_PAYMENT" &&
        newStatusUpper !== "PAYMENT_REJECTED" &&
        newStatusUpper !== "CANCELLED");

    if (isConfirmingInstallationPayment && !isConfirmingOrderPayment) {
      void resolveProfileEmail(updatedOrder).then((profileEmail) => {
        if (profileEmail) {
          void sendOrderReceiptEmail({
            to: profileEmail,
            order: updatedOrder,
            lang: orderLang,
            receiptType: "INSTALLATION",
          }).catch((err) => console.error("[CONFIRMATION_INST_RECEIPT_ERR]:", err));
        }
      });
      void sendOrderStepNotificationEmail({
        step: "INSTALLATION_PAYMENT_CONFIRMED",
        order: updatedOrder,
        lang: orderLang,
      }).catch((err) => console.error("[STEP_EMAIL_INST_PAY_CONFIRM_ERR]:", err));
    }

    // 4. Payment rejected (every payment rejected)
    if (newStatusUpper === "PAYMENT_REJECTED" && (prevStatusUpper !== "PAYMENT_REJECTED" || Boolean(body.rejectPaymentType))) {
      let rejType: "ORDER" | "REMAINING_30" | "SERVICE" | "INSTALLATION" = "ORDER";
      if (body.rejectPaymentType === "REMAINING_30") rejType = "REMAINING_30";
      else if (body.rejectPaymentType === "SERVICE") rejType = "SERVICE";
      else if (body.rejectPaymentType === "INSTALLATION") rejType = "INSTALLATION";
      else {
        try {
          const doc = typeof updatedOrder.serviceDocumentsJson === "string" ? JSON.parse(updatedOrder.serviceDocumentsJson) : updatedOrder.serviceDocumentsJson;
          if (doc?.rejectionPaymentType) rejType = doc.rejectionPaymentType;
        } catch {}
      }

      void sendOrderStepNotificationEmail({
        step: "PAYMENT_REJECTED",
        order: updatedOrder,
        lang: orderLang,
        rejectionReason: body.paymentRejectionReason,
        rejectionType: rejType,
      }).catch((err) => console.error("[STEP_EMAIL_REJECT_ERR]:", err));
    }

    // 5. Program service
    if (newStatusUpper === "PROGRAM_SERVICE" && prevStatusUpper !== "PROGRAM_SERVICE") {
      void sendOrderStepNotificationEmail({
        step: "PROGRAM_SERVICE",
        order: updatedOrder,
        lang: orderLang,
      }).catch((err) => console.error("[STEP_EMAIL_PROGRAM_SRV_ERR]:", err));
    }

    // 6. Ready for pick-up
    if (
      (newStatusUpper === "READY_FOR_PICKUP" || newStatusUpper === "READY_TO_PICK_UP") &&
      prevStatusUpper !== "READY_FOR_PICKUP" &&
      prevStatusUpper !== "READY_TO_PICK_UP"
    ) {
      void sendOrderStepNotificationEmail({
        step: "READY_FOR_PICKUP",
        order: updatedOrder,
        lang: orderLang,
      }).catch((err) => console.error("[STEP_EMAIL_READY_PICKUP_ERR]:", err));
    }

    // 7. Pick up date set
    if (newStatusUpper === "PICK_UP_DATE_SET" && prevStatusUpper !== "PICK_UP_DATE_SET") {
      void sendOrderStepNotificationEmail({
        step: "PICK_UP_DATE_SET",
        order: updatedOrder,
        lang: orderLang,
        pickupDate: currentSchedule?.date,
        pickupTime: currentSchedule?.time,
        pickupAddress: currentSchedule?.destinationAddress || updatedOrder.shippingAddress,
      }).catch((err) => console.error("[STEP_EMAIL_PICKUP_DATE_SET_ERR]:", err));
    }

    // 8. Completed (optional redirect link to review zxz mods in google maps)
    if (newStatusUpper === "COMPLETED" && prevStatusUpper !== "COMPLETED") {
      void sendOrderStepNotificationEmail({
        step: "COMPLETED",
        order: updatedOrder,
        lang: orderLang,
        mapsReviewUrl: COMPANY_CONFIG.location.googleMapsUrl || "https://maps.app.goo.gl/CT6yAuDJ7m1sCP5g6",
      }).catch((err) => console.error("[STEP_EMAIL_COMPLETED_ERR]:", err));
    }

    // 9. Installation payment stage reached
    if (newStatusUpper === "INSTALLATION_PAYMENT" && prevStatusUpper !== "INSTALLATION_PAYMENT") {
      void sendOrderStepNotificationEmail({
        step: "INSTALLATION_PAYMENT",
        order: updatedOrder,
        lang: orderLang,
      }).catch((err) => console.error("[STEP_EMAIL_INST_PAYMENT_STAGE_ERR]:", err));
    }

    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://zxzmods.com").replace(/\/+$/, "");
    const claimUrl =
      updatedOrder.claimToken && !updatedOrder.isRedeemed
        ? `${baseUrl}/pedidos/reclamar/${updatedOrder.claimToken}`
        : null;

    return NextResponse.json({
      success: true,
      order: {
        ...updatedOrder,
        claimUrl,
        garageVehicle: userVehicle,
        serviceSchedule: currentSchedule,
        isInstallationPaymentConfirmed,
        purchaseProofUrls,
      },
    });
  } catch (error) {
    console.error("[SYS_ORDER_UPDATE_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update order" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const orderId = params.id;
    const body = await request.json().catch(() => ({}));
    const { masterPassword } = body;

    const existingOrder = await prisma.order.findUnique({
      where: { id: orderId },
    });

    if (!existingOrder) {
      return NextResponse.json({ success: false, error: "Pedido no encontrado" }, { status: 404 });
    }

    // If order is beyond "COTIZACION", regular orders STRICTLY require Master password verification with brute-force defense
    // Exception: GAR- (Warranty Protection) service orders can be eliminated by authorized staff/master directly from the services agenda
    const isGARService = existingOrder.orderNumber.startsWith("GAR-");
    const isQuotation = existingOrder.status === "COTIZACION" || existingOrder.status === "cotizacion";
    if (!isQuotation && !isGARService) {
      const forwarded = request.headers.get("x-forwarded-for");
      const ip = forwarded ? forwarded.split(",")[0].trim() : "127.0.0.1";

      const elevation = await verifyMasterElevationPassword({
        ip,
        password: masterPassword,
        actorId: auth.session.userId,
        actorEmail: auth.session.email,
        actionDescription: `Eliminación de pedido confirmado ${existingOrder.orderNumber}`,
      });

      if (!elevation.success) {
        return NextResponse.json(
          {
            success: false,
            error: elevation.error,
            requiresMasterPassword: true,
            retryAfterSeconds: elevation.retryAfterSeconds,
          },
          { status: elevation.status }
        );
      }
    }

    const orderMonth = existingOrder.createdAt.getUTCMonth() + 1;
    const orderYear = existingOrder.createdAt.getUTCFullYear();

    // Delete linked transactions if any exist
    await prisma.transaction.deleteMany({
      where: { orderId },
    }).catch(() => {});

    // Delete linked service schedules if any exist (by id or orderNumber)
    await prisma.serviceSchedule.deleteMany({
      where: {
        OR: [
          { orderId },
          { orderId: existingOrder.orderNumber },
        ],
      },
    }).catch(() => {});

    // Delete order
    await prisma.order.delete({
      where: { id: orderId },
    });

    // Record audit log
    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "DELETE_ORDER",
      entityType: "ORDER",
      entityId: orderId,
      oldData: {
        orderNumber: existingOrder.orderNumber,
        status: existingOrder.status,
        totalCRC: existingOrder.totalCRC,
      },
      details: `Order #${existingOrder.orderNumber} (status: ${existingOrder.status}) permanently deleted by ${auth.session.role} ${auth.session.email}`,
    });

    // Automatically re-sync monthly financial closure for the deleted order's month/year
    await syncMonthlyClosure(orderMonth, orderYear).catch((err) => {
      console.error("[SYS_ORDER_DELETE_SYNC_CLOSURE_ERROR]:", err);
    });

    return NextResponse.json({
      success: true,
      message: `Pedido #${existingOrder.orderNumber} eliminado correctamente.`,
    });
  } catch (error) {
    console.error("[SYS_ORDER_DELETE_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Error del servidor al eliminar el pedido" },
      { status: 500 }
    );
  }
}
