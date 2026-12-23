"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { X, ChevronDown, Check, ArrowRight, AlertTriangle } from "lucide-react";
import { AnimatedStatNumber } from "./BackdoorAnimatedPrimitives";

/* ============================================================================
   1. MOBILE OS BACK-BUTTON & ESCAPE KEY STACK DISMISSAL
   ============================================================================ */
type DismissCallback = () => void;
const globalOverlayStack: Array<{ id: string; close: DismissCallback }> = [];
let popstateInstalled = false;
let suppressNextPop = false;

function ensureGlobalPopstate() {
  if (popstateInstalled || typeof window === "undefined") return;
  popstateInstalled = true;
  window.addEventListener("popstate", () => {
    if (suppressNextPop) {
      suppressNextPop = false;
      return;
    }
    const top = globalOverlayStack.pop();
    if (top) {
      top.close();
    }
  });
}

export function useBackStackDismiss(isOpen: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const idRef = useRef(`zxz_ov_${Math.random().toString(36).slice(2, 9)}`);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    ensureGlobalPopstate();

    const id = idRef.current;
    let closedViaPopstate = false;

    const entry = {
      id,
      close: () => {
        closedViaPopstate = true;
        onCloseRef.current();
      },
    };
    globalOverlayStack.push(entry);
    try {
      window.history.pushState({ zxzOverlay: id }, "");
    } catch {}

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const top = globalOverlayStack[globalOverlayStack.length - 1];
        if (!top || top.id === id) {
          onCloseRef.current();
        }
      }
    };
    window.addEventListener("keydown", handleKey);

    return () => {
      window.removeEventListener("keydown", handleKey);
      const idx = globalOverlayStack.findIndex((x) => x.id === id);
      if (idx !== -1) {
        globalOverlayStack.splice(idx, 1);
      }
      if (!closedViaPopstate && window.history.state?.zxzOverlay === id) {
        suppressNextPop = true;
        try {
          window.history.back();
        } catch {
          suppressNextPop = false;
        }
      }
    };
  }, [isOpen]);
}

/* ============================================================================
   2. BIDIRECTIONAL ANIMATED SIDE DRAWER (LEFT MOBILE NAV & RIGHT DOSSIERS)
   ============================================================================ */
interface BackdoorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  side?: "left" | "right";
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  widthClass?: string;
  hideHeader?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function BackdoorDrawer({
  isOpen,
  onClose,
  side = "right",
  eyebrow,
  title,
  subtitle,
  widthClass = "w-full max-w-xl",
  hideHeader = false,
  footer,
  children,
}: BackdoorDrawerProps) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useBackStackDismiss(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
      return () => cancelAnimationFrame(raf);
    } else if (mounted) {
      setVisible(false);
      const timer = setTimeout(() => setMounted(false), 280);
      return () => clearTimeout(timer);
    }
  }, [isOpen, mounted]);

  if (!mounted || typeof document === "undefined") return null;

  const isLeft = side === "left";
  const translateClosed = isLeft ? "-translate-x-full" : "translate-x-full";

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (isLeft && delta < -55) onClose();
    if (!isLeft && delta > 65) onClose();
  };

  return createPortal(
    <div
      className={`zxz-backdoor-portal fixed inset-0 z-[90] flex ${
        isLeft ? "justify-start" : "justify-end"
      } ${!visible ? "pointer-events-none" : ""}`}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] transition-opacity duration-250 ${
          visible ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Slide Panel */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{
          transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
        }}
        className={`relative z-10 h-[100dvh] bg-white flex flex-col shadow-2xl transition-transform duration-280 ${
          isLeft ? "border-r border-[#E2E8F0]" : "border-l border-[#E2E8F0]"
        } ${widthClass} ${visible ? "translate-x-0" : translateClosed}`}
      >
        {!hideHeader && (title || eyebrow) && (
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-3 shrink-0 bg-white">
            <div className="min-w-0">
              {eyebrow && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#C02030] block mb-0.5">
                  {eyebrow}
                </span>
              )}
              {title && (
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] leading-snug truncate">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-xs text-[#64748B] mt-0.5 line-clamp-2">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="w-8 h-8 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-[#E2E8F0] bg-white shrink-0">{footer}</div>
        )}
      </div>
    </div>,
    document.body
  );
}

/* ============================================================================
   3. CENTERED APERTURE MODAL & CUSTOM CONFIRMATION DIALOG
   ============================================================================ */
interface BackdoorModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function BackdoorModal({
  isOpen,
  onClose,
  title,
  subtitle,
  maxWidthClass = "max-w-lg",
  footer,
  children,
}: BackdoorModalProps) {
  const [mounted, setMounted] = useState(false);
  const [closing, setClosing] = useState(false);

  useBackStackDismiss(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      setClosing(false);
    } else if (mounted) {
      setClosing(true);
      const t = setTimeout(() => {
        setMounted(false);
        setClosing(false);
      }, 190);
      return () => clearTimeout(t);
    }
  }, [isOpen, mounted]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div
      onClick={onClose}
      className={`zxz-backdoor-portal fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px] transition-opacity duration-200 ${
        closing ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[90dvh] bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl flex flex-col overflow-hidden ${
          closing ? "zxz-modal-exit" : "zxz-modal-enter"
        }`}
      >
        {/* Clean Icon-Free Header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0F172A] leading-snug">{title}</h3>
            {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-[#E2E8F0] bg-white shrink-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

interface BackdoorConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  loading?: boolean;
}

export function BackdoorConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  variant = "danger",
  loading = false,
}: BackdoorConfirmDialogProps) {
  return (
    <BackdoorModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidthClass="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="zxz-btn-secondary w-full sm:w-auto"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`zxz-btn-primary w-full sm:w-auto ${
              variant === "danger" ? "!bg-[#991B1B] hover:!bg-[#7F1D1D]" : ""
            }`}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] flex items-center justify-center shrink-0">
          <AlertTriangle className="w-4 h-4" />
        </div>
        <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{description}</p>
      </div>
    </BackdoorModal>
  );
}

/* ============================================================================
   4. PORTAL-MOUNTED CUSTOM SELECTOR WITH VIEWPORT BOUNDARY CLAMPING
   ============================================================================ */
export interface BackdoorSelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface BackdoorSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: BackdoorSelectOption[];
  placeholder?: string;
  className?: string;
  size?: "sm" | "md";
  disabled?: boolean;
}

