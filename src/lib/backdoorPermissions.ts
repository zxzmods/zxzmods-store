/**
 * Granular Backdoor Screen Viewing & Action Permissions System (*un)
 * Single source of truth used by:
 * - /sys-control sidebar & screen gating
 * - Staff & Permissions -> Permissions Assignment UI (single & multi-profile)
 * - Server-side API route authorization (stealthAuth.ts)
 */

export type BackdoorScreenKey =
  // Main Menu
  | "overview"
  | "analytics"
  | "financial_dashboard"
  | "cash_organization"
  // Operations
  | "orders"
  | "products_organization"
  | "orders_real_cost"
  | "create_order"
  | "services_agenda"
  // Catalog & Garage
  | "catalog"
  | "stock_organizing"
  | "products_analysis"
  | "vehicles"
  | "logistics"
  // Administration
  | "homepage"
  | "workshop"
  | "bank_accounts"
  | "exchange_rate"
  | "audit"
  | "user_bans"
  | "staff";

export type BackdoorActionKey =
  | "canManageCashOrganization"
  | "canRegisterProfitPayout"
  | "canManageRealCosts"
  | "canConfirmPayments"
  | "canToggleHaciendaAndPayout"
  | "canApprovePriceChanges"
  | "canEditBasePrices"
  | "canApplyDiscounts"
  | "canDeleteRecords"
  | "canAssignPermissions";

export interface ScreenPermissionMeta {
  key: BackdoorScreenKey;
  section: "main" | "operations" | "catalog" | "system";
  labelEs: string;
  labelEn: string;
  defaultStaff: boolean;
  defaultDelegatedMaster: boolean;
}

export interface ActionPermissionMeta {
  key: BackdoorActionKey;
  labelEs: string;
  labelEn: string;
  descEs: string;
  descEn: string;
  defaultStaff: boolean;
  defaultDelegatedMaster: boolean;
}

