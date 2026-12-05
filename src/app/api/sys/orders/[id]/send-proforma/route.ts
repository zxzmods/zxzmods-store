import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStealthSession } from "@/lib/stealthAuth";
import { sendOrderProformaEmail } from "@/lib/email";
import { canGenerateProformaReceipt } from "@/lib/orderReceipt";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireStealthSession();
    if (!auth.authorized || !auth.session) {
      return NextResponse.json(
        { success: false, error: "Acceso denegado." },
        { status: 403 }
      );
    }

    const orderId = params.id;
    const body = await request.json().catch(() => ({}));

    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id: orderId }, { orderNumber: orderId }],
      },
      include: {
        user: {
          select: {
            email: true,
            displayName: true,
            phoneNumber: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Orden o cotización no encontrada." },
        { status: 404 }
      );
    }

    if (!canGenerateProformaReceipt(order as any)) {
      return NextResponse.json(
        {
          success: false,
          error: "No se puede emitir comprobante previo para órdenes canceladas.",
        },
        { status: 400 }
      );
    }

    const targetEmail = String(
      body.recipientEmail || order.guestEmail || order.user?.email || ""
    ).trim();

    if (!targetEmail || !targetEmail.includes("@")) {
      return NextResponse.json(
        {
          success: false,
          error: "Debes indicar un correo electrónico válido para el destinatario.",
        },
        { status: 400 }
      );
    }

    const lang: "es" | "en" = body.lang === "en" ? "en" : "es";

    let currentDocs: any = {};
    try {
      currentDocs =
        typeof order.serviceDocumentsJson === "string"
          ? JSON.parse(order.serviceDocumentsJson)
          : order.serviceDocumentsJson || {};
    } catch {
      currentDocs = {};
    }

    const existingProforma =
      currentDocs.proforma && typeof currentDocs.proforma === "object"
        ? { ...currentDocs.proforma }
        : {};

    if (body.deliveryEstimate !== undefined) {
      const cleanDelivery = String(body.deliveryEstimate || "").trim().slice(0, 160);
      existingProforma.deliveryEstimate = cleanDelivery || null;
      existingProforma.updatedAt = new Date().toISOString();
    }
    if (body.customConditions !== undefined) {
      const cleanConditions = String(body.customConditions || "").trim().slice(0, 1500);
      existingProforma.customConditions = cleanConditions || null;
      existingProforma.updatedAt = new Date().toISOString();
    }

    const orderForEmail = {
      ...order,
      serviceDocumentsJson: JSON.stringify({
        ...currentDocs,
        proforma: existingProforma,
      }),
    };

    const emailResult = await sendOrderProformaEmail({
      to: targetEmail,
      order: orderForEmail as any,
      lang,
    });

    if (!emailResult?.success) {
      return NextResponse.json(
        {
          success: false,
          error:
            (emailResult as any)?.error ||
            "No se pudo enviar el comprobante previo por correo.",
        },
        { status: 500 }
      );
    }

    const sentAt = new Date().toISOString();
    existingProforma.lastSentAt = sentAt;
    existingProforma.lastSentTo = targetEmail;
    currentDocs.proforma = existingProforma;

    const updatedOrder = await prisma.order.update({
      where: { id: order.id },
      data: {
        serviceDocumentsJson: JSON.stringify(currentDocs),
      },
      include: {
        user: {
          select: {
            email: true,
            displayName: true,
            phoneNumber: true,
          },
        },
      },
    });

    await recordAuditLog({
      actorId: auth.session.userId || auth.session.email || "staff",
      actorEmail: auth.session.email || "staff@zxzmods.com",
      actorRole: auth.session.role === "MASTER" ? "MASTER" : "STAFF",
      action: "SEND_ORDER_PROFORMA",
      entityType: "ORDER",
      entityId: order.id,
      newData: {
        orderNumber: order.orderNumber,
        recipientEmail: targetEmail,
        lang,
        deliveryEstimate: existingProforma.deliveryEstimate || null,
      },
      details: `Comprobante previo / proforma enviado a ${targetEmail} (${lang.toUpperCase()}) para #${order.orderNumber}`,
    });

    return NextResponse.json({
      success: true,
      sentAt,
      sentTo: targetEmail,
      order: updatedOrder,
    });
  } catch (error: any) {
    console.error("[SEND_ORDER_PROFORMA_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Error interno al enviar proforma." },
      { status: 500 }
    );
  }
}