export function BackdoorSelect({
  value,
  onChange,
  options,
  placeholder = "Seleccionar...",
  className = "",
  size = "md",
  disabled = false,
}: BackdoorSelectProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 200,
  });

  const selected = options.find((o) => o.value === value);

  const computePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn || typeof window === "undefined") return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const desiredWidth = Math.min(Math.max(rect.width, 180), Math.min(vw - 24, 420));
    let left = rect.left;
    if (left + desiredWidth > vw - 12) {
      left = Math.max(12, vw - desiredWidth - 12);
    }
    const estMenuHeight = Math.min(280, options.length * 38 + 12);
    let top = rect.bottom + 6;
    if (top + estMenuHeight > vh - 12 && rect.top > estMenuHeight + 16) {
      top = rect.top - estMenuHeight - 6;
    }
    setCoords({ top, left, width: desiredWidth });
  }, [options.length]);

  useEffect(() => {
    if (!open) return;
    computePosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleScrollOrResize = () => computePosition();
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [open, computePosition]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-between gap-2 bg-white border border-[#CBD5E1] hover:border-[#94A3B8] focus:outline-none focus:border-[#C02030] rounded-xl text-left transition cursor-pointer disabled:opacity-50 ${
          size === "sm" ? "h-9 px-3 text-xs" : "h-10 px-3.5 text-sm sm:text-xs"
        } ${className}`}
      >
        <span className={`truncate font-medium ${selected ? "text-[#0F172A]" : "text-[#94A3B8]"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#64748B] shrink-0 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              maxWidth: "min(92vw, 420px)",
              zIndex: 130,
            }}
            className="zxz-backdoor-portal zxz-dropdown-reveal bg-white border border-[#CBD5E1] rounded-xl shadow-xl py-1 max-h-64 overflow-y-auto"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-[#94A3B8] text-center">Sin opciones</div>
            ) : (
              options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                      isSelected
                        ? "bg-[#F1F5F9] text-[#0F172A] font-semibold"
                        : "text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block truncate">{opt.label}</span>
                      {opt.sublabel && (
                        <span className="block text-[10px] text-[#64748B] truncate">
                          {opt.sublabel}
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-[#C02030] shrink-0 zxz-check-pop" />
                    )}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </>
  );
}

/* ============================================================================
   5. METALIC EXECUTIVE KPI CARD (Matches Attached Screenshots)
   ============================================================================ */
interface MetalicKpiCardProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  badgeText?: string;
  badgeTone?: "positive" | "negative" | "warning" | "info" | "neutral";
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  accentLeft?: boolean;
}

export function MetalicKpiCard({
  icon: Icon,
  label,
  value,
  prefix = "",
  suffix = "",
  decimals = 0,
  badgeText,
  badgeTone = "neutral",
  subtitle,
  actionLabel,
  onAction,
  accentLeft = false,
}: MetalicKpiCardProps) {
  const toneClasses: Record<string, string> = {
    positive: "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]",
    negative: "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
    warning: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
    info: "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]",
    neutral: "bg-[#F1F5F9] text-[#334155] border-[#E2E8F0]",
  };

  return (
    <div
      className={`bg-white border border-[#E2E8F0] rounded-2xl flex flex-col justify-between h-full shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[#CBD5E1] transition-colors overflow-hidden ${
        accentLeft ? "border-l-2 border-l-[#C02030]" : ""
      }`}
    >
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-xs font-medium text-[#64748B] block truncate">{label}</span>
            <div className="mt-1 flex flex-wrap items-baseline gap-2">
              <AnimatedStatNumber
                value={value}
                prefix={prefix}
                suffix={suffix}
                decimals={decimals}
                className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight"
              />
              {badgeText && (
                <span
                  className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md border ${toneClasses[badgeTone]}`}
                >
                  {badgeText}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-[11px] text-[#64748B] mt-1 line-clamp-1">{subtitle}</p>
            )}
          </div>
        </div>
      </div>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="w-full px-4 sm:px-5 py-2.5 bg-[#F8FAFC] hover:bg-[#F1F5F9] border-t border-[#E2E8F0] flex items-center justify-between text-xs font-semibold text-[#334155] hover:text-[#0F172A] transition cursor-pointer group"
        >
          <span>{actionLabel}</span>
          <span className="w-5 h-5 rounded-full border border-[#CBD5E1] bg-white flex items-center justify-center group-hover:border-[#0F172A] transition">
            <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
          </span>
        </button>
      )}
    </div>
  );
}
