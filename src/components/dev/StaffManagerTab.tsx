"use client";

import React, { useState, useEffect, useCallback } from "react";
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
} from "lucide-react";
import {
  BackdoorModal,
  BackdoorConfirmDialog,
} from "./BackdoorDesignPrimitives";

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

export function StaffManagerTab() {
  const { lang } = useLanguage();
  const isEs = lang === "es";

  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [loading, setLoading] = useState(true);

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

      {/* Header Card */}
      <div className="zxz-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
              ? "Administra credenciales de acceso y delega permisos de Master (acceso completo salvo gestión de personal)."
              : "Manage staff credentials and delegate Master permissions (full access except staff management)."}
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

      {/* Desktop Table */}
      <div className="hidden md:block zxz-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] uppercase text-[11px] font-semibold">
              <tr>
                <th className="px-4 py-3.5">{isEs ? "Usuario / Nombre" : "User / Name"}</th>
                <th className="px-4 py-3.5">{isEs ? "Rol Base" : "Base Role"}</th>
                <th className="px-4 py-3.5">{isEs ? "Nivel de Acceso" : "Access Level"}</th>
                <th className="px-4 py-3.5">{isEs ? "Estado" : "Status"}</th>
                <th className="px-4 py-3.5">{isEs ? "Último Acceso" : "Last Login"}</th>
                <th className="px-4 py-3.5 text-right">{isEs ? "Acciones" : "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {staffList.map((member) => {
                const isRootMaster = member.role === "MASTER";
                let perms: Record<string, boolean> = {};
                try {
                  if (member.permissionsJson) perms = JSON.parse(member.permissionsJson);
                } catch {}
                const hasMasterPerms =
                  isRootMaster || Boolean(perms.hasMasterPermissions || perms.isMaster);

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
          let perms: Record<string, boolean> = {};
          try {
            if (member.permissionsJson) perms = JSON.parse(member.permissionsJson);
          } catch {}
          const hasMasterPerms =
            isRootMaster || Boolean(perms.hasMasterPermissions || perms.isMaster);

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
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: "TOGGLE_MASTER",
                        staff: member,
                        nextValue: !hasMasterPerms,
                      })
                    }
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition cursor-pointer ${
                      hasMasterPerms
                        ? "bg-[#0F172A] text-white border-[#0F172A]"
                        : "bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]"
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      {hasMasterPerms
                        ? isEs
                          ? "Permisos Master"
                          : "Master Access"
                        : isEs
                        ? "+ Asignar Master"
                        : "+ Grant Master"}
                    </span>
                  </button>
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
