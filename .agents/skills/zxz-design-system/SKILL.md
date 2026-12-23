---
name: "zxz-backdoor-design-system"
description: "Mandatory Corporate Design System, color palette tokens, typography, kinetic animation standards, drawer/modal/form primitives, responsive parameters, and zero-mock-data UI standards for ZxZ Mods Backdoor. Must be consulted and strictly followed whenever creating or editing any Backdoor UI component, page, modal, drawer, chart, or skeleton loader."
---

# ZxZ Mods Backdoor — Corporate Design System Skill

## 0. Project Personalization

| Setting | Placeholder / Default | Your Project Value |
| :--- | :--- | :--- |
| **Project / Brand Name** | `ZxZ Mods Backdoor` | `ZxZ Mods — Executive Control` |
| **Scope** | `Backdoor Only` | `/sys-control`, `src/components/dev/*`, `/admin/*` (Storefront untouched) |
| **Theme Mode** | `Light Mode` | `Light Mode` |
| **Primary UI Language** | `Spanish (Bilingual ES/EN)` | `Spanish primary + English bilingual` |
| **Canvas Background** | `--bg-canvas` | `#F8FAFC` |
| **Card / Modal Surface** | `--bg-surface` | `#FFFFFF` |
| **Primary Brand CTA** | `--brand-primary` | `#C02030` *(ZxZ Crimson Red)* |
| **Primary Brand Hover** | `--brand-primary-hover` | `#991B1B` |
| **Secondary Accent** | `--brand-accent` | `#0284C7` *(Precision Sky Cobalt)* |
| **Active Nav / Dark Ink** | `--brand-obsidian` | `#0F172A` |
| **Danger / Alert Accent** | `--brand-danger` | `#991B1B` |
| **Primary UI Font** | `--font-zxz-sans` | `IBM Plex Sans` |
| **Data / Mono Font** | `--font-zxz-mono` | `IBM Plex Mono` (`tabular-nums`) |
| **Prohibited Colors** | Consumer neon orange | `#F05526`, `#FF6B35`, `#EE4D2D`, loud solid gradient KPI boxes |

---

## 1. Authoritative Executive Color Palette

### 1.1 Surfaces & Canvas
| Token | Value | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#F8FAFC` | Main Backdoor viewport background |
| `--bg-surface` | `#FFFFFF` | Cards, Modals, Side Drawers, Inputs, Topbar |
| `--bg-sidebar` | `#F9FAFB` | Left fixed navigation sidebar (`248px` / `72px`) |
| `--bg-subtle` | `#F8FAFC` / `#F1F5F9` | Grouped form sections, table headers (`thead`), icon badges |
| `--bg-hover` | `#F1F5F9` / `#F3F4F6` | Row hover states, muted pill buttons, close buttons |
| `--backdrop-modal` | `rgba(15, 23, 42, 0.50)` | Centered/drawer viewport overlay (`blur(2px)`) |

### 1.2 Borders & Dividers
| Token | Value | Usage |
| :--- | :--- | :--- |
| `--border-subtle` | `#E2E8F0` | Cards (`1px solid #E2E8F0`), modal headers/footers, table rows, sidebar dividers |
| `--border-input` | `#CBD5E1` | Standard border for `input`, custom `BackdoorSelect`, `textarea`, secondary buttons |
| `--border-focus` | `#C02030` | Active field focus border with subtle ring (`3px` at `14%` opacity) |

### 1.3 Ink & Typography Hierarchy
| Token | Value | Usage |
| :--- | :--- | :--- |
| `--text-primary` | `#0F172A` | H1/H2 titles, KPI numeric figures, active input text |
| `--text-secondary` | `#334155` | Form labels, secondary body text, inactive nav items |
| `--text-muted` | `#64748B` | Page/modal subtitles, table column headers, captions |
| `--text-placeholder` | `#94A3B8` | Input placeholders and subtle metadata |

### 1.4 Restrained Semantic Status & Chart Series
- **All KPI Cards stay `#FFFFFF`** with `1px solid #E2E8F0` (optional `2px` left accent border for totals — never loud full-bleed solid gradients).
- **Success:** Ink `#065F46`, Surface `#ECFDF5`, Border `#A7F3D0`
- **Warning:** Ink `#92400E`, Surface `#FFFBEB`, Border `#FDE68A`
- **Danger:** Ink `#991B1B`, Surface `#FEF2F2`, Border `#FECACA`
- **Info:** Ink `#1E40AF`, Surface `#EFF6FF`, Border `#BFDBFE`
- **Multi-Series Charts:** `#C02030` (ZxZ Primary), `#0284C7` (Secondary Series), `#0F172A` / `#475569` (Slate), `#059669` (Positive / Tax Credit).

---

## 2. Typography System (Mandatory in Backdoor)

- **Primary UI & Headings:** `IBM Plex Sans` (`--font-zxz-sans`, weights `400, 500, 600, 700`)
- **Data, Logs, Calendars & Currency:** `IBM Plex Mono` (`--font-zxz-mono`, `tabular-nums`, weights `400, 500, 600, 700`)

---

## 3. Precision Kinetic Motion, Overlays & Responsive Rules

- **Easing:** `--ease-executive: cubic-bezier(0.16, 1, 0.3, 1)`, `--ease-snap: cubic-bezier(0.2, 0, 0, 1)`.
- **Primary CTA (`.zxz-btn-primary`):** Optical diagonal sheen sweep (`550ms`) + `-1px` hover lift + `scale(0.985)` press detent; `prefers-reduced-motion` safe.
- **Bidirectional Side Drawers (`BackdoorDrawer`):** Animate both open (`280ms`) and close (`260ms`), retained during exit, `Escape` key + mobile OS `popstate` Back-button stack dismissal.
- **Custom Dialogs & Selectors:** Use `BackdoorConfirmDialog` (zero `window.confirm` / `window.alert`) and portal-mounted `BackdoorSelect` with viewport clamping.
- **Responsive Parity:**
  - **Phones (`<640px`):** `100dvh` shell, fixed sidebar hidden (`lg:hidden` slide-over drawer + `36×36px` morphing `.zxz-burger` + edge swipe), `p-4`, `1-col` forms/KPIs/charts, `40–44px` touch height, `flex-col-reverse` modal footers, `overflow-x-auto` tables.
  - **Tablets (`640px–1023px`):** Slide-over nav drawer, `sm:p-6`, `sm:grid-cols-2` KPIs/forms, inline modal footers.
  - **Desktop (`>=1024px`):** Fixed collapsible left sidebar (`248px` / `72px`), `4-col` KPI rows, `8/4` analytics split (`lg:grid-cols-12`).
- **Skeletons & Charts:** Monochromatic `#F1F5F9` glide shimmer (`via-white/80`) with zero fake timers; `ResizeObserver`-measured crisp SVG charts and animated `tabular-nums` counters.
