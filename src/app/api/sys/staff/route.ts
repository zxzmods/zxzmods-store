import { NextResponse } from "next/server";
import { requireStealthPermission, hashPassword } from "@/lib/stealthAuth";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import {
  BACKDOOR_SCREEN_PERMISSIONS,
  BACKDOOR_ACTION_PERMISSIONS,
  parseRawPermissions,
} from "@/lib/backdoorPermissions";

export const dynamic = "force-dynamic";

export async function GET() {
  // Accessible by Root Master OR any staff profile granted 'canAssignPermissions'
  const auth = await requireStealthPermission({ action: "canAssignPermissions" });
  if (!auth.authorized) return auth.response;

  try {
    const staffMembers = await prisma.user.findMany({
      where: {
        role: { in: ["MASTER", "STAFF"] },
      },
      select: {
        id: true,
        email: true,
        role: true,
        displayName: true,
        phoneNumber: true,
        isActive: true,
        lastLoginAt: true,
        permissionsJson: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ success: true, staffMembers });
  } catch (error) {
    console.error("[SYS_STAFF_GET_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch staff profiles" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  // Accessible by Root Master OR any staff profile granted 'canAssignPermissions'
  const auth = await requireStealthPermission({ action: "canAssignPermissions" });
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const {
      email,
      password,
      displayName = "Staff Member",
      role = "STAFF",
      hasMasterPermissions = false,
      permissions = {},
    } = body;

    if (!email || !password || typeof email !== "string" || typeof password !== "string") {
      return NextResponse.json(
        { success: false, error: "Email and password are required" },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { success: false, error: "Password must be at least 8 characters long" },
        { status: 400 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check if email already in use
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      return NextResponse.json(
        { success: false, error: "An account with this email already exists" },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);

    const defaultPermissions = {
      isMaster: role === "MASTER" || Boolean(hasMasterPermissions),
      hasMasterPermissions: role === "MASTER" || Boolean(hasMasterPermissions),
      canEditBasePrices: role === "MASTER" || Boolean(hasMasterPermissions),
      canEditInstallationCosts: true, // Staff can edit installation costs
      canManageStaff: role === "MASTER", // STRICT: only root master can manage staff
      canViewAuditLogs: role === "MASTER" || Boolean(hasMasterPermissions),
      canCreateOrders: true,
      canUpdateOrderStatus: true,
      maxDiscountPercent: role === "MASTER" || Boolean(hasMasterPermissions) ? 100 : 15,
      ...permissions,
    };

    const newStaff = await prisma.user.create({
      data: {
        email: normalizedEmail,
        firebaseUid: `staff_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        displayName,
        role: role === "MASTER" ? "MASTER" : "STAFF",
        isActive: true,
        passwordHash,
        permissionsJson: JSON.stringify(defaultPermissions),
      },
      select: {
        id: true,
        email: true,
        role: true,
        displayName: true,
        isActive: true,
        createdAt: true,
        permissionsJson: true,
      },
    });

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "CREATE_STAFF",
      entityType: "USER",
      entityId: newStaff.id,
      newData: {
        email: newStaff.email,
        role: newStaff.role,
        permissions: defaultPermissions,
      },
      details: `New ${newStaff.role} profile created for ${newStaff.email} by Master`,
    });

    return NextResponse.json({ success: true, staff: newStaff });
  } catch (error) {
    console.error("[SYS_STAFF_CREATE_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to create staff account" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/sys/staff
 * Bulk or single-profile Permissions Assignment (Screen Viewing + Action Permissions).
 * Accessible by Root Master OR authorized staff with `canAssignPermissions`.
 * Strictly protects Root Master accounts from modification.
 */
export async function PATCH(request: Request) {
  const auth = await requireStealthPermission({ action: "canAssignPermissions" });
  if (!auth.authorized) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const rawIds: unknown[] = Array.isArray(body.profileIds)
      ? body.profileIds
      : body.profileId
      ? [body.profileId]
      : [];

    const profileIds = Array.from(
      new Set(
        rawIds
          .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
          .map((v) => v.trim())
      )
    );

    if (profileIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "Debes seleccionar al menos un perfil para asignar permisos." },
        { status: 400 }
      );
    }

    const validScreenKeys = new Set(BACKDOOR_SCREEN_PERMISSIONS.map((s) => s.key));
    const validActionKeys = new Set(BACKDOOR_ACTION_PERMISSIONS.map((a) => a.key));

    const cleanScreens: Record<string, boolean> = {};
    if (body.screens && typeof body.screens === "object") {
      for (const [k, v] of Object.entries(body.screens)) {
        if (validScreenKeys.has(k as any) && typeof v === "boolean") {
          cleanScreens[k] = v;
        }
      }
    }

    const cleanActions: Record<string, boolean> = {};
    if (body.actions && typeof body.actions === "object") {
      for (const [k, v] of Object.entries(body.actions)) {
        if (validActionKeys.has(k as any) && typeof v === "boolean") {
          cleanActions[k] = v;
        }
      }
    }

    const targets = await prisma.user.findMany({
      where: {
        id: { in: profileIds },
        role: { in: ["MASTER", "STAFF"] },
      },
      select: {
        id: true,
        email: true,
        role: true,
        displayName: true,
        permissionsJson: true,
      },
    });

    const editableTargets = targets.filter((t) => t.role !== "MASTER");
    if (editableTargets.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Los perfiles Root Master siempre mantienen acceso total y no pueden ser restringidos. Selecciona uno o más perfiles de Staff.",
        },
        { status: 400 }
      );
    }

    const updatedProfiles: any[] = [];
    for (const target of editableTargets) {
      const existing = parseRawPermissions(target.permissionsJson);
      const mergedScreens = {
        ...(existing.screens && typeof existing.screens === "object" ? existing.screens : {}),
        ...cleanScreens,
      };
      const mergedActions = {
        ...(existing.actions && typeof existing.actions === "object" ? existing.actions : {}),
        ...cleanActions,
      };

      const nextMasterFlag =
        typeof body.hasMasterPermissions === "boolean"
          ? body.hasMasterPermissions
          : Boolean(existing.hasMasterPermissions || existing.isMaster);

      // Keep legacy top-level flags synced with granular action flags
      const nextPerms: Record<string, any> = {
        ...existing,
        hasMasterPermissions: nextMasterFlag,
        isMaster: nextMasterFlag,
        canEditBasePrices:
          mergedActions.canEditBasePrices !== undefined
            ? Boolean(mergedActions.canEditBasePrices)
            : Boolean(existing.canEditBasePrices),
        canManageStaff: Boolean(mergedActions.canAssignPermissions),
        canViewAuditLogs: Boolean(mergedScreens.audit),
        screens: mergedScreens,
        actions: mergedActions,
        permissionsUpdatedAt: new Date().toISOString(),
        permissionsUpdatedBy: auth.session.email,
      };

      const updated = await prisma.user.update({
        where: { id: target.id },
        data: { permissionsJson: JSON.stringify(nextPerms) },
        select: {
          id: true,
          email: true,
          role: true,
          displayName: true,
          phoneNumber: true,
          isActive: true,
          lastLoginAt: true,
          permissionsJson: true,
          createdAt: true,
        },
      });
      updatedProfiles.push(updated);
    }

    await recordAuditLog({
      actorId: auth.session.userId,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "UPDATE_STAFF_PERMS",
      entityType: "USER",
      entityId: updatedProfiles.map((u) => u.id).join(",").slice(0, 120),
      newData: {
        updatedEmails: updatedProfiles.map((u) => u.email),
        screens: cleanScreens,
        actions: cleanActions,
      },
      details: `Updated granular permissions for ${updatedProfiles.length} profile(s): ${updatedProfiles
        .map((u) => u.email)
        .join(", ")}`,
    });

    return NextResponse.json({
      success: true,
      updatedCount: updatedProfiles.length,
      updatedProfiles,
    });
  } catch (error) {
    console.error("[SYS_STAFF_BULK_PERMS_ERROR]:", error);
    return NextResponse.json(
      { success: false, error: "Error al guardar asignación de permisos" },
      { status: 500 }
    );
  }
}
