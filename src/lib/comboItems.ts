/**
 * comboItems.ts
 * Shared utilities for parsing, formatting, and grouping combo included product lines
 * with quantity multipliers (e.g., "4x Rugged Radios Headset [RR-ALL-03]").
 *
 * Backwards-compatible with legacy duplicate lines (e.g., two identical strings
 * "Rugged Radios Headset [RR-ALL-03]") — automatically collapses duplicates into
 * a single grouped entry with summed quantity.
 */

export interface ParsedComboItemLine {
  raw: string;
  quantity: number;
  cleanText: string;
  sku: string | null;
}

export interface GroupedComboItemLine {
  raw: string;
  cleanText: string;
  sku: string | null;
  quantity: number;
  firstIndex: number;
  rawVariants: string[];
}

export function normalizeComboQuantity(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(999, n);
}

/**
 * Parses a combo item string such as:
 * - "4x Rugged Radios Headset [RR-ALL-03]" -> { quantity: 4, cleanText: "Rugged Radios Headset [RR-ALL-03]", sku: "RR-ALL-03" }
 * - "2× Cable de Intercom [RR-CAB-01]"     -> { quantity: 2, cleanText: "Cable de Intercom [RR-CAB-01]", sku: "RR-CAB-01" }
 * - "Bumper Delantero [AJK-Z10-01]"        -> { quantity: 1, cleanText: "Bumper Delantero [AJK-Z10-01]", sku: "AJK-Z10-01" }
 */
export function parseComboItemLine(rawInput: string): ParsedComboItemLine {
  const raw = String(rawInput ?? "").trim();
  if (!raw) {
    return { raw: "", quantity: 1, cleanText: "", sku: null };
  }

  let quantity = 1;
  let cleanText = raw;

  // Match leading multiplier: "2x ", "4× ", "3 x ", "(2x) "
  const leadingMatch = cleanText.match(/^\(?(\d+)\s*[x×]\)?\s+(.+)$/i);
  if (leadingMatch) {
    const parsedQty = parseInt(leadingMatch[1], 10);
    if (Number.isFinite(parsedQty) && parsedQty >= 1 && parsedQty <= 999) {
      quantity = parsedQty;
      cleanText = leadingMatch[2].trim();
    }
  } else {
    // Also support trailing "(x2)" or "(2x)" if entered manually
    const trailingMatch = cleanText.match(/^(.+?)\s*\((?:x\s*(\d+)|(\d+)\s*[x×])\)\s*$/i);
    if (trailingMatch) {
      const parsedQty = parseInt(trailingMatch[2] || trailingMatch[3], 10);
      if (Number.isFinite(parsedQty) && parsedQty >= 1 && parsedQty <= 999) {
        quantity = parsedQty;
        cleanText = trailingMatch[1].trim();
      }
    }
  }

  const skuMatch = cleanText.match(/\[([A-Za-z0-9\-_]+)\]/);
  const sku = skuMatch ? skuMatch[1] : null;

  return {
    raw,
    quantity,
    cleanText,
    sku,
  };
}

/**
 * Formats a product name, optional SKU, and quantity into a standardized
 * Combo.itemsJson string line.
 */
export function formatComboItemLine(
  name: string,
  sku?: string | null,
  quantity?: number
): string {
  const qty = normalizeComboQuantity(quantity);
  const baseName = String(name || "Pieza").trim();
  const skuStr = sku && String(sku).trim() ? ` [${String(sku).trim()}]` : "";
  return qty > 1 ? `${qty}x ${baseName}${skuStr}` : `${baseName}${skuStr}`;
}

/**
 * Groups an array of combo item lines so repeated products (either via "Nx ..."
 * prefix or legacy duplicate lines) collapse into a single row with summed quantity.
 */
export function groupComboItemLines(items: string[] | null | undefined): GroupedComboItemLine[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  const grouped: GroupedComboItemLine[] = [];
  const keyToIndex = new Map<string, number>();

  items.forEach((rawLine, idx) => {
    const parsed = parseComboItemLine(rawLine);
    if (!parsed.cleanText) return;

    const groupKey = parsed.sku
      ? `sku:${parsed.sku.toLowerCase()}`
      : `txt:${parsed.cleanText.toLowerCase().replace(/\s+/g, " ")}`;

    const existingIdx = keyToIndex.get(groupKey);
    if (existingIdx !== undefined) {
      grouped[existingIdx].quantity += parsed.quantity;
      if (!grouped[existingIdx].rawVariants.includes(parsed.raw)) {
        grouped[existingIdx].rawVariants.push(parsed.raw);
      }
    } else {
      keyToIndex.set(groupKey, grouped.length);
      grouped.push({
        raw: parsed.raw,
        cleanText: parsed.cleanText,
        sku: parsed.sku,
        quantity: parsed.quantity,
        firstIndex: idx,
        rawVariants: [parsed.raw],
      });
    }
  });

  return grouped;
}
