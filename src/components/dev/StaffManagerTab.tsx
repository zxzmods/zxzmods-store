"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useLanguage } from "@/context/LanguageContext";
import {
  Users,
  UserPlus,
  Power,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  CheckSquare,
  Square,
  Search,
  Save,
  Lock,
  Sparkles,
} from "lucide-react";
import {
  BackdoorModal,
  BackdoorConfirmDialog,
} from "./BackdoorDesignPrimitives";
import {
  BACKDOOR_SCREEN_PERMISSIONS,
  BACKDOOR_ACTION_PERMISSIONS,
  PERMISSION_PRESETS,
  resolveEffectivePermissions,
  countGrantedPermissions,
  type BackdoorScreenKey,
  type BackdoorActionKey,
  type PermissionPreset,
} from "@/lib/backdoorPermissions";

interface StaffProfile {
  id: string;
  email: string;
  role: "MASTER" | "STAFF";
  displayName: string | null;
  phoneNumber: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  permissionsJson?: string | null;
  createdAt: string;
}

interface StaffManagerTabProps {
  onPermissionsUpdated?: () => void;
}

export function StaffManagerTab({ onPermissionsUpdated }: StaffManagerTabProps = {}) {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [activeSection, setActiveSection] = useState<"PROFILES" | "PERMISSIONS">("PROFILES");
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // Permissions Assignment State (Single & Bulk Multi-Profile)
  const [permSearch, setPermSearch] = useState("");
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([]);
  const [draftScreens, setDraftScreens] = useState<Record<BackdoorScreenKey, boolean>>(() => {
    const base = resolveEffectivePermissions("STAFF", null);
    return base.screens;
  });
  const [draftActions, setDraftActions] = useState<Record<BackdoorActionKey, boolean>>(() => {
    const base = resolveEffectivePermissions("STAFF", null);
    return base.actions;
  });
  const [savingPerms, setSavingPerms] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newHasMasterPerms, setNewHasMasterPerms] = useState(false);
  const [creating, setCreating] = useState(false);

  const [resetStaff, setResetStaff] = useState<StaffProfile | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState("");
  const [resetting, setResetting] = useState(false);

  // Custom Confirm Dialog State (Zero window.confirm)
  const [confirmAction, setConfirmAction] = useState<{
    type: "TOGGLE_ACTIVE" | "TOGGLE_MASTER";
    staff: StaffProfile;
    nextValue: boolean;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; msg: string } | null>(
    null
  );

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/sys/staff");
      const data = await res.json();
      if (res.ok && data.success) {
        setStaffList(data.staffMembers || []);
      }
    } catch (err) {
      console.error("Failed to fetch staff list:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  const editableStaffProfiles = useMemo(
    () => staffList.filter((m) => m.role !== "MASTER"),
    [staffList]
  );

  const filteredPermProfiles = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return staffList;
    return staffList.filter(
      (m) =>
        m.email.toLowerCase().includes(q) ||
        (m.displayName || "").toLowerCase().includes(q)
    );
  }, [staffList, permSearch]);

  const loadDraftFromProfile = useCallback((profile: StaffProfile) => {
    const eff = resolveEffectivePermissions(profile.role, profile.permissionsJson);
    setDraftScreens({ ...eff.screens });
    setDraftActions({ ...eff.actions });
  }, []);

  const handleOpenProfilePermissions = (profile: StaffProfile) => {
    if (profile.role === "MASTER") return;
    setSelectedProfileIds([profile.id]);
    loadDraftFromProfile(profile);
    setActiveSection("PERMISSIONS");
    setFeedback(null);
  };

  const handleToggleSelectProfile = (profile: StaffProfile) => {
    if (profile.role === "MASTER") return;
    setSelectedProfileIds((prev) => {
      const exists = prev.includes(profile.id);
      const next = exists
        ? prev.filter((id) => id !== profile.id)
        : [...prev, profile.id];
      if (next.length === 1) {
        const single = staffList.find((s) => s.id === next[0]);
        if (single) loadDraftFromProfile(single);
      } else if (prev.length === 0 && next.length === 1) {
        loadDraftFromProfile(profile);
      }
      return next;
    });
  };

  const handleSelectAllEditable = () => {
    const allIds = editableStaffProfiles.map((m) => m.id);
    setSelectedProfileIds(allIds);
    if (allIds.length === 1) {
      loadDraftFromProfile(editableStaffProfiles[0]);
    }
  };

  const handleApplyPreset = (preset: PermissionPreset) => {
    setDraftScreens({ ...preset.screens });
    setDraftActions({ ...preset.actions });
  };

  const handleToggleSectionScreens = (
    section: "main" | "operations" | "catalog" | "system",
    enable: boolean
  ) => {
    setDraftScreens((prev) => {
      const next = { ...prev };
      for (const meta of BACKDOOR_SCREEN_PERMISSIONS) {
        if (meta.section === section) {
          next[meta.key] = enable;
        }
      }
      return next;
    });
  };

  const handleSavePermissions = async () => {
    if (selectedProfileIds.length === 0 || savingPerms) return;
    setSavingPerms(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/sys/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileIds: selectedProfileIds,
          screens: draftScreens,
          actions: draftActions,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const updatedMap = new Map<string, string | null>(
          (data.updated || []).map((u: { id: string; permissionsJson: string | null }) => [
            u.id,
            u.permissionsJson,
          ])
        );
        setStaffList((prev) =>
          prev.map((m) =>
            updatedMap.has(m.id)
              ? { ...m, permissionsJson: updatedMap.get(m.id) ?? m.permissionsJson }
              : m
          )
        );
        setFeedback({
          type: "success",
          msg: isEs
            ? `Permisos guardados correctamente en ${data.updatedCount || selectedProfileIds.length} perfil(es). Los cambios aplican de inmediato.`
            : `Permissions saved for ${data.updatedCount || selectedProfileIds.length} profile(s). Changes take effect immediately.`,
        });
        onPermissionsUpdated?.();
      } else {
        setFeedback({
          type: "error",
          msg:
            data.error ||
            (isEs
              ? "No se pudieron guardar los permisos."
              : "Failed to save permissions."),
        });
      }
    } catch (err) {
      console.error("Save permissions error:", err);
      setFeedback({
        type: "error",
        msg: isEs
          ? "Error de conexión al guardar permisos."
          : "Network error while saving permissions.",
      });
    } finally {
      setSavingPerms(false);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail || !newPassword || creating) return;

    setCreating(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/sys/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newEmail,
          password: newPassword,
          displayName: newDisplayName || (isEs ? "Personal Técnico" : "Technical Staff"),
          role: "STAFF",
          hasMasterPermissions: newHasMasterPerms,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setIsModalOpen(false);
        setNewEmail("");
        setNewDisplayName("");
        setNewPassword("");
        setNewHasMasterPerms(false);
        fetchStaff();
        setFeedback({
          type: "success",
          msg: isEs
            ? `Perfil para ${data.staff.email} creado correctamente con ${
                newHasMasterPerms ? "PERMISOS DE MASTER" : "permisos estándar"
              }.`
            : `Profile for ${data.staff.email} created with ${
                newHasMasterPerms ? "MASTER PERMISSIONS" : "standard permissions"
              }.`,
        });
      } else {
        setFeedback({
          type: "error",
          msg:
            data.message ||
            data.error ||
            (isEs ? "Error al crear cuenta de personal." : "Failed to create staff profile."),
        });
      }
    } catch (err) {
      console.error("Create staff error:", err);
      setFeedback({
        type: "error",
        msg: isEs ? "Error de red al crear staff." : "Network error while creating staff.",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleExecuteConfirmAction = async () => {
    if (!confirmAction) return;
    setConfirmLoading(true);
    setFeedback(null);

    try {
      if (confirmAction.type === "TOGGLE_ACTIVE") {
        const res = await fetch(`/api/sys/staff/${confirmAction.staff.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: confirmAction.nextValue }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setStaffList((prev) =>
            prev.map((s) =>
              s.id === confirmAction.staff.id
                ? { ...s, isActive: confirmAction.nextValue }
                : s
            )
          );
          setFeedback({
            type: "success",
            msg: isEs
              ? `Acceso para ${confirmAction.staff.email} ${
                  confirmAction.nextValue ? "ACTIVADO" : "SUSPENDIDO"
                }.`
              : `Access for ${confirmAction.staff.email} ${
                  confirmAction.nextValue ? "ACTIVATED" : "SUSPENDED"
                }.`,
          });
        } else {
          setFeedback({
            type: "error",
            msg:
              data.error ||
              (isEs ? "Error al cambiar estado de acceso." : "Failed to update status."),
          });
        }
      } else {
        const res = await fetch(`/api/sys/staff/${confirmAction.staff.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ hasMasterPermissions: confirmAction.nextValue }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setStaffList((prev) =>
            prev.map((s) =>
              s.id === confirmAction.staff.id
                ? { ...s, permissionsJson: data.staff.permissionsJson }
                : s
            )
          );
          setFeedback({
            type: "success",
            msg: isEs
              ? `Permisos de Master ${
                  confirmAction.nextValue ? "OTORGADOS" : "REVOCADOS"
                } para ${confirmAction.staff.email}.`
              : `Master permissions ${
                  confirmAction.nextValue ? "GRANTED" : "REVOKED"
                } for ${confirmAction.staff.email}.`,
          });
        } else {
          setFeedback({
            type: "error",
            msg:
              data.error ||
              (isEs ? "Error al actualizar permisos." : "Failed to update permissions."),
          });
        }
      }
    } catch (err) {
      console.error("Staff action error:", err);
      setFeedback({
        type: "error",
        msg: isEs
          ? "Error de conexión al actualizar perfil."
          : "Network error while updating profile.",
      });
    } finally {
      setConfirmLoading(false);
      setConfirmAction(null);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetStaff || !resetPasswordVal || resetting) return;

    setResetting(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/sys/staff/${resetStaff.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: resetPasswordVal }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        const targetEmail = resetStaff.email;
        setResetStaff(null);
        setResetPasswordVal("");
        setFeedback({
          type: "success",
          msg: isEs
            ? `Contraseña actualizada para ${targetEmail}.`
            : `Password updated for ${targetEmail}.`,
        });
      } else {
        setFeedback({
          type: "error",
          msg:
            data.error ||
            (isEs ? "Error al actualizar contraseña." : "Failed to update password."),
        });
      }
    } catch (err) {
      console.error("Reset error:", err);
      setFeedback({
        type: "error",
        msg: isEs ? "Error de red al cambiar contraseña." : "Network error resetting password.",
      });
    } finally {
      setResetting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="zxz-card p-5 flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="zxz-skeleton h-5 w-64" />
            <div className="zxz-skeleton h-3.5 w-80 max-w-full" />
          </div>
          <div className="zxz-skeleton h-10 w-40 rounded-xl" />
        </div>
        <div className="zxz-card p-5 space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="zxz-skeleton h-14 w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2.5 border ${
            feedback.type === "success"
              ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
              : "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="font-medium">{feedback.msg}</span>
        </div>
      )}

      {/* Header Card + Section Switcher */}
      <div className="zxz-card overflow-hidden">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-lg sm:text-xl font-bold text-[#0F172A] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#C02030]" />
              <span>
                {isEs
                  ? "Personal y Permisos Corporativos"
                  : "Staff & Corporate Permissions"}
              </span>
            </h1>
            <p className="text-xs text-[#64748B]">
              {isEs
                ? "Administra perfiles del Backdoor y asigna permisos específicos de visualización de pantallas y acciones a uno o múltiples perfiles."
                : "Manage Backdoor profiles and assign granular screen viewing and action permissions to one or multiple profiles."}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="zxz-btn-primary w-full sm:w-auto shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>{isEs ? "Nuevo Usuario Staff" : "New Staff User"}</span>
          </button>
        </div>

        {/* Section Tabs: Staff Profiles | Permissions Assignment */}
        <div className="px-5 pt-1 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center gap-5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveSection("PROFILES")}
            className={`py-3 text-xs font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              activeSection === "PROFILES"
                ? "border-[#C02030] text-[#0F172A]"
                : "border-transparent text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{isEs ? "Perfiles de Staff" : "Staff Profiles"}</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-white border border-[#E2E8F0] text-[#334155]">
              {staffList.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSection("PERMISSIONS");
              if (selectedProfileIds.length === 0 && editableStaffProfiles.length > 0) {
                setSelectedProfileIds([editableStaffProfiles[0].id]);
                loadDraftFromProfile(editableStaffProfiles[0]);
              }
            }}
            className={`py-3 text-xs font-bold border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
              activeSection === "PERMISSIONS"
                ? "border-[#C02030] text-[#0F172A]"
                : "border-transparent text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{isEs ? "Asignación de Permisos" : "Permissions Assignment"}</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          SECTION 1: STAFF PROFILES DIRECTORY
         ===================================================================== */}
      {activeSection === "PROFILES" && (
        <>
      {/* Desktop Table */}
      <div className="hidden md:block zxz-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase text-[11px] font-semibold">
              <tr>
                <th className="px-4 py-3.5">{isEs ? "Usuario / Nombre" : "User / Name"}</th>
                <th className="px-4 py-3.5">{isEs ? "Rol Base" : "Base Role"}</th>
                <th className="px-4 py-3.5">{isEs ? "Nivel / Permisos" : "Access / Permissions"}</th>
                <th className="px-4 py-3.5">{isEs ? "Estado" : "Status"}</th>
                <th className="px-4 py-3.5">{isEs ? "Último Acceso" : "Last Login"}</th>
                <th className="px-4 py-3.5 text-right">{isEs ? "Acciones" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {staffList.map((member) => {
                const isRootMaster = member.role === "MASTER";
                const eff = resolveEffectivePermissions(member.role, member.permissionsJson);
                const counts = countGrantedPermissions(eff);
                const hasMasterPerms = eff.hasMasterPermissions;

                return (
                  <tr key={member.id} className="hover:bg-[#F8FAFC] transition">
                    <td className="px-4 py-3.5">
                      <span className="font-bold text-[#0F172A] block">{member.email}</span>
                      <span className="text-[#64748B] text-[11px]">
                        {member.displayName || (isEs ? "Personal" : "Staff")}
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                          isRootMaster
                            ? "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
                            : "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]"
                        }`}
                      >
                        {member.role}
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      {isRootMaster ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Root Master</span>
                        </span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                type: "TOGGLE_MASTER",
                                staff: member,
                                nextValue: !hasMasterPerms,
                              })
                            }
                            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                              hasMasterPerms
                                ? "bg-[#0F172A] text-white border-[#0F172A] hover:bg-[#1E293B]"
                                : "bg-[#F8FAFC] text-[#334155] border-[#CBD5E1] hover:bg-[#F1F5F9]"
                            }`}
                          >
                            {hasMasterPerms ? (
                              <>
                                <ShieldCheck className="w-3.5 h-3.5 text-[#38BDF8]" />
                                <span>{isEs ? "Permisos Master" : "Master Access"}</span>
                              </>
                            ) : (
                              <span>
                                {isEs ? "+ Asignar Master" : "+ Grant Master"}
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenProfilePermissions(member)}
                            className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-1 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] border border-[#CBD5E1] transition cursor-pointer"
                            title={
                              isEs
                                ? "Configurar pantallas y acciones de este perfil"
                                : "Configure screens and actions for this profile"
                            }
                          >
                            <Sliders className="w-3 h-3 text-[#0284C7]" />
                            <span>
                              {counts.screensCount}/{counts.totalScreens}{" "}
                              {isEs ? "pant." : "scr."} • {counts.actionsCount}/
                              {counts.totalActions} {isEs ? "acc." : "act."}
                            </span>
                          </button>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                          member.isActive
                            ? "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]"
                            : "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            member.isActive ? "bg-[#059669]" : "bg-[#991B1B]"
                          }`}
                        />
                        {member.isActive
                          ? isEs
                            ? "Activo"
                            : "Active"
                          : isEs
                          ? "Suspendido"
                          : "Suspended"}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 text-[#64748B] font-mono tabular-nums text-[11px]">
                      {member.lastLoginAt
                        ? new Date(member.lastLoginAt).toLocaleString()
                        : isEs
                        ? "Sin registros"
                        : "Never"}
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!isRootMaster && (
                          <button
                            type="button"
                            onClick={() => handleOpenProfilePermissions(member)}
                            className="h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#0F172A] text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                            title={isEs ? "Asignar permisos" : "Assign permissions"}
                          >
                            <Sliders className="w-3.5 h-3.5 text-[#0284C7]" />
                            <span>{isEs ? "Permisos" : "Perms"}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setResetStaff(member)}
                          className="w-8 h-8 rounded-lg border border-[#E2E8F0] hover:bg-[#F1F5F9] text-[#334155] flex items-center justify-center transition cursor-pointer"
                          title={isEs ? "Cambiar contraseña" : "Reset password"}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>

                        {!isRootMaster && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                type: "TOGGLE_ACTIVE",
                                staff: member,
                                nextValue: !member.isActive,
                              })
                            }
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition cursor-pointer ${
                              member.isActive
                                ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-red-100"
                                : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] hover:bg-emerald-100"
                            }`}
                            title={
                              member.isActive
                                ? isEs
                                  ? "Suspender acceso"
                                  : "Suspend access"
                                : isEs
                                ? "Activar acceso"
                                : "Activate access"
                            }
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards (< 768px) */}
      <div className="md:hidden space-y-3">
        {staffList.map((member) => {
          const isRootMaster = member.role === "MASTER";
          const eff = resolveEffectivePermissions(member.role, member.permissionsJson);
          const counts = countGrantedPermissions(eff);
          const hasMasterPerms = eff.hasMasterPermissions;

          return (
            <div key={member.id} className="zxz-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-bold text-sm text-[#0F172A] block truncate">
                    {member.email}
                  </span>
                  <span className="text-xs text-[#64748B] block truncate">
                    {member.displayName || (isEs ? "Personal" : "Staff")}
                  </span>
                  {!isRootMaster && (
                    <span className="text-[10px] font-mono text-[#64748B] block mt-0.5">
                      {counts.screensCount}/{counts.totalScreens}{" "}
                      {isEs ? "pantallas" : "screens"} • {counts.actionsCount}/
                      {counts.totalActions} {isEs ? "acciones" : "actions"}
                    </span>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                    member.isActive
                      ? "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]"
                      : "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
                  }`}
                >
                  {member.isActive
                    ? isEs
                      ? "Activo"
                      : "Active"
                    : isEs
                    ? "Suspendido"
                    : "Suspended"}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                {isRootMaster ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Root Master</span>
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          type: "TOGGLE_MASTER",
                          staff: member,
                          nextValue: !hasMasterPerms,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition cursor-pointer ${
                        hasMasterPerms
                          ? "bg-[#0F172A] text-white border-[#0F172A]"
                          : "bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]"
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>
                        {hasMasterPerms
                          ? isEs
                            ? "Master"
                            : "Master"
                          : isEs
                          ? "+ Master"
                          : "+ Master"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenProfilePermissions(member)}
                      className="zxz-btn-secondary !min-h-[34px] !px-2.5 !py-1 !text-xs"
                    >
                      <Sliders className="w-3.5 h-3.5 text-[#0284C7]" />
                      <span>{isEs ? "Permisos" : "Perms"}</span>
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setResetStaff(member)}
                    className="zxz-btn-secondary !min-h-[36px] !px-3 !py-1.5 !text-xs"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isEs ? "Clave" : "Key"}</span>
                  </button>

                  {!isRootMaster && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          type: "TOGGLE_ACTIVE",
                          staff: member,
                          nextValue: !member.isActive,
                        })
                      }
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        member.isActive
                          ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                          : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
        </>
      )}

      {/* =====================================================================
          SECTION 2: PERMISSIONS ASSIGNMENT (SINGLE OR MULTI-PROFILE BULK)
         ===================================================================== */}
      {activeSection === "PERMISSIONS" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN: Profile Selector (Single or Multiple Profiles) */}
          <div className="lg:col-span-4 zxz-card overflow-hidden">
            <div className="p-4 border-b border-[#E2E8F0] space-y-3 bg-[#F8FAFC]">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A]">
                  {isEs ? "1. Seleccionar Perfil(es)" : "1. Select Profile(s)"}
                </h2>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  {isEs
                    ? "Marca uno para editar sus permisos actuales, o selecciona varios para aplicar la misma configuración en bloque."
                    : "Select one to edit their current permissions, or select multiple to apply the same configuration in bulk."}
                </p>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={permSearch}
                  onChange={(e) => setPermSearch(e.target.value)}
                  placeholder={isEs ? "Buscar correo o nombre..." : "Search email or name..."}
                  className="zxz-input !pl-8 !h-9 !text-xs"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono font-bold text-[#0F172A]">
                  {selectedProfileIds.length}{" "}
                  {isEs ? "seleccionado(s)" : "selected"}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllEditable}
                    className="font-semibold text-[#0284C7] hover:underline cursor-pointer"
                  >
                    {isEs ? "Todos" : "Select all"}
                  </button>
                  {selectedProfileIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedProfileIds([])}
                      className="font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      {isEs ? "Limpiar" : "Clear"}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="divide-y divide-[#E2E8F0] max-h-[520px] overflow-y-auto bg-white">
              {filteredPermProfiles.map((member) => {
                const isRootMaster = member.role === "MASTER";
                const checked = selectedProfileIds.includes(member.id);
                const eff = resolveEffectivePermissions(member.role, member.permissionsJson);
                const counts = countGrantedPermissions(eff);

                return (
                  <button
                    key={member.id}
                    type="button"
                    disabled={isRootMaster}
                    onClick={() => handleToggleSelectProfile(member)}
                    className={`w-full text-left p-3.5 flex items-start gap-2.5 transition ${
                      isRootMaster
                        ? "bg-[#F8FAFC] opacity-75 cursor-not-allowed"
                        : checked
                        ? "bg-[#FEF2F2]/60 hover:bg-[#FEF2F2] cursor-pointer"
                        : "hover:bg-[#F8FAFC] cursor-pointer"
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {isRootMaster ? (
                        <Lock className="w-4 h-4 text-[#94A3B8]" />
                      ) : checked ? (
                        <CheckSquare className="w-4 h-4 text-[#C02030]" />
                      ) : (
                        <Square className="w-4 h-4 text-[#94A3B8]" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-[#0F172A] truncate">
                          {member.displayName || member.email.split("@")[0]}
                        </span>
                        {isRootMaster ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] shrink-0">
                            ROOT
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-[#64748B] shrink-0">
                            {counts.screensCount}/{counts.totalScreens} • {counts.actionsCount}/
                            {counts.totalActions}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#64748B] block truncate">
                        {member.email}
                      </span>
                      {isRootMaster && (
                        <span className="text-[10px] text-[#991B1B] block mt-0.5">
                          {isEs
                            ? "Acceso completo bloqueado (no editable)"
                            : "Full locked access (non-editable)"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}

              {editableStaffProfiles.length === 0 && (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  {isEs
                    ? "Crea al menos un usuario Staff para asignar permisos granulares."
                    : "Create at least one Staff user to assign granular permissions."}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Granular Screen Viewing & Action Permissions Matrix */}
          <div className="lg:col-span-8 space-y-4">
            {/* Top Action Bar + Quick Presets */}
            <div className="zxz-card p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">
                    {isEs
                      ? "2. Configurar Permisos de Pantallas y Acciones"
                      : "2. Configure Screen Viewing & Action Permissions"}
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {selectedProfileIds.length === 0
                      ? isEs
                        ? "Selecciona uno o más perfiles a la izquierda para comenzar."
                        : "Select one or more profiles on the left to begin."
                      : selectedProfileIds.length === 1
                      ? (() => {
                          const target = staffList.find((s) => s.id === selectedProfileIds[0]);
                          return isEs
                            ? `Editando permisos de: ${target?.displayName || target?.email || ""}`
                            : `Editing permissions for: ${target?.displayName || target?.email || ""}`;
                        })()
                      : isEs
                      ? `Modo múltiple: al guardar se aplicará esta matriz a ${selectedProfileIds.length} perfiles simultáneamente.`
                      : `Bulk mode: saving will apply this matrix to ${selectedProfileIds.length} profiles simultaneously.`}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={selectedProfileIds.length === 0 || savingPerms}
                  onClick={handleSavePermissions}
                  className="zxz-btn-primary w-full sm:w-auto shrink-0 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {savingPerms
                      ? isEs
                        ? "Guardando..."
                        : "Saving..."
                      : selectedProfileIds.length > 1
                      ? isEs
                        ? `Aplicar a ${selectedProfileIds.length} Perfiles`
                        : `Apply to ${selectedProfileIds.length} Profiles`
                      : isEs
                      ? "Guardar Permisos"
                      : "Save Permissions"}
                  </span>
                </button>
              </div>

              {/* 1-Click Role Presets */}
              <div className="pt-3 border-t border-[#E2E8F0] space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>{isEs ? "Plantillas Rápidas:" : "Quick Presets:"}</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {PERMISSION_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={selectedProfileIds.length === 0}
                      onClick={() => handleApplyPreset(preset)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#0F172A] hover:text-white hover:border-[#0F172A] text-[#334155] transition cursor-pointer disabled:opacity-45"
                    >
                      {isEs ? preset.labelEs : preset.labelEn}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Screen Viewing Permissions Grouped by Sidebar Section */}
            <div className="zxz-card p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                    {isEs
                      ? "Permisos de Visualización de Pantallas"
                      : "Screen Viewing Permissions"}
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    {isEs
                      ? "Controla exactamente qué secciones del Backdoor puede ver y abrir cada perfil."
                      : "Controls exactly which Backdoor screens each profile can view and open."}
                  </p>
                </div>
                <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]">
                  {BACKDOOR_SCREEN_PERMISSIONS.filter((s) => draftScreens[s.key]).length} /{" "}
                  {BACKDOOR_SCREEN_PERMISSIONS.length}
                </span>
              </div>

              <div className="space-y-4">
                {(
                  [
                    { id: "main", es: "Menú Principal", en: "Main Menu" },
                    { id: "operations", es: "Operaciones", en: "Operations" },
                    { id: "catalog", es: "Catálogo y Taller", en: "Catalog & Garage" },
                    { id: "system", es: "Administración", en: "Administration" },
                  ] as const
                ).map((group) => {
                  const groupScreens = BACKDOOR_SCREEN_PERMISSIONS.filter(
                    (s) => s.section === group.id
                  );
                  const allOn = groupScreens.every((s) => draftScreens[s.key]);
                  return (
                    <div
                      key={group.id}
                      className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F172A]">
                          {isEs ? group.es : group.en}
                        </span>
                        <button
                          type="button"
                          disabled={selectedProfileIds.length === 0}
                          onClick={() => handleToggleSectionScreens(group.id, !allOn)}
                          className="text-[11px] font-semibold text-[#0284C7] hover:underline cursor-pointer disabled:opacity-40"
                        >
                          {allOn
                            ? isEs
                              ? "Desactivar sección"
                              : "Disable section"
                            : isEs
                            ? "Activar toda la sección"
                            : "Enable entire section"}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {groupScreens.map((sc) => {
                          const enabled = Boolean(draftScreens[sc.key]);
                          return (
                            <label
                              key={sc.key}
                              className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border text-xs transition ${
                                selectedProfileIds.length === 0
                                  ? "opacity-50 cursor-not-allowed bg-white border-[#E2E8F0]"
                                  : enabled
                                  ? "bg-white border-[#0F172A] shadow-2xs cursor-pointer"
                                  : "bg-white border-[#E2E8F0] hover:border-[#CBD5E1] cursor-pointer"
                              }`}
                            >
                              <span
                                className={`font-semibold truncate ${
                                  enabled ? "text-[#0F172A]" : "text-[#64748B]"
                                }`}
                              >
                                {isEs ? sc.labelEs : sc.labelEn}
                              </span>
                              <input
                                type="checkbox"
                                disabled={selectedProfileIds.length === 0}
                                checked={enabled}
                                onChange={(e) => {
                                  const nextVal = e.target.checked;
                                  setDraftScreens((prev) => ({ ...prev, [sc.key]: nextVal }));
                                  if (sc.key === "staff" && !nextVal) {
                                    setDraftActions((prev) => ({
                                      ...prev,
                                      canAssignPermissions: false,
                                    }));
                                  }
                                }}
                                className="w-4 h-4 accent-[#C02030] rounded border-[#CBD5E1] shrink-0"
                              />
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Action Permissions */}
            <div className="zxz-card p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                    {isEs ? "Permisos de Acciones Autorizadas" : "Authorized Action Permissions"}
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    {isEs
                      ? "Autoriza acciones críticas como registrar retiros de ganancias, aprobar cambios de precio o delegar permisos a otros perfiles."
                      : "Authorize critical actions like profit payouts, supplier price approvals, or delegating permissions to other profiles."}
                  </p>
                </div>
                <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]">
                  {BACKDOOR_ACTION_PERMISSIONS.filter((a) => draftActions[a.key]).length} /{" "}
                  {BACKDOOR_ACTION_PERMISSIONS.length}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {BACKDOOR_ACTION_PERMISSIONS.map((act) => {
                  const enabled = Boolean(draftActions[act.key]);
                  return (
                    <label
                      key={act.key}
                      className={`p-3 rounded-xl border flex items-start justify-between gap-3 transition ${
                        selectedProfileIds.length === 0
                          ? "opacity-50 cursor-not-allowed bg-[#F8FAFC] border-[#E2E8F0]"
                          : enabled
                          ? "bg-white border-[#C02030]/60 shadow-2xs cursor-pointer"
                          : "bg-[#F8FAFC] border-[#E2E8F0] hover:bg-white cursor-pointer"
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-[#0F172A] block">
                          {isEs ? act.labelEs : act.labelEn}
                        </span>
                        <span className="text-[11px] text-[#64748B] block mt-0.5 leading-snug">
                          {isEs ? act.descEs : act.descEn}
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        disabled={selectedProfileIds.length === 0}
                        checked={enabled}
                        onChange={(e) => {
                          const nextVal = e.target.checked;
                          setDraftActions((prev) => ({ ...prev, [act.key]: nextVal }));
                          if (act.key === "canAssignPermissions" && nextVal) {
                            setDraftScreens((prev) => ({ ...prev, staff: true }));
                          }
                          if (
                            (act.key === "canManageCashOrganization" ||
                              act.key === "canRegisterProfitPayout") &&
                            nextVal
                          ) {
                            setDraftScreens((prev) => ({
                              ...prev,
                              cash_organization: true,
                            }));
                          }
                        }}
                        className="w-4 h-4 mt-0.5 accent-[#C02030] rounded border-[#CBD5E1] shrink-0"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create New Staff */}
      <BackdoorModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={isEs ? "Crear Usuario Staff" : "Create Staff User"}
        subtitle={
          isEs
            ? "Registra un nuevo perfil técnico o administrativo para el Backdoor."
            : "Register a new technical or administrative profile for the Backdoor."
        }
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="zxz-btn-secondary w-full sm:w-auto"
            >
              {isEs ? "Cancelar" : "Cancel"}
            </button>
            <button
              type="submit"
              form="zxz-create-staff-form"
              disabled={creating}
              className="zxz-btn-primary w-full sm:w-auto"
            >
              {creating
                ? isEs
                  ? "Creando..."
                  : "Creating..."
                : isEs
                ? "Crear Usuario"
                : "Create User"}
            </button>
          </>
        }
      >
        <form id="zxz-create-staff-form" onSubmit={handleCreateStaff} className="space-y-4">
          <div>
            <label className="zxz-label">
              {isEs ? "Correo electrónico de acceso" : "Login Email"}
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="tecnico@zxzmods.com"
              className="zxz-input"
            />
          </div>

          <div>
            <label className="zxz-label">
              {isEs ? "Nombre completo" : "Full Name"}
            </label>
            <input
              type="text"
              value={newDisplayName}
              onChange={(e) => setNewDisplayName(e.target.value)}
              placeholder={isEs ? "Nombre del integrante" : "Team member name"}
              className="zxz-input"
            />
          </div>

          <div>
            <label className="zxz-label">
              {isEs
                ? "Contraseña temporal (Mín. 8 caracteres)"
                : "Temporary Password (Min. 8 chars)"}
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••••••"
              className="zxz-input"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
            <label className="flex items-center gap-2.5 cursor-pointer font-semibold text-[#0F172A] text-xs">
              <input
                type="checkbox"
                checked={newHasMasterPerms}
                onChange={(e) => setNewHasMasterPerms(e.target.checked)}
                className="w-4 h-4 accent-[#C02030] rounded border-[#CBD5E1]"
              />
              <span>
                {isEs ? "Otorgar Permisos de Master" : "Grant Master Permissions"}
              </span>
            </label>
            <p className="text-[11px] text-[#64748B] pl-6 leading-relaxed">
              {isEs
                ? "Tendrá acceso a finanzas, gráficas, catálogo y configuración general (excepto administración de personal)."
                : "Grants access to finances, graphs, catalog, and system settings (except staff management)."}
            </p>
          </div>
        </form>
      </BackdoorModal>

      {/* Modal: Reset Password */}
      <BackdoorModal
        isOpen={Boolean(resetStaff)}
        onClose={() => setResetStaff(null)}
        title={isEs ? "Actualizar Contraseña" : "Update Password"}
        subtitle={resetStaff?.email}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetStaff(null)}
              className="zxz-btn-secondary w-full sm:w-auto"
            >
              {isEs ? "Cancelar" : "Cancel"}
            </button>
            <button
              type="submit"
              form="zxz-reset-staff-pwd-form"
              disabled={resetting}
              className="zxz-btn-primary w-full sm:w-auto"
            >
              {resetting
                ? isEs
                  ? "Actualizando..."
                  : "Updating..."
                : isEs
                ? "Guardar Contraseña"
                : "Save Password"}
            </button>
          </>
        }
      >
        <form id="zxz-reset-staff-pwd-form" onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="zxz-label">
              {isEs
                ? "Nueva Contraseña (Mín. 8 caracteres)"
                : "New Password (Min. 8 chars)"}
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              placeholder="••••••••••••"
              className="zxz-input"
            />
          </div>
        </form>
      </BackdoorModal>

      {/* Custom Confirm Dialog for Toggle Active / Master Perms */}
      <BackdoorConfirmDialog
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleExecuteConfirmAction}
        loading={confirmLoading}
        variant={
          confirmAction?.type === "TOGGLE_ACTIVE" && !confirmAction.nextValue
            ? "danger"
            : "primary"
        }
        title={
          confirmAction?.type === "TOGGLE_ACTIVE"
            ? confirmAction.nextValue
              ? isEs
                ? "Reactivar Cuenta Staff"
                : "Reactivate Staff Account"
              : isEs
              ? "Suspender Cuenta Staff"
              : "Suspend Staff Account"
            : confirmAction?.nextValue
            ? isEs
              ? "Otorgar Permisos Master"
              : "Grant Master Permissions"
            : isEs
            ? "Revocar Permisos Master"
            : "Revoke Master Permissions"
        }
        description={
          confirmAction?.type === "TOGGLE_ACTIVE"
            ? isEs
              ? `¿Confirmas ${
                  confirmAction.nextValue ? "reactivar" : "suspender"
                } el acceso al Backdoor para ${confirmAction.staff.email}?`
              : `Confirm ${
                  confirmAction.nextValue ? "reactivating" : "suspending"
                } Backdoor access for ${confirmAction?.staff.email}?`
            : confirmAction?.nextValue
            ? isEs
              ? `¿Otorgar permisos de Master a ${confirmAction?.staff.email}? Tendrá acceso completo al Backdoor excepto a la sección de Personal.`
              : `Grant Master permissions to ${confirmAction?.staff.email}? They will have full Backdoor access except Staff Management.`
            : isEs
            ? `¿Revocar permisos de Master a ${confirmAction?.staff.email}? Su perfil volverá a permisos estándar de operaciones.`
            : `Revoke Master permissions from ${confirmAction?.staff.email}? Their profile will return to standard operations access.`
        }
        confirmLabel={isEs ? "Confirmar" : "Confirm"}
        cancelLabel={isEs ? "Cancelar" : "Cancel"}
      />
    </div>
  );
}
