import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStealthSession } from "@/lib/stealthAuth";
import { sendLastPaymentAgreementEmail } from "@/lib/email";
import { isLastPaymentOrder } from "@/lib/splitPayment";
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

    if (!isLastPaymentOrder(order)) {
      return NextResponse.json(
        {
          success: false,
          error: "Esta orden no está configurada bajo la modalidad Last Payment.",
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

    const emailResult = await sendLastPaymentAgreementEmail({
      to: targetEmail,
      order: order as any,
      lang,
    });

    if (!emailResult?.success) {
      return NextResponse.json(
        {
          success: false,
          error:
            (emailResult as any)?.error ||
            "No se pudo enviar el Acuerdo de Pago Final por correo.",
        },
        { status: 500 }
      );
    }

    let currentDocs: any = {};
    try {
      currentDocs =
        typeof order.serviceDocumentsJson === "string"
          ? JSON.parse(order.serviceDocumentsJson)
          : order.serviceDocumentsJson || {};
    } catch {}

    const sentAt = new Date().toISOString();
    if (currentDocs.lastPayment && typeof currentDocs.lastPayment === "object") {
      currentDocs.lastPayment.agreementSentAt = sentAt;
      currentDocs.lastPayment.agreementSentTo = targetEmail;
    }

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
      action: "SEND_LAST_PAYMENT_AGREEMENT",
      entityType: "ORDER",
      entityId: order.id,
      newData: {
        orderNumber: order.orderNumber,
        recipientEmail: targetEmail,
        lang,
      },
      details: `Acuerdo Legal Last Payment enviado a ${targetEmail} (${lang.toUpperCase()}) para #${order.orderNumber}`,
    });

    return NextResponse.json({
      success: true,
      sentAt,
      sentTo: targetEmail,
      order: updatedOrder,
    });
  } catch (error: any) {
    console.error("[SEND_LAST_PAYMENT_AGREEMENT_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Error interno al enviar acuerdo." },
      { status: 500 }
    );
  }
}
