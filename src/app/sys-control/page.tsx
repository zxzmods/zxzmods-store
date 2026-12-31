"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Image from "next/image";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { DevConsoleSkeleton } from "@/components/dev/DevConsoleSkeleton";
import { DevConsoleLogin } from "@/components/dev/DevConsoleLogin";
import {
  BackdoorOverviewTab,
  type AnalyticsPayload,
} from "@/components/dev/BackdoorOverviewTab";
import { BackdoorAnalyticsTab } from "@/components/dev/BackdoorAnalyticsTab";
import { OrdersPipelineTab } from "@/components/dev/OrdersPipelineTab";
import { OrdersRealCostTab } from "@/components/dev/OrdersRealCostTab";
import { CreateOrderTab } from "@/components/dev/CreateOrderTab";
import { CatalogManagerTab } from "@/components/dev/CatalogManagerTab";
import { AuditHistoryTab } from "@/components/dev/AuditHistoryTab";
import { StaffManagerTab } from "@/components/dev/StaffManagerTab";
import { LogisticsRatesTab } from "@/components/dev/LogisticsRatesTab";
import { GarageVehiclesTab } from "@/components/dev/GarageVehiclesTab";
import { ServicesAgendaTab } from "@/components/dev/ServicesAgendaTab";
import { BankAccountsTab } from "@/components/dev/BankAccountsTab";
import { ExchangeRateTab } from "@/components/dev/ExchangeRateTab";
import { HomePageManagerTab } from "@/components/dev/HomePageManagerTab";
import { WorkshopSettingsTab } from "@/components/dev/WorkshopSettingsTab";
import { UserBanManagerTab } from "@/components/dev/UserBanManagerTab";
import { FinancialDashboardTab } from "@/components/dev/FinancialDashboardTab";
import { CashOrganizationTab } from "@/components/dev/CashOrganizationTab";
import { ProductsAnalysisTab } from "@/components/dev/ProductsAnalysisTab";
import { ProductsOrganizationTab } from "@/components/dev/ProductsOrganizationTab";
import { StockOrganizingTab } from "@/components/dev/StockOrganizingTab";
import {
  BackdoorDrawer,
  BackdoorConfirmDialog,
} from "@/components/dev/BackdoorDesignPrimitives";
import { useLanguage } from "@/context/LanguageContext";
import { resolveEffectivePermissions } from "@/lib/backdoorPermissions";
import {
  LogOut,
  Globe,
  LayoutGrid,
  BarChart3,
  Layers,
  Receipt,
  ShoppingBag,
  PlusCircle,
  History,
  Users,
  Truck,
  Car,
  Calendar,
  CreditCard,
  DollarSign,
  LayoutTemplate,
  Building,
  ShieldAlert,
  Landmark,
  Wallet,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Search,
  Plus,
  X,
  ClipboardList,
  Boxes,
} from "lucide-react";

const ibmSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-zxz-sans",
  display: "swap",
});

const ibmMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-zxz-mono",
  display: "swap",
});

interface SysUser {
  id: string;
  email: string;
  role: "MASTER" | "STAFF";
  displayName: string | null;
  permissions: Record<string, any>;
  lastLoginAt?: string;
}

export type BackdoorTabId =
  | "overview"
  | "analytics"
  | "financial_dashboard"
  | "cash_organization"
  | "orders"
  | "products_organization"
  | "orders_real_cost"
  | "services_agenda"
  | "create_order"
  | "catalog"
  | "stock_organizing"
  | "products_analysis"
  | "homepage"
  | "vehicles"
  | "logistics"
  | "workshop"
  | "bank_accounts"
  | "exchange_rate"
  | "audit"
  | "staff"
  | "user_bans";

type NavSectionId = "main" | "operations" | "catalog" | "system";

interface NavItemConfig {
  id: BackdoorTabId;
  section: NavSectionId;
  icon: React.ComponentType<{ className?: string }>;
  labelEs: string;
  labelEn: string;
  keywords: string;
  masterOnly?: boolean;
  rootMasterOnly?: boolean;
  badgeCount?: number;
}