export const BACKDOOR_SCREEN_PERMISSIONS: ScreenPermissionMeta[] = [
  // Main Menu
  {
    key: "overview",
    section: "main",
    labelEs: "Resumen Ejecutivo",
    labelEn: "Overview Dashboard",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "analytics",
    section: "main",
    labelEs: "Estadísticas y Gráficas",
    labelEn: "Statistics & Graphs",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "financial_dashboard",
    section: "main",
    labelEs: "Cierre Financiero e Impuestos",
    labelEn: "Financial & Tax Closure",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "cash_organization",
    section: "main",
    labelEs: "Organización de Caja (*un)",
    labelEn: "Cash Organization (*un)",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  // Operations
  {
    key: "orders",
    section: "operations",
    labelEs: "Pedidos y Órdenes",
    labelEn: "Orders Pipeline",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "products_organization",
    section: "operations",
    labelEs: "Organización de Productos",
    labelEn: "Products Organization",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "orders_real_cost",
    section: "operations",
    labelEs: "Costo Real y Envíos",
    labelEn: "Real Cost & Shipping",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "create_order",
    section: "operations",
    labelEs: "Crear Cotización",
    labelEn: "Create Quotation",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "services_agenda",
    section: "operations",
    labelEs: "Agenda de Servicios",
    labelEn: "Services Agenda",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  // Catalog & Garage
  {
    key: "catalog",
    section: "catalog",
    labelEs: "Catálogo y Combos",
    labelEn: "Catalog & Combos",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "stock_organizing",
    section: "catalog",
    labelEs: "Organización de Stock",
    labelEn: "Stock Organizing",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "products_analysis",
    section: "catalog",
    labelEs: "Análisis de Productos",
    labelEn: "Products Analysis",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "vehicles",
    section: "catalog",
    labelEs: "Vehículos en Garaje",
    labelEn: "Garage Vehicles",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "logistics",
    section: "catalog",
    labelEs: "Tarifas y Logística",
    labelEn: "Logistics & Pick-Up",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  // Administration
  {
    key: "homepage",
    section: "system",
    labelEs: "Portada Web",
    labelEn: "Home Page",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "workshop",
    section: "system",
    labelEs: "Datos del Taller",
    labelEn: "Workshop Info",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "bank_accounts",
    section: "system",
    labelEs: "Cuentas Bancarias",
    labelEn: "Bank Accounts",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "exchange_rate",
    section: "system",
    labelEs: "Tipo de Cambio",
    labelEn: "Exchange Rate",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "audit",
    section: "system",
    labelEs: "Auditoría (6M)",
    labelEn: "Audit History (6M)",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "user_bans",
    section: "system",
    labelEs: "Bloqueo Usuarios",
    labelEn: "User Bans",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "staff",
    section: "system",
    labelEs: "Personal y Permisos",
    labelEn: "Staff & Permissions",
    defaultStaff: false,
    defaultDelegatedMaster: false,
  },
];

export const BACKDOOR_ACTION_PERMISSIONS: ActionPermissionMeta[] = [
  {
    key: "canManageCashOrganization",
    labelEs: "Gestionar Caja, Gastos y Transferencias",
    labelEn: "Manage Cash, Expenses & Transfers",
    descEs: "Registrar gastos, saldos iniciales, transferencias entre cuentas y asignar costos a cuentas.",
    descEn: "Register expenses, opening balances, inter-account transfers, and assign costs to accounts.",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "canRegisterProfitPayout",
    labelEs: "Registrar Retiros de Ganancias (Payouts)",
    labelEn: "Register Profit Payouts",
    descEs: "Registrar y eliminar pagos de ganancias a personas/socios desde cuentas bancarias.",
    descEn: "Register and delete profit payouts to recipients/partners from bank accounts.",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "canManageRealCosts",
    labelEs: "Registrar Costos Reales y Envíos",
    labelEn: "Register Real Costs & Shipping",
    descEs: "Registrar pagos reales de repuestos, fletes por libra y cuenta de origen.",
    descEn: "Record real parts costs, per-lb shipping charges, and source account.",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "canConfirmPayments",
    labelEs: "Confirmar / Rechazar Pagos y Destinos",
    labelEn: "Confirm / Reject Payments & Destinations",
    descEs: "Confirmar pagos de pedidos (100%, 70%, 30%, Last Payment), servicios e instalación.",
    descEn: "Confirm order (100%, 70%, 30%, Last Payment), service, and installation payments.",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "canToggleHaciendaAndPayout",
    labelEs: "Control Hacienda y Monto Final (*un)",
    labelEn: "Hacienda & Final Payout Controls (*un)",
    descEs: "Alternar Factura Electrónica por tramo y ajustar el monto final real pagado.",
    descEn: "Toggle per-tranche Electronic Invoice and adjust final actual payout amount.",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "canApprovePriceChanges",
    labelEs: "Aprobar Cambios de Precio de Proveedores",
    labelEn: "Approve Supplier Price Changes",
    descEs: "Aprobar o rechazar subidas y bajadas de precio detectadas en proveedores.",
    descEn: "Approve or dismiss detected supplier price increases and decreases.",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "canEditBasePrices",
    labelEs: "Editar Precios Base de Catálogo",
    labelEn: "Edit Catalog Base Prices",
    descEs: "Modificar costos P_price, S_price, ganancias y precios de productos o combos.",
    descEn: "Modify P_price, S_price, profit margins, and product/combo pricing.",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "canApplyDiscounts",
    labelEs: "Aplicar Descuentos en Cotizaciones",
    labelEn: "Apply Discounts on Quotations",
    descEs: "Agregar descuentos por artículo o por orden en cotizaciones y pedidos.",
    descEn: "Add per-item or order-level discounts on quotations and orders.",
    defaultStaff: true,
    defaultDelegatedMaster: true,
  },
  {
    key: "canDeleteRecords",
    labelEs: "Eliminar Registros (Órdenes / Citas / Catálogo)",
    labelEn: "Delete Records (Orders / Agenda / Catalog)",
    descEs: "Autorizar eliminación de pedidos, citas de servicio o entradas financieras.",
    descEn: "Authorize deletion of orders, service appointments, or financial records.",
    defaultStaff: false,
    defaultDelegatedMaster: true,
  },
  {
    key: "canAssignPermissions",
    labelEs: "Asignar Permisos y Gestionar Perfiles",
    labelEn: "Assign Permissions & Manage Profiles",
    descEs: "Acceder a Personal y Permisos para configurar pantallas y acciones de otros perfiles (no Root Master).",
    descEn: "Access Staff & Permissions to configure screens and actions of other (non-Root-Master) profiles.",
    defaultStaff: false,
    defaultDelegatedMaster: false,
  },
];

export interface EffectiveBackdoorPermissions {
  isRootMaster: boolean;
  hasMasterPermissions: boolean;
  screens: Record<BackdoorScreenKey, boolean>;
  actions: Record<BackdoorActionKey, boolean>;
}

export function parseRawPermissions(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === "object") return raw as Record<string, any>;
  return {};
}

/**
 * Resolves full effective screen & action permissions with backward compatibility
 * for legacy MASTER / delegated Master / STAFF profiles.
 */
export function resolveEffectivePermissions(
  role: string | null | undefined,
  rawPermissions?: unknown
): EffectiveBackdoorPermissions {
  const isRootMaster = String(role || "").toUpperCase() === "MASTER";
  const parsed = parseRawPermissions(rawPermissions);
  const hasMasterPermissions =
    isRootMaster ||
    Boolean(parsed.hasMasterPermissions) ||
    Boolean(parsed.isMaster);

  const explicitScreens: Record<string, boolean> =
    parsed.screens && typeof parsed.screens === "object" ? parsed.screens : {};
  const explicitActions: Record<string, boolean> =
    parsed.actions && typeof parsed.actions === "object" ? parsed.actions : {};

  const screens = {} as Record<BackdoorScreenKey, boolean>;
  for (const meta of BACKDOOR_SCREEN_PERMISSIONS) {
    if (isRootMaster) {
      screens[meta.key] = true;
    } else if (typeof explicitScreens[meta.key] === "boolean") {
      screens[meta.key] = explicitScreens[meta.key];
    } else {
      screens[meta.key] = hasMasterPermissions
        ? meta.defaultDelegatedMaster
        : meta.defaultStaff;
    }
  }

  const actions = {} as Record<BackdoorActionKey, boolean>;
  for (const meta of BACKDOOR_ACTION_PERMISSIONS) {
    if (isRootMaster) {
      actions[meta.key] = true;
    } else if (typeof explicitActions[meta.key] === "boolean") {
      actions[meta.key] = explicitActions[meta.key];
    } else if (typeof parsed[meta.key] === "boolean") {
      actions[meta.key] = parsed[meta.key];
    } else {
      actions[meta.key] = hasMasterPermissions
        ? meta.defaultDelegatedMaster
        : meta.defaultStaff;
    }
  }

  // Keep `staff` screen & `canAssignPermissions` action cleanly synced for delegated profiles
  if (!isRootMaster && actions.canAssignPermissions && explicitScreens.staff !== false) {
    screens.staff = true;
  }

  return {
    isRootMaster,
    hasMasterPermissions,
    screens,
    actions,
  };
}

export interface PermissionPreset {
  id: string;
  labelEs: string;
  labelEn: string;
  screens: Record<BackdoorScreenKey, boolean>;
  actions: Record<BackdoorActionKey, boolean>;
  hasMasterPermissions: boolean;
}

function buildPresetMap(
  allowedScreens: BackdoorScreenKey[],
  allowedActions: BackdoorActionKey[]
): {
  screens: Record<BackdoorScreenKey, boolean>;
  actions: Record<BackdoorActionKey, boolean>;
} {
  const sSet = new Set(allowedScreens);
  const aSet = new Set(allowedActions);
  const screens = {} as Record<BackdoorScreenKey, boolean>;
  for (const m of BACKDOOR_SCREEN_PERMISSIONS) screens[m.key] = sSet.has(m.key);
  const actions = {} as Record<BackdoorActionKey, boolean>;
  for (const m of BACKDOOR_ACTION_PERMISSIONS) actions[m.key] = aSet.has(m.key);
  return { screens, actions };
}

export const PERMISSION_PRESETS: PermissionPreset[] = [
  {
    id: "STANDARD_STAFF",
    labelEs: "Operaciones Estándar",
    labelEn: "Standard Operations",
    hasMasterPermissions: false,
    ...buildPresetMap(
      [
        "orders",
        "products_organization",
        "orders_real_cost",
        "create_order",
        "services_agenda",
        "catalog",
        "stock_organizing",
        "products_analysis",
        "vehicles",
        "logistics",
      ],
      ["canManageRealCosts", "canConfirmPayments", "canApplyDiscounts"]
    ),
  },
  {
    id: "FINANCE_CASH",
    labelEs: "Finanzas y Caja",
    labelEn: "Finance & Cash",
    hasMasterPermissions: false,
    ...buildPresetMap(
      [
        "overview",
        "analytics",
        "financial_dashboard",
        "cash_organization",
        "orders",
        "orders_real_cost",
        "bank_accounts",
        "exchange_rate",
      ],
      [
        "canManageCashOrganization",
        "canRegisterProfitPayout",
        "canManageRealCosts",
        "canConfirmPayments",
        "canToggleHaciendaAndPayout",
      ]
    ),
  },
  {
    id: "CATALOG_PROCUREMENT",
    labelEs: "Catálogo y Compras",
    labelEn: "Catalog & Procurement",
    hasMasterPermissions: false,
    ...buildPresetMap(
      [
        "products_organization",
        "orders_real_cost",
        "catalog",
        "stock_organizing",
        "products_analysis",
        "vehicles",
        "logistics",
      ],
      ["canManageRealCosts", "canApprovePriceChanges", "canEditBasePrices"]
    ),
  },
  {
    id: "FULL_DELEGATED",
    labelEs: "Acceso Completo (Delegado)",
    labelEn: "Full Access (Delegated)",
    hasMasterPermissions: true,
    ...buildPresetMap(
      BACKDOOR_SCREEN_PERMISSIONS.map((s) => s.key),
      BACKDOOR_ACTION_PERMISSIONS.map((a) => a.key)
    ),
  },
];

export function countGrantedPermissions(eff: EffectiveBackdoorPermissions): {
  screensCount: number;
  totalScreens: number;
  actionsCount: number;
  totalActions: number;
} {
  const totalScreens = BACKDOOR_SCREEN_PERMISSIONS.length;
  const totalActions = BACKDOOR_ACTION_PERMISSIONS.length;
  const screensCount = BACKDOOR_SCREEN_PERMISSIONS.filter((s) => eff.screens[s.key]).length;
  const actionsCount = BACKDOOR_ACTION_PERMISSIONS.filter((a) => eff.actions[a.key]).length;
  return { screensCount, totalScreens, actionsCount, totalActions };
}
