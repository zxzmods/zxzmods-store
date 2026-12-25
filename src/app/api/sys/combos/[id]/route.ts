import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireStealthSession, verifyMasterElevationPassword } from "@/lib/stealthAuth";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { cleanDescriptionText } from "@/lib/products";
import { cleanupRemovedMediaUrls } from "@/lib/storage";
import { sanitizeExtraParts } from "@/lib/catalogExtraParts";
import { syncAllUnpaidQuotationsInDb } from "@/lib/syncQuotationPrices.server";

function revalidateComboPaths(slug?: string) {
  try {
    revalidatePath("/combos");
    revalidatePath("/productos");
    revalidatePath("/");
    revalidatePath("/api/combos");
    revalidatePath("/api/products");
    if (slug) {
      revalidatePath(`/combos/${slug}`);
      revalidatePath(`/api/combos/${slug}`);
    }
  } catch (e) {
    console.warn("[COMBO_REVALIDATE_WARN]:", e);
  }
}

function collectComboMediaUrls(c: any): string[] {
  if (!c) return [];
  const urls: string[] = [];
  const pushUrl = (u: any) => {
    if (typeof u === "string" && u.trim()) urls.push(u.trim());
  };
  pushUrl(c.imageUrl);
  if (typeof c.imagesJson === "string" && c.imagesJson.trim()) {
    try {
      const parsed = JSON.parse(c.imagesJson);
      if (Array.isArray(parsed)) parsed.forEach(pushUrl);
    } catch {}
  }
  if (typeof c.parametersJson === "string" && c.parametersJson.trim()) {
    try {
      const params = JSON.parse(c.parametersJson);
      if (Array.isArray(params)) {
        params.forEach((param: any) => {
          if (Array.isArray(param?.options)) {
            param.options.forEach((opt: any) => pushUrl(opt?.imageUrl));
          }
        });
      }
    } catch {}
  }
  if (typeof c.uniqueProductJson === "string" && c.uniqueProductJson.trim()) {
    try {
      const up = JSON.parse(c.uniqueProductJson);
      pushUrl(up?.imageUrl);
    } catch {}
  }
  return urls;
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const comboId = params.id;
    const body = await request.json().catch(() => ({}));

    const existingCombo = await prisma.combo.findUnique({
      where: { id: comboId },
    });

    if (!existingCombo) {
      return NextResponse.json({ success: false, error: "Combo not found" }, { status: 404 });
    }

    const updateData: any = {};
    if (body.priceCRC !== undefined) {
      updateData.priceCRC = Math.round(Number(body.priceCRC) || 0);
    }
    if (body.titleEs !== undefined) updateData.titleEs = body.titleEs;
    if (body.titleEn !== undefined) updateData.titleEn = body.titleEn;
    if (body.category !== undefined) updateData.category = body.category;
    if (body.badgeEs !== undefined) updateData.badgeEs = body.badgeEs;
    if (body.badgeEn !== undefined) updateData.badgeEn = body.badgeEn;
    if (body.descriptionEs !== undefined) updateData.descriptionEs = cleanDescriptionText(body.descriptionEs);
    if (body.descriptionEn !== undefined) updateData.descriptionEn = cleanDescriptionText(body.descriptionEn);
    if (body.originalPriceCRC !== undefined) updateData.originalPriceCRC = Math.round(Number(body.originalPriceCRC));
    if (body.discountPercent !== undefined) updateData.discountPercent = Math.round(Number(body.discountPercent));
    if (body.imageUrl !== undefined) updateData.imageUrl = body.imageUrl;
    if (body.imagesJson !== undefined || body.imgs !== undefined || body.images !== undefined) {
      let imgsArray: string[] = [];
      const rawImgs = body.imgs ?? body.images ?? body.imagesJson;
      if (typeof rawImgs === "string") {
        try {
          const parsed = JSON.parse(rawImgs);
          if (Array.isArray(parsed)) imgsArray = parsed;
        } catch {
          imgsArray = [rawImgs];
        }
      } else if (Array.isArray(rawImgs)) {
        imgsArray = rawImgs;
      }
      imgsArray = imgsArray.map((s: any) => (typeof s === "string" ? s.trim() : "")).filter(Boolean);
      updateData.imagesJson = JSON.stringify(imgsArray);
      updateData.imageUrl = imgsArray[0] || (typeof body.imageUrl === "string" && body.imageUrl.trim() ? body.imageUrl.trim() : "/images/logo.png");
    }
    if (body.itemsJson !== undefined) {
      updateData.itemsJson = typeof body.itemsJson === "string" ? body.itemsJson : JSON.stringify(body.itemsJson);
    }
    if (body.compJson !== undefined || body.comp !== undefined) {
      if (body.compJson === null || body.comp === null) {
        updateData.compJson = null;
      } else if (Array.isArray(body.comp)) {
        const cleaned = body.comp.map((c: any) => String(c || "").trim()).filter(Boolean);
        updateData.compJson = cleaned.length > 0 ? JSON.stringify(Array.from(new Set(cleaned))) : null;
      } else if (typeof body.compJson === "string") {
        if (!body.compJson.trim()) {
          updateData.compJson = null;
        } else {
          try {
            const parsed = JSON.parse(body.compJson);
            if (Array.isArray(parsed)) {
              const cleaned = parsed.map((c: any) => String(c || "").trim()).filter(Boolean);
              updateData.compJson = cleaned.length > 0 ? JSON.stringify(Array.from(new Set(cleaned))) : null;
            } else {
              updateData.compJson = null;
            }
          } catch {
            updateData.compJson = null;
          }
        }
      }
    }
    if (body.parameters !== undefined) {
      updateData.parametersJson = JSON.stringify(body.parameters);
    } else if (body.parametersJson !== undefined) {
      updateData.parametersJson = typeof body.parametersJson === "string" ? body.parametersJson : JSON.stringify(body.parametersJson);
    }
    if (body.uniqueProduct !== undefined) {
      updateData.uniqueProductJson = typeof body.uniqueProduct === "string" ? body.uniqueProduct : JSON.stringify(body.uniqueProduct);
    } else if (body.uniqueProductJson !== undefined) {
      updateData.uniqueProductJson = typeof body.uniqueProductJson === "string" ? body.uniqueProductJson : JSON.stringify(body.uniqueProductJson);
    }
    if (body.featured !== undefined) updateData.featured = Boolean(body.featured);
    if (body.installationAvailable !== undefined) {
      updateData.installationAvailable = Boolean(body.installationAvailable);
    }
    if (body.homeInstallationAvailable !== undefined) updateData.homeInstallationAvailable = Boolean(body.homeInstallationAvailable);
    if (body.isArchived !== undefined) updateData.isArchived = Boolean(body.isArchived);

    if (body.suggestedProductIds !== undefined) {
      updateData.suggestedProductIdsJson = Array.isArray(body.suggestedProductIds) ? JSON.stringify(body.suggestedProductIds) : String(body.suggestedProductIds);
    } else if (body.suggestedProductIdsJson !== undefined) {
      updateData.suggestedProductIdsJson = typeof body.suggestedProductIdsJson === "string" ? body.suggestedProductIdsJson : JSON.stringify(body.suggestedProductIdsJson);
    }
    if (body.suggestedComboIds !== undefined) {
      updateData.suggestedComboIdsJson = Array.isArray(body.suggestedComboIds) ? JSON.stringify(body.suggestedComboIds) : String(body.suggestedComboIds);
    } else if (body.suggestedComboIdsJson !== undefined) {
      updateData.suggestedComboIdsJson = typeof body.suggestedComboIdsJson === "string" ? body.suggestedComboIdsJson : JSON.stringify(body.suggestedComboIdsJson);
    }

    if (body.priceCRC !== undefined && auth.session.role === "MASTER") {
      updateData.priceCRC = Math.round(Number(body.priceCRC));
    }

    // Installation Breakdown extraction
    let hasInstallUpdate = false;
    let installLabour = existingCombo.installLabourCostCRC ?? 0;
    if (body.installLabourCostCRC !== undefined) {
      installLabour = Math.round(Number(body.installLabourCostCRC) || 0);
      updateData.installLabourCostCRC = installLabour;
      hasInstallUpdate = true;
    }
    let installProfit = existingCombo.installProfitCRC ?? 0;
    if (body.installProfitCRC !== undefined) {
      installProfit = Math.round(Number(body.installProfitCRC) || 0);
      updateData.installProfitCRC = installProfit;
      hasInstallUpdate = true;
    }
    let extraPartsJson = existingCombo.installExtraPartsJson ?? "[]";
    if (body.installExtraParts !== undefined) {
      const sanitized = sanitizeExtraParts(body.installExtraParts);
      extraPartsJson = JSON.stringify(sanitized);
      updateData.installExtraPartsJson = extraPartsJson;
      hasInstallUpdate = true;
    } else if (body.installExtraPartsJson !== undefined) {
      const sanitized = sanitizeExtraParts(body.installExtraPartsJson);
      extraPartsJson = JSON.stringify(sanitized);
      updateData.installExtraPartsJson = extraPartsJson;
      hasInstallUpdate = true;
    }

    let extraPartsSum = 0;
    try {
      const parsedParts = JSON.parse(extraPartsJson);
      if (Array.isArray(parsedParts)) {
        extraPartsSum = parsedParts.reduce((acc: number, pt: any) => acc + (Math.round(Number(pt.priceCRC)) || 0), 0);
      }
    } catch {}

    const calculatedInstallPrice = installLabour + extraPartsSum + installProfit;

    if (body.installationDurationMinutes !== undefined) {
      updateData.installationDurationMinutes = Math.max(15, Math.round(Number(body.installationDurationMinutes) || 60));
    }

    // Staff and Master can both edit installationPriceCRC
    if (body.installationPriceCRC !== undefined) {
      updateData.installationPriceCRC = Math.round(Number(body.installationPriceCRC));
    } else if (hasInstallUpdate) {
      updateData.installationPriceCRC = calculatedInstallPrice;
    }

    if (hasInstallUpdate || updateData.installationPriceCRC !== undefined) {
      updateData.installationBreakdownJson = JSON.stringify({
        labourCostCRC: installLabour,
        extraPartsTotalCRC: extraPartsSum,
        profitCRC: installProfit,
        totalCostCRC: updateData.installationPriceCRC !== undefined ? updateData.installationPriceCRC : calculatedInstallPrice,
      });
    }

    if (updateData.installationAvailable === false) {
      updateData.homeInstallationAvailable = false;
      updateData.installationPriceCRC = 0;
      updateData.installLabourCostCRC = 0;
      updateData.installProfitCRC = 0;
      updateData.installExtraPartsJson = "[]";
      updateData.installationDurationMinutes = 0;
      updateData.installationBreakdownJson = JSON.stringify({
        labourCostCRC: 0,
        extraPartsTotalCRC: 0,
        profitCRC: 0,
        totalCostCRC: 0,
      });
    }

    // Combos ALWAYS include installation cost (I_price) in their T_price (priceCRC).
    // If installation fields are updated via PATCH without an explicit priceCRC, adjust priceCRC accordingly.
    if (body.priceCRC === undefined && (hasInstallUpdate || updateData.installationPriceCRC !== undefined || updateData.installationAvailable !== undefined)) {
      const prevInstall =
        existingCombo.installationAvailable !== false
          ? Math.max(0, Math.round(Number(existingCombo.installationPriceCRC) || 0))
          : 0;
      const nextInstallAvailable =
        updateData.installationAvailable !== undefined
          ? Boolean(updateData.installationAvailable)
          : existingCombo.installationAvailable !== false;
      const nextInstall = nextInstallAvailable
        ? Math.max(
            0,
            Math.round(
              Number(
                updateData.installationPriceCRC !== undefined
                  ? updateData.installationPriceCRC
                  : existingCombo.installationPriceCRC
              ) || 0
            )
          )
        : 0;
      if (nextInstall !== prevInstall) {
        const deltaWithIva = Math.round((nextInstall - prevInstall) * 1.13);
        updateData.priceCRC = Math.max(0, Math.round(Number(existingCombo.priceCRC) || 0) + deltaWithIva);
      }
    }

    const previousMediaUrls = collectComboMediaUrls(existingCombo);

    const updatedCombo = await prisma.combo.update({
      where: { id: comboId },
      data: updateData,
    });

    // Propagate updated combo price / parameter deltas to all unpaid COTIZACION orders (never paid or non-quotation orders)
    if (
      existingCombo.priceCRC !== updatedCombo.priceCRC ||
      existingCombo.parametersJson !== updatedCombo.parametersJson ||
      existingCombo.installationPriceCRC !== updatedCombo.installationPriceCRC
    ) {
      await syncAllUnpaidQuotationsInDb();
    }

    // Eliminate any replaced or removed media files from cloud/local storage
    try {
      const nextMediaUrls = collectComboMediaUrls(updatedCombo);
      await cleanupRemovedMediaUrls(previousMediaUrls, nextMediaUrls);
    } catch (cleanErr) {
      console.warn("[COMBO_MEDIA_CLEANUP_WARN]:", cleanErr);
    }

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "UPDATE_COMBO",
      entityType: "COMBO",
      entityId: comboId,
      oldData: {
        priceCRC: existingCombo.priceCRC,
        installationPriceCRC: existingCombo.installationPriceCRC,
        isArchived: existingCombo.isArchived,
      },
      newData: {
        priceCRC: updatedCombo.priceCRC,
        installationPriceCRC: updatedCombo.installationPriceCRC,
        isArchived: updatedCombo.isArchived,
      },
      details: `Combo ${existingCombo.slug} updated by ${auth.session.role} ${auth.session.email}`,
    });

    revalidateComboPaths(updatedCombo.slug || existingCombo.slug);

    return NextResponse.json({ success: true, combo: updatedCombo });
  } catch (error) {
    console.error("[SYS_COMBO_PATCH_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update combo" },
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
    const comboId = params.id;
    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const action = body.action || searchParams.get("action") || "eliminate";

    const existing =
      (await prisma.combo.findUnique({ where: { id: comboId } })) ||
      (await prisma.combo.findUnique({ where: { slug: comboId } }));
    if (!existing) {
      return NextResponse.json({ success: false, error: "Combo no encontrado." }, { status: 404 });
    }
    const targetComboId = existing.id;

    // ARCHIVE COMBO ACTION (Staff & Master)
    if (action === "archive") {
      const archived = await prisma.combo.update({
        where: { id: targetComboId },
        data: { isArchived: true },
      });

      await recordAuditLog({
        actorId: auth.session.userId,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "UPDATE_COMBO",
        entityType: "COMBO",
        entityId: comboId,
        oldData: { slug: existing.slug, isArchived: false },
        newData: { slug: existing.slug, isArchived: true },
        details: `Combo ${existing.slug} archivado por ${auth.session.role} ${auth.session.email}`,
      });

      revalidateComboPaths(existing.slug);

      return NextResponse.json({ success: true, archived: true, combo: archived });
    }

    // UNARCHIVE / RESTORE COMBO ACTION (Staff & Master)
    if (action === "unarchive") {
      const restored = await prisma.combo.update({
        where: { id: targetComboId },
        data: { isArchived: false },
      });

      await recordAuditLog({
        actorId: auth.session.userId,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "UPDATE_COMBO",
        entityType: "COMBO",
        entityId: comboId,
        oldData: { slug: existing.slug, isArchived: true },
        newData: { slug: existing.slug, isArchived: false },
        details: `Combo ${existing.slug} desarchivado por ${auth.session.role} ${auth.session.email}`,
      });

      revalidateComboPaths(existing.slug);

      return NextResponse.json({ success: true, unarchived: true, combo: restored });
    }

    // ELIMINATE COMBO PERMANENTLY ACTION (Requires Master Password with Brute-Force Defense)
    if (action === "eliminate") {
      const forwarded = request.headers.get("x-forwarded-for");
      const ip = forwarded ? forwarded.split(",")[0].trim() : "127.0.0.1";

      const elevation = await verifyMasterElevationPassword({
        ip,
        password: body.masterPassword,
        actorId: auth.session.userId,
        actorEmail: auth.session.email,
        actionDescription: `Eliminación permanente del combo ${existing.slug}`,
      });

      if (!elevation.success) {
        return NextResponse.json(
          { success: false, error: elevation.error, retryAfterSeconds: elevation.retryAfterSeconds },
          { status: elevation.status }
        );
      }

      const mediaToEliminate = collectComboMediaUrls(existing);

      // Hard delete combo from database
      await prisma.combo.delete({ where: { id: targetComboId } });

      // Remove any homepage featured item pointing to this eliminated combo
      try {
        await prisma.homePageItem.deleteMany({
          where: {
            OR: [
              { redirectUrl: `/combos/${existing.slug}` },
              { redirectUrl: { endsWith: `/combos/${existing.slug}` } },
            ],
          },
        });
      } catch (hpErr) {
        console.warn("[COMBO_DELETE_HOMEPAGE_CLEANUP_WARN]:", hpErr);
      }

      // Hard delete associated media from storage
      try {
        await cleanupRemovedMediaUrls(mediaToEliminate, []);
      } catch (cleanErr) {
        console.warn("[COMBO_DELETE_MEDIA_CLEANUP_WARN]:", cleanErr);
      }

      await recordAuditLog({
        actorId: auth.session.userId,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "DELETE_COMBO",
        entityType: "COMBO",
        entityId: comboId,
        oldData: { slug: existing.slug, titleEs: existing.titleEs, titleEn: existing.titleEn },
        newData: null,
        details: `Combo ${existing.slug} eliminado definitivamente del catálogo con contraseña Master por ${auth.session.role} ${auth.session.email}`,
      });

      revalidateComboPaths(existing.slug);

      return NextResponse.json({ success: true, eliminated: true, comboId });
    }

    return NextResponse.json(
      { success: false, error: "Acción no válida. Se esperaba 'archive', 'unarchive' o 'eliminate'." },
      { status: 400 }
    );
  } catch (error) {
    console.error("[SYS_COMBO_DELETE_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Error al procesar la solicitud del combo." },
      { status: 500 }
    );
  }
}