export default function StealthConsolePage() {
  const { t, lang, setLang } = useLanguage();
  const isEs = lang === "es";

  const [user, setUser] = useState<SysUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<BackdoorTabId>("overview");
  const [currency, setCurrency] = useState<"CRC" | "USD">("CRC");

  // Layout & Navigation Controls
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Topbar Quick Jump Search
  const [quickSearch, setQuickSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  // Mobile Left-Edge Swipe Detector
  const edgeTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Real-time Analytics State for Overview & Reports screens
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // Attach IBM Plex font CSS variables to document.body ONLY while Backdoor is mounted
  // so portal-mounted BackdoorDrawer / BackdoorModal / BackdoorSelect inherit exact fonts
  // without altering public storefront pages.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const sansClass = ibmSans.variable;
    const monoClass = ibmMono.variable;
    document.body.classList.add(sansClass, monoClass);
    return () => {
      document.body.classList.remove(sansClass, monoClass);
    };
  }, []);

  // Close Quick Jump dropdown on outside click & support `/` shortcut
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setSearchFocused(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (e.key === "/" && !inEditable && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, []);

  const checkSession = useCallback(async () => {
    try {
      const res = await fetch("/api/sys/auth/me");
      const data = await res.json();
      if (res.ok && data.authenticated && data.user) {
        setUser(data.user);
      } else {
        setUser(null);
      }
    } catch (err) {
      console.error("Failed to verify session:", err);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const effectivePerms = useMemo(
    () => resolveEffectivePermissions(user?.role, user?.permissions),
    [user]
  );

  const userHasMaster = effectivePerms.hasMasterPermissions;
  const canLoadAnalytics =
    effectivePerms.screens.overview ||
    effectivePerms.screens.analytics ||
    effectivePerms.screens.financial_dashboard;

  const fetchAnalytics = useCallback(async () => {
    if (!canLoadAnalytics) return;
    setAnalyticsLoading(true);
    try {
      const res = await fetch("/api/sys/analytics", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setAnalytics(data);
        }
      }
    } catch (err) {
      console.error("Failed to load backdoor analytics:", err);
    } finally {
      setAnalyticsLoading(false);
    }
  }, [canLoadAnalytics]);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  useEffect(() => {
    if (user && canLoadAnalytics) {
      fetchAnalytics();
    }
  }, [user, canLoadAnalytics, fetchAnalytics]);

  useEffect(() => {
    if (
      user &&
      canLoadAnalytics &&
      (activeTab === "overview" || activeTab === "analytics")
    ) {
      fetchAnalytics();
    }
  }, [user, canLoadAnalytics, activeTab, fetchAnalytics]);

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/sys/auth/logout", { method: "POST" });
      setLogoutConfirmOpen(false);
      setMobileNavOpen(false);
      setUser(null);
    } catch (err) {
      console.error("Logout failed:", err);
    } finally {
      setLoggingOut(false);
    }
  };

  const handleSelectTab = useCallback((tabId: BackdoorTabId) => {
    setActiveTab(tabId);
    setMobileNavOpen(false);
    setQuickSearch("");
    setSearchFocused(false);
  }, []);

  const isRootMaster = user?.role === "MASTER";
  const isMaster = userHasMaster;

  const navItems: NavItemConfig[] = useMemo(
    () => [
      // MAIN MENU (Executive & Financial)
      {
        id: "overview",
        section: "main",
        icon: LayoutGrid,
        labelEs: "Resumen Ejecutivo",
        labelEn: "Overview Dashboard",
        keywords: "dashboard resumen kpi ventas ordenes",
        masterOnly: true,
      },
      {
        id: "analytics",
        section: "main",
        icon: BarChart3,
        labelEs: "Estadísticas y Gráficas",
        labelEn: "Statistics & Graphs",
        keywords: "graficas estadisticas ganancias reportes curves",
        masterOnly: true,
      },
      {
        id: "financial_dashboard",
        section: "main",
        icon: Landmark,
        labelEs: "Cierre Financiero e Impuestos",
        labelEn: "Financial & Tax Closure",
        keywords: "finanzas cierre mensual hacienda iva renta impuestos pdf",
        masterOnly: true,
      },
      {
        id: "cash_organization",
        section: "main",
        icon: Wallet,
        labelEs: "Organización de Caja",
        labelEn: "Cash Organization",
        keywords: "caja efectivo banco colones meraki usa paypal gastos costos retiros ganancias payout transferencias",
        masterOnly: true,
      },

      // OPERATIONS (Staff + Master)
      {
        id: "orders",
        section: "operations",
        icon: Layers,
        labelEs: "Pedidos y Órdenes",
        labelEn: "Orders Pipeline",
        keywords: "pedidos ordenes cotizaciones proforma gestionar pagos",
        badgeCount: analytics?.kpis.ordersInProgressCount || 0,
      },
      {
        id: "products_organization",
        section: "operations",
        icon: ClipboardList,
        labelEs: "Organización de Productos",
        labelEn: "Products Organization",
        keywords: "compras ordenar productos marcas stock proveedor lotes shipping usa cr",
        masterOnly: false,
      },
      {
        id: "orders_real_cost",
        section: "operations",
        icon: Receipt,
        labelEs: "Costo Real y Envíos",
        labelEn: "Real Cost & Shipping",
        keywords: "costo real envios libras flete impuesto favor proveedor",
        masterOnly: false,
      },
      {
        id: "create_order",
        section: "operations",
        icon: PlusCircle,
        labelEs: "Crear Cotización",
        labelEn: "Create Quotation",
        keywords: "crear pedido manual nueva cotizacion proforma",
      },
      {
        id: "services_agenda",
        section: "operations",
        icon: Calendar,
        labelEs: t.backdoorAgendaTab || "Agenda de Servicios",
        labelEn: "Services Agenda",
        keywords: "agenda citas calendario taller instalacion servicios",
      },

      // CATALOG & GARAGE (Staff + Master)
      {
        id: "catalog",
        section: "catalog",
        icon: ShoppingBag,
        labelEs: "Catálogo y Combos",
        labelEn: "Catalog & Combos",
        keywords: "catalogo productos combos precios inventario",
      },
      {
        id: "stock_organizing",
        section: "catalog",
        icon: Boxes,
        labelEs: "Organización de Stock",
        labelEn: "Stock Organizing",
        keywords: "stock inventario disponible entrega inmediata cr sku combos cliente",
        masterOnly: false,
      },
      {
        id: "products_analysis",
        section: "catalog",
        icon: TrendingUp,
        labelEs: "Análisis de Productos",
        labelEn: "Products Analysis",
        keywords: "analisis productos cambio precios proveedores descuentos",
        masterOnly: false,
      },
      {
        id: "vehicles",
        section: "catalog",
        icon: Car,
        labelEs: t.backdoorVehiclesTab || "Vehículos en Garaje",
        labelEn: "Garage Vehicles",
        keywords: "vehiculos garaje utv atv canam polaris cfmoto",
      },
      {
        id: "logistics",
        section: "catalog",
        icon: Truck,
        labelEs: "Tarifas y Logística",
        labelEn: "Logistics & Pick-Up",
        keywords: "logistica tarifas km pickup transporte",
      },

      // SYSTEM & ADMINISTRATION (Master)
      {
        id: "homepage",
        section: "system",
        icon: LayoutTemplate,
        labelEs: t.backdoorHomePageTab || "Portada Web",
        labelEn: "Home Page",
        keywords: "portada inicio banners web",
        masterOnly: true,
      },
      {
        id: "workshop",
        section: "system",
        icon: Building,
        labelEs: t.backdoorWorkshopTab || "Datos del Taller",
        labelEn: "Workshop Info",
        keywords: "taller cedula juridica telefono direccion sociedad",
        masterOnly: true,
      },
      {
        id: "bank_accounts",
        section: "system",
        icon: CreditCard,
        labelEs: t.backdoorBankAccountsTab || "Cuentas Bancarias",
        labelEn: "Bank Accounts",
        keywords: "bancos cuentas iban sinpe bac bcr",
        masterOnly: true,
      },
      {
        id: "exchange_rate",
        section: "system",
        icon: DollarSign,
        labelEs: t.backdoorExchangeRateTab || "Tipo de Cambio",
        labelEn: "Exchange Rate",
        keywords: "dolar colones tipo cambio crc usd",
        masterOnly: true,
      },
      {
        id: "audit",
        section: "system",
        icon: History,
        labelEs: "Auditoría (6M)",
        labelEn: "Audit History (6M)",
        keywords: "auditoria historial cambios bitacora logs",
        masterOnly: true,
      },
      {
        id: "user_bans",
        section: "system",
        icon: ShieldAlert,
        labelEs: t.backdoorUserBansTab || "Bloqueo Usuarios",
        labelEn: "User Bans",
        keywords: "bloqueo usuarios seguridad baneos",
        masterOnly: true,
      },
      {
        id: "staff",
        section: "system",
        icon: Users,
        labelEs: "Personal y Permisos",
        labelEn: "Staff & Permissions",
        keywords: "personal staff usuarios permisos roles",
        masterOnly: true,
        rootMasterOnly: true,
      },
    ],
    [analytics?.kpis.ordersInProgressCount, t]
  );

  const canAccessStaffTab =
    isRootMaster || effectivePerms.screens.staff || effectivePerms.actions.canAssignPermissions;

  const visibleNavItems = useMemo(
    () =>
      navItems.filter((item) => {
        if (item.id === "staff") return canAccessStaffTab;
        return Boolean(effectivePerms.screens[item.id]);
      }),
    [navItems, canAccessStaffTab, effectivePerms]
  );

  useEffect(() => {
    if (!user || visibleNavItems.length === 0) return;
    const isCurrentAllowed = visibleNavItems.some((item) => item.id === activeTab);
    if (!isCurrentAllowed) {
      setActiveTab(visibleNavItems[0].id);
    }
  }, [user, visibleNavItems, activeTab]);

  const sectionLabels: Record<NavSectionId, { es: string; en: string }> = {
    main: { es: "Menú Principal", en: "Main Menu" },
    operations: { es: "Operaciones", en: "Operations" },
    catalog: { es: "Catálogo y Taller", en: "Catalog & Garage" },
    system: { es: "Administración", en: "Administration" },
  };

  const groupedSections = useMemo(() => {
    const order: NavSectionId[] = ["main", "operations", "catalog", "system"];
    return order
      .map((sec) => ({
        id: sec,
        title: isEs ? sectionLabels[sec].es : sectionLabels[sec].en,
        items: visibleNavItems.filter((i) => i.section === sec),
      }))
      .filter((g) => g.items.length > 0);
  }, [visibleNavItems, isEs]);

  const filteredSearchItems = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return visibleNavItems.slice(0, 8);
    return visibleNavItems.filter(
      (item) =>
        item.labelEs.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [quickSearch, visibleNavItems]);

  // Rule 7: Animated skeleton during real session verification
  if (loading) {
    return (
      <div className={`${ibmSans.variable} ${ibmMono.variable} zxz-backdoor-root`}>
        <DevConsoleSkeleton />
      </div>
    );
  }

  // Unauthenticated: Clean Corporate Login Screen
  if (!user) {
    return (
      <div className={`${ibmSans.variable} ${ibmMono.variable} zxz-backdoor-root`}>
        <DevConsoleLogin onSuccess={(authenticatedUser) => setUser(authenticatedUser)} />
      </div>
    );
  }

  const displayFirstName =
    user.displayName?.trim() ||
    user.email.split("@")[0] ||
    (userHasMaster ? "Master" : "Staff");

  const activeItemMeta =
    visibleNavItems.find((i) => i.id === activeTab) || visibleNavItems[0];

  const handleRootTouchStart = (e: React.TouchEvent) => {
    if (mobileNavOpen) return;
    const touch = e.touches[0];
    if (touch && touch.clientX <= 24) {
      edgeTouchStartRef.current = { x: touch.clientX, y: touch.clientY };
    } else {
      edgeTouchStartRef.current = null;
    }
  };

  const handleRootTouchEnd = (e: React.TouchEvent) => {
    if (!edgeTouchStartRef.current || mobileNavOpen) return;
    const touch = e.changedTouches[0];
    if (touch) {
      const deltaX = touch.clientX - edgeTouchStartRef.current.x;
      const deltaY = Math.abs(touch.clientY - edgeTouchStartRef.current.y);
      if (deltaX > 55 && deltaY < 48) {
        setMobileNavOpen(true);
      }
    }
    edgeTouchStartRef.current = null;
  };

  const renderSidebarNavigation = (collapsed: boolean, isMobileDrawer = false) => (
    <div className="flex flex-col h-full bg-[#F9FAFB] select-none">
      {/* Brand Header */}
      <div
        className={`h-14 px-3.5 border-b border-[#E2E8F0] flex items-center shrink-0 ${
          collapsed ? "justify-center" : "justify-between"
        }`}
      >
        {!collapsed && (
          <button
            type="button"
            onClick={() =>
              handleSelectTab(
                effectivePerms.screens.overview
                  ? "overview"
                  : visibleNavItems[0]?.id || "orders"
              )
            }
            className="flex items-center gap-2.5 min-w-0 cursor-pointer hover:opacity-85 transition"
          >
            <div className="w-8 h-8 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center shrink-0 px-1 shadow-2xs">
              <Image
                src="/images/logo.png"
                alt="ZxZ Mods"
                width={64}
                height={20}
                className="h-4 w-auto object-contain"
                priority
              />
            </div>
            <div className="text-left min-w-0">
              <span className="text-sm font-bold text-[#0F172A] tracking-tight block truncate">
                ZxZ Control
              </span>
              <span className="text-[10px] font-medium text-[#64748B] block truncate">
                {isEs ? "Panel Corporativo" : "Executive Backdoor"}
              </span>
            </div>
          </button>
        )}

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label={isEs ? "Cerrar menú" : "Close menu"}
            className="w-8 h-8 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F1F5F9] text-[#334155] flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={
              collapsed
                ? isEs
                  ? "Expandir barra lateral"
                  : "Expand sidebar"
                : isEs
                ? "Contraer barra lateral"
                : "Collapse sidebar"
            }
            title={
              collapsed
                ? isEs
                  ? "Expandir menú"
                  : "Expand menu"
                : isEs
                ? "Contraer menú"
                : "Collapse menu"
            }
            className="w-7 h-7 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F1F5F9] text-[#475569] hover:text-[#0F172A] flex items-center justify-center transition cursor-pointer shrink-0"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Grouped Navigation Items */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3.5 space-y-4">
        {groupedSections.map((group, groupIdx) => (
          <div key={group.id} className="space-y-1">
            {collapsed ? (
              groupIdx > 0 ? (
                <div className="mx-2 my-2 border-t border-[#E2E8F0]" />
              ) : null
            ) : (
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                {group.title}
              </div>
            )}

            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const label = isEs ? item.labelEs : item.labelEn;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  title={collapsed ? label : undefined}
                  aria-label={label}
                  className={`group relative w-full flex items-center rounded-xl transition-all cursor-pointer ${
                    collapsed
                      ? "justify-center h-10 px-0"
                      : "justify-between min-h-[38px] px-2.5 py-2 gap-2.5"
                  } ${
                    isActive
                      ? "bg-[#0F172A] text-white font-semibold shadow-2xs"
                      : "text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A] font-medium"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isActive
                          ? "text-white"
                          : "text-[#64748B] group-hover:text-[#0F172A]"
                      }`}
                    />
                    {!collapsed && (
                      <span className="text-[13px] truncate leading-snug">{label}</span>
                    )}
                  </span>

                  {!collapsed && item.badgeCount && item.badgeCount > 0 ? (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums font-bold shrink-0 ${
                        isActive
                          ? "bg-white/15 text-white"
                          : "bg-[#FEF2F2] text-[#C02030] border border-[#FECACA]"
                      }`}
                    >
                      {item.badgeCount}
                    </span>
                  ) : null}

                  {collapsed && item.badgeCount && item.badgeCount > 0 ? (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C02030] ring-2 ring-[#F9FAFB]" />
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Actions & Profile Card (Metalic Footer Pattern) */}
      <div className="p-2.5 border-t border-[#E2E8F0] space-y-2 shrink-0 bg-[#F9FAFB]">
        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          title={collapsed ? (isEs ? "Cerrar Sesión" : "Sign Out") : undefined}
          className={`w-full flex items-center rounded-xl text-[#475569] hover:bg-[#FEF2F2] hover:text-[#991B1B] transition cursor-pointer ${
            collapsed
              ? "justify-center h-9"
              : "gap-2.5 px-2.5 py-2 text-[12px] font-semibold"
          }`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>{isEs ? "Cerrar Sesión" : "Sign Out"}</span>}
        </button>

        <div
          className={`bg-white border border-[#E2E8F0] rounded-xl p-2 flex items-center ${
            collapsed ? "justify-center" : "gap-2.5"
          }`}
        >
          <div
            className={`w-8 h-8 rounded-lg text-white flex items-center justify-center text-xs font-bold uppercase shrink-0 ${
              isMaster ? "bg-[#C02030]" : "bg-[#0F172A]"
            }`}
          >
            {displayFirstName.slice(0, 2)}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-[#0F172A] truncate">
                  {displayFirstName}
                </span>
                <span
                  className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                    isMaster
                      ? "bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]"
                      : "bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0]"
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <span className="text-[11px] text-[#64748B] block truncate">
                {user.email}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div
      onTouchStart={handleRootTouchStart}
      onTouchEnd={handleRootTouchEnd}
      className={`${ibmSans.variable} ${ibmMono.variable} zxz-backdoor-root min-h-[100dvh] bg-[#F8FAFC] text-[#0F172A] flex selection:bg-[#C02030] selection:text-white`}
    >
      {/* =====================================================================
          1. DESKTOP COLLAPSIBLE LEFT SIDEBAR (>= 1024px)
         ===================================================================== */}
      <aside
        className={`hidden lg:flex flex-col sticky top-0 h-[100dvh] shrink-0 border-r border-[#E2E8F0] bg-[#F9FAFB] transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] z-30 ${
          sidebarCollapsed ? "w-[72px]" : "w-[248px]"
        }`}
      >
        {renderSidebarNavigation(sidebarCollapsed, false)}
      </aside>

      {/* =====================================================================
          2. MOBILE & TABLET SLIDE-OVER NAVIGATION DRAWER (< 1024px)
         ===================================================================== */}
      <BackdoorDrawer
        isOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        side="left"
        widthClass="w-[280px] max-w-[86vw]"
        hideHeader
      >
        {renderSidebarNavigation(false, true)}
      </BackdoorDrawer>

      {/* =====================================================================
          3. MAIN WORKSPACE COLUMN (100% Viewport Width on Mobile, Flex-1 on Desktop)
         ===================================================================== */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Header Bar (Metalic Topbar) */}
        <header className="sticky top-0 z-20 h-14 px-3.5 sm:px-6 lg:px-8 bg-white/95 backdrop-blur-xs border-b border-[#E2E8F0] flex items-center justify-between gap-2.5 sm:gap-4 shrink-0">
          {/* Left: Mobile Burger + Section Title OR Desktop Quick Jump Search */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {/* Morphing 3-Bar Burger -> X (Mobile & Tablet) */}
            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              data-open={mobileNavOpen ? "true" : "false"}
              aria-label={isEs ? "Abrir menú de navegación" : "Toggle navigation menu"}
              className="lg:hidden zxz-burger shrink-0"
            >
              <span className="zxz-burger-bar" />
              <span className="zxz-burger-bar" />
              <span className="zxz-burger-bar" />
            </button>

            {/* Mobile Active Section Title */}
            <div className="lg:hidden flex items-center gap-2 min-w-0">
              <Image
                src="/images/logo.png"
                alt="ZxZ Mods"
                width={58}
                height={18}
                className="h-4 w-auto object-contain shrink-0 hidden xs:block"
              />
              <span className="text-sm font-bold text-[#0F172A] truncate">
                {activeItemMeta
                  ? isEs
                    ? activeItemMeta.labelEs
                    : activeItemMeta.labelEn
                  : "Backdoor"}
              </span>
            </div>

            {/* Desktop Metalic Quick Jump Search Input */}
            <div
              ref={searchContainerRef}
              className="hidden lg:block relative w-full max-w-sm"
            >
              <div className="relative">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={quickSearch}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setQuickSearch(e.target.value);
                    setSearchFocused(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && filteredSearchItems.length > 0) {
                      handleSelectTab(filteredSearchItems[0].id);
                    } else if (e.key === "Escape") {
                      setSearchFocused(false);
                      searchInputRef.current?.blur();
                    }
                  }}
                  placeholder={
                    isEs
                      ? "Buscar sección o herramienta..."
                      : "Search section or tool..."
                  }
                  className="w-full h-9 pl-9 pr-12 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#C02030] focus:ring-2 focus:ring-[#C02030]/12 transition"
                />
                {quickSearch ? (
                  <button
                    type="button"
                    onClick={() => setQuickSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#0F172A] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-[#64748B] bg-white border border-[#E2E8F0] rounded-md pointer-events-none">
                    /
                  </kbd>
                )}
              </div>

              {searchFocused && (
                <div className="zxz-dropdown-reveal absolute left-0 right-0 top-11 bg-white border border-[#CBD5E1] rounded-xl shadow-[0_12px_32px_rgba(15,23,42,0.12)] p-1.5 z-50 max-h-72 overflow-y-auto">
                  {filteredSearchItems.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-[#64748B] text-center">
                      {isEs ? "Sin coincidencias" : "No matching sections"}
                    </div>
                  ) : (
                    filteredSearchItems.map((item) => {
                      const Icon = item.icon;
                      const isCurrent = item.id === activeTab;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectTab(item.id)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition cursor-pointer ${
                            isCurrent
                              ? "bg-[#0F172A] text-white font-semibold"
                              : "text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                          }`}
                        >
                          <span className="flex items-center gap-2.5 truncate">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {isEs ? item.labelEs : item.labelEn}
                            </span>
                          </span>
                          <span
                            className={`text-[10px] shrink-0 ${
                              isCurrent ? "text-white/75" : "text-[#94A3B8]"
                            }`}
                          >
                            {isEs
                              ? sectionLabels[item.section].es
                              : sectionLabels[item.section].en}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: Quick Create CTA + Currency + Language */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {activeTab !== "create_order" && effectivePerms.screens.create_order && (
              <button
                type="button"
                onClick={() => handleSelectTab("create_order")}
                className="zxz-btn-primary !min-h-[36px] !px-2.5 sm:!px-3.5 !py-1.5 !text-xs"
                title={isEs ? "Crear Nueva Cotización" : "Create New Quotation"}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {isEs ? "Nueva Cotización" : "New Quotation"}
                </span>
              </button>
            )}

            {/* Currency Toggle */}
            <button
              type="button"
              onClick={() => setCurrency((c) => (c === "CRC" ? "USD" : "CRC"))}
              title={
                isEs
                  ? "Cambiar moneda de visualización (CRC / USD)"
                  : "Toggle display currency (CRC / USD)"
              }
              className="zxz-btn-secondary !min-h-[36px] !px-2.5 sm:!px-3 !py-1.5 !text-xs font-mono tabular-nums"
            >
              <span>{currency === "CRC" ? "₡" : "$"}</span>
              <span className="hidden sm:inline">{currency}</span>
            </button>

            {/* Language Toggle */}
            <button
              type="button"
              onClick={() => setLang(isEs ? "en" : "es")}
              title={isEs ? "Switch to English" : "Cambiar a Español"}
              className="zxz-btn-secondary !min-h-[36px] !px-2.5 sm:!px-3 !py-1.5 !text-xs"
            >
              <Globe className="w-3.5 h-3.5 text-[#64748B]" />
              <span className="uppercase font-bold text-[11px]">{lang}</span>
            </button>
          </div>
        </header>

        {/* Active Screen Workspace */}
        <main className="flex-1 min-w-0 p-3.5 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          <div key={activeTab} className="zxz-stage-enter min-w-0">
            {activeTab === "overview" && effectivePerms.screens.overview && (
              <BackdoorOverviewTab
                analytics={analytics}
                loading={analyticsLoading}
                currency={currency}
                onToggleCurrency={() => setCurrency((c) => (c === "CRC" ? "USD" : "CRC"))}
                onNavigateTab={(tab) => setActiveTab(tab as BackdoorTabId)}
              />
            )}

            {activeTab === "analytics" && effectivePerms.screens.analytics && (
              <BackdoorAnalyticsTab
                analytics={analytics}
                loading={analyticsLoading}
                currency={currency}
                onToggleCurrency={() => setCurrency((c) => (c === "CRC" ? "USD" : "CRC"))}
                onRefresh={fetchAnalytics}
              />
            )}

            {activeTab === "financial_dashboard" &&
              effectivePerms.screens.financial_dashboard && (
                <FinancialDashboardTab
                  currency={currency}
                  onToggleCurrency={() => setCurrency((c) => (c === "CRC" ? "USD" : "CRC"))}
                  currentUser={user}
                />
              )}

            {activeTab === "cash_organization" &&
              effectivePerms.screens.cash_organization && (
                <CashOrganizationTab
                  currency={currency}
                  canManageCash={effectivePerms.actions.canManageCashOrganization}
                  canRegisterPayout={effectivePerms.actions.canRegisterProfitPayout}
                  onDataMutated={() => fetchAnalytics()}
                />
              )}

            {activeTab === "orders" && effectivePerms.screens.orders && (
              <OrdersPipelineTab
                onOrderDeleted={() => fetchAnalytics()}
                onOrderUpdated={() => fetchAnalytics()}
              />
            )}

            {activeTab === "products_organization" &&
              effectivePerms.screens.products_organization && (
                <ProductsOrganizationTab
                  onDataMutated={() => fetchAnalytics()}
                />
              )}

            {activeTab === "orders_real_cost" &&
              effectivePerms.screens.orders_real_cost && (
                <OrdersRealCostTab
                  currency={currency}
                  onDataMutated={() => fetchAnalytics()}
                />
              )}

            {activeTab === "services_agenda" &&
              effectivePerms.screens.services_agenda && (
                <ServicesAgendaTab userRole={user.role} />
              )}

            {activeTab === "create_order" && effectivePerms.screens.create_order && (
              <CreateOrderTab
                userRole={user.role}
                onOrderCreated={() => {
                  fetchAnalytics();
                  setActiveTab("orders");
                }}
              />
            )}

            {activeTab === "catalog" && effectivePerms.screens.catalog && (
              <CatalogManagerTab userRole={user.role} />
            )}

            {activeTab === "stock_organizing" &&
              effectivePerms.screens.stock_organizing && (
                <StockOrganizingTab
                  onDataMutated={() => fetchAnalytics()}
                />
              )}

            {activeTab === "products_analysis" &&
              effectivePerms.screens.products_analysis && (
                <ProductsAnalysisTab
                  currency={currency}
                  onToggleCurrency={() => setCurrency((c) => (c === "CRC" ? "USD" : "CRC"))}
                />
              )}

            {activeTab === "vehicles" && effectivePerms.screens.vehicles && (
              <GarageVehiclesTab userRole={user.role} />
            )}

            {activeTab === "logistics" && effectivePerms.screens.logistics && (
              <LogisticsRatesTab userRole={user.role} />
            )}

            {activeTab === "homepage" && effectivePerms.screens.homepage && (
              <HomePageManagerTab userRole={user.role} />
            )}

            {activeTab === "workshop" && effectivePerms.screens.workshop && (
              <WorkshopSettingsTab />
            )}

            {activeTab === "bank_accounts" && effectivePerms.screens.bank_accounts && (
              <BankAccountsTab userRole={user.role} />
            )}

            {activeTab === "exchange_rate" && effectivePerms.screens.exchange_rate && (
              <ExchangeRateTab userRole={user.role} />
            )}

            {activeTab === "audit" && effectivePerms.screens.audit && <AuditHistoryTab />}

            {activeTab === "staff" && canAccessStaffTab && (
              <StaffManagerTab onPermissionsUpdated={() => checkSession()} />
            )}

            {activeTab === "user_bans" && effectivePerms.screens.user_bans && (
              <UserBanManagerTab userRole={user.role} />
            )}
          </div>
        </main>
      </div>

      {/* Custom Sign-Out Confirmation Dialog (Zero window.confirm) */}
      <BackdoorConfirmDialog
        isOpen={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        onConfirm={handleConfirmLogout}
        loading={loggingOut}
        variant="primary"
        title={isEs ? "Cerrar Sesión Corporativa" : "Sign Out of Backdoor"}
        description={
          isEs
            ? "¿Deseas cerrar tu sesión actual en el panel administrativo de ZxZ Mods?"
            : "Do you want to sign out of your current ZxZ Mods administrative session?"
        }
        confirmLabel={isEs ? "Sí, Cerrar Sesión" : "Yes, Sign Out"}
        cancelLabel={isEs ? "Cancelar" : "Cancel"}
      />
    </div>
  );
}
