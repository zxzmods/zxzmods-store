import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireStealthSession } from "@/lib/stealthAuth";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { parseComboItemLine } from "@/lib/comboItems";
import {
  detectProductVehicleBrands,
  isUniversalFit,
  sortVehicleBrands,
} from "@/lib/products";

export const dynamic = "force-dynamic";

function resolveBrandName(p: any): string {
  if (p?.brandName && String(p.brandName).trim()) return String(p.brandName).trim();
  if (p?.brandJson) {
    try {
      const parsed = JSON.parse(p.brandJson);
      if (Array.isArray(parsed) && parsed[0]) return String(parsed[0]).trim();
    } catch {}
  }
  return "ZxZ Mods";
}

function resolveCategorySlug(p: any): string {
  if (p?.categoryJson) {
    try {
      const parsed = JSON.parse(p.categoryJson);
      if (Array.isArray(parsed) && parsed[0]) return String(parsed[0]).trim();
    } catch {}
  }
  return p?.category?.slug || "general";
}

function safeJsonArray(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map((x) => String(x)).filter(Boolean);
  } catch {}
  return [];
}

export async function GET() {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const [products, combos, inTransitStockRows, dbVehicleBrands] = await Promise.all([
      prisma.product.findMany({
        where: { isArchived: false },
        include: { category: { select: { slug: true, nameEs: true, nameEn: true } } },
        orderBy: [{ localStockQuantity: "desc" }, { nameEs: "asc" }],
      }),
      prisma.combo.findMany({
        where: { isArchived: false },
        orderBy: [{ localStockQuantity: "desc" }, { titleEs: "asc" }],
      }),
      prisma.procurementItem.findMany({
        where: {
          sourceType: "STOCK_ORDER",
          status: { not: "COMPLETED_TO_STOCK" },
        },
        select: {
          id: true,
          productId: true,
          sourceComboId: true,
          quantity: true,
          status: true,
        },
      }),
      prisma.brand.findMany({
        select: { slug: true, name: true },
      }),
    ]);

    const inTransitQtyByProdId = new Map<string, number>();
    const inTransitQtyByComboId = new Map<string, number>();
    let totalInTransitUnits = 0;
    for (const r of inTransitStockRows) {
      totalInTransitUnits += Math.max(1, r.quantity);
      if (r.sourceComboId) {
        inTransitQtyByComboId.set(
          r.sourceComboId,
          (inTransitQtyByComboId.get(r.sourceComboId) || 0) + 1
        );
      } else if (r.productId) {
        inTransitQtyByProdId.set(
          r.productId,
          (inTransitQtyByProdId.get(r.productId) || 0) + Math.max(1, r.quantity)
        );
      }
    }

    const prodVehicleBrandsBySku = new Map<string, string[]>();
    const prodVehicleBrandsById = new Map<string, string[]>();

    const mappedProducts = products.map((p) => {
      const localQty = Math.max(0, Number(p.localStockQuantity) || 0);
      const isInLocalStock = localQty > 0 || p.stockStatus === "IN_STOCK_CR";
      const compArr = safeJsonArray(p.compJson);
      let myComp: any[] = [];
      if (p.modelYearCompatibilityJson) {
        try {
          const parsed = JSON.parse(p.modelYearCompatibilityJson);
          if (Array.isArray(parsed)) myComp = parsed;
        } catch {}
      }
      const vBrands = detectProductVehicleBrands({
        comp: compArr,
        modelYearCompatibility: myComp,
        p_title: p.nameEs,
        nameEn: p.nameEn,
        slug: p.slug,
      }).map((s) => s.toLowerCase());
      prodVehicleBrandsById.set(p.id.toLowerCase(), vBrands);
      if (p.sku) prodVehicleBrandsBySku.set(p.sku.toLowerCase(), vBrands);

      return {
        type: "PRODUCT" as const,
        id: p.id,
        sku: p.sku,
        slug: p.slug,
        nameEs: p.nameEs,
        nameEn: p.nameEn || p.nameEs,
        brandName: resolveBrandName(p),
        category: resolveCategorySlug(p),
        vehicleBrands: vBrands,
        isUniversal: isUniversalFit(compArr),
        imageUrl: p.imageUrl || "/images/logo.png",
        priceCRC: p.priceCRC,
        originalPriceCRC: p.originalPriceCRC || 0,
        discountPercent: p.discountPercent || 0,
        installationAvailable: p.installationAvailable !== false,
        isInstallationIncluded: Boolean(p.isInstallationIncluded),
        installationPriceCRC: p.installationPriceCRC || 0,
        stockStatus: p.stockStatus,
        localStockQuantity: localQty,
        isInLocalStock,
        inTransitQuantity: inTransitQtyByProdId.get(p.id) || 0,
        comp: compArr,
        items: [] as string[],
      };
    });

    const mappedCombos = combos.map((c) => {
      const localQty = Math.max(0, Number(c.localStockQuantity) || 0);
      const compArr = safeJsonArray(c.compJson);
      const itemsArr = safeJsonArray(c.itemsJson);
      const vBrandSet = new Set<string>(
        detectProductVehicleBrands({
          comp: compArr,
          p_title: c.titleEs,
          nameEn: c.titleEn,
          slug: c.slug,
        }).map((s) => s.toLowerCase())
      );
      itemsArr.forEach((rawLine) => {
        const parsed = parseComboItemLine(rawLine);
        if (parsed.sku) {
          (prodVehicleBrandsBySku.get(parsed.sku.toLowerCase()) || []).forEach((vb) =>
            vBrandSet.add(vb)
          );
        }
      });

      return {
        type: "COMBO" as const,
        id: c.id,
        sku: c.slug,
        slug: c.slug,
        nameEs: c.titleEs,
        nameEn: c.titleEn || c.titleEs,
        brandName: "ZxZ Mods",
        category: c.category || "combos",
        vehicleBrands: Array.from(vBrandSet),
        isUniversal: isUniversalFit(compArr),
        imageUrl: c.imageUrl || "/images/logo.png",
        priceCRC: c.priceCRC,
        originalPriceCRC: c.originalPriceCRC || 0,
        discountPercent: c.discountPercent || 0,
        installationAvailable: c.installationAvailable !== false,
        isInstallationIncluded: c.installationAvailable !== false,
        installationPriceCRC: c.installationPriceCRC || 0,
        stockStatus: localQty > 0 ? "IN_STOCK_CR" : "IN_STOCK_US",
        localStockQuantity: localQty,
        isInLocalStock: localQty > 0,
        inTransitQuantity: inTransitQtyByComboId.get(c.id) || 0,
        comp: compArr,
        items: itemsArr,
      };
    });

    const productsInStockCount = mappedProducts.filter((p) => p.isInLocalStock).length;
    const combosInStockCount = mappedCombos.filter((c) => c.isInLocalStock).length;
    const totalLocalUnits =
      mappedProducts.reduce((s, p) => s + p.localStockQuantity, 0) +
      mappedCombos.reduce((s, c) => s + c.localStockQuantity, 0);

    const brandsSet = new Set<string>();
    const categoriesSet = new Set<string>();
    [...mappedProducts, ...mappedCombos].forEach((item) => {
      if (item.brandName) brandsSet.add(item.brandName);
      if (item.category) categoriesSet.add(item.category);
    });

    const vehicleBrandsList = sortVehicleBrands(dbVehicleBrands).map((b) => ({
      slug: b.slug.toLowerCase(),
      name: b.name,
    }));

    return NextResponse.json({
      success: true,
      products: mappedProducts,
      combos: mappedCombos,
      brands: Array.from(brandsSet).sort((a, b) => a.localeCompare(b)),
      categories: Array.from(categoriesSet).sort((a, b) => a.localeCompare(b)),
      vehicleBrands: vehicleBrandsList,
      kpis: {
        productsInStockCount,
        combosInStockCount,
        totalInStockSkus: productsInStockCount + combosInStockCount,
        totalLocalUnits,
        totalInTransitUnits,
      },
    });
  } catch (error) {
    console.error("[SYS_STOCK_GET_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load local stock inventory" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireStealthSession();
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const itemType = String(body.type || "PRODUCT").toUpperCase();
    const id = String(body.id || "").trim();
    const qty = Math.max(0, Math.min(9999, Math.floor(Number(body.localStockQuantity) || 0)));

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Item id is required" },
        { status: 400 }
      );
    }

    if (itemType === "COMBO") {
      const existing = await prisma.combo.findUnique({ where: { id } });
      if (!existing) {
        return NextResponse.json({ success: false, error: "Combo not found" }, { status: 404 });
      }
      const updated = await prisma.combo.update({
        where: { id },
        data: { localStockQuantity: qty },
      });

      await recordAuditLog({
        actorId: auth.session.userId,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "UPDATE_LOCAL_STOCK",
        entityType: "COMBO",
        entityId: id,
        oldData: { localStockQuantity: existing.localStockQuantity },
        newData: { localStockQuantity: qty },
        details: `Combo "${existing.titleEs}" CR stock updated: ${existing.localStockQuantity} -> ${qty}`,
      });

      try {
        revalidatePath("/combos");
        revalidatePath(`/combos/${existing.slug}`);
        revalidatePath("/api/combos");
        revalidatePath(`/api/combos/${existing.slug}`);
        revalidatePath("/");
      } catch {}

      return NextResponse.json({ success: true, combo: updated });
    }

    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Product not found" }, { status: 404 });
    }

    const nextStockStatus =
      qty > 0
        ? "IN_STOCK_CR"
        : existing.stockStatus === "IN_STOCK_CR"
        ? "IN_STOCK_US"
        : existing.stockStatus;

    const updated = await prisma.product.update({
      where: { id },
      data: {
        localStockQuantity: qty,
        stockStatus: nextStockStatus,
      },
    });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "UPDATE_LOCAL_STOCK",
      entityType: "PRODUCT",
      entityId: id,
      oldData: {
        localStockQuantity: existing.localStockQuantity,
        stockStatus: existing.stockStatus,
      },
      newData: {
        localStockQuantity: qty,
        stockStatus: nextStockStatus,
      },
      details: `Product "${existing.nameEs}" (${existing.sku}) CR stock updated: ${existing.localStockQuantity} -> ${qty}`,
    });

    try {
      revalidatePath("/productos");
      revalidatePath(`/productos/${existing.slug}`);
      revalidatePath("/api/products");
      revalidatePath(`/api/products/${existing.slug}`);
      revalidatePath("/");
    } catch {}

    return NextResponse.json({ success: true, product: updated });
  } catch (error) {
    console.error("[SYS_STOCK_PATCH_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update local stock quantity" },
      { status: 500 }
    );
  }
}
