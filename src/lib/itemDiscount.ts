export type ItemDiscountType = "NONE" | "PERCENTAGE" | "FIXED";

export interface ItemDiscountLineResult {
  originalUnitPriceCRC: number;
  effectiveUnitPriceCRC: number;
  itemDiscountCRC: number;
  lineSubtotalCRC: number;
  discountType: ItemDiscountType;
  discountValue: number;
}

/**
 * Pure calculation for a per-product discount (percentage or fixed CRC amount on the line).
 * Keeps `effectiveUnitPriceCRC` as the net unit price so all downstream totals, receipts,
 * checkout, and analytics work automatically while preserving `originalUnitPriceCRC`
 * and `itemDiscountCRC` for display.
 */
export function computeItemDiscountLine(
  rawBaseUnitPriceCRC: number,
  rawQuantity: number = 1,
  rawDiscountType: ItemDiscountType | string = "NONE",
  rawDiscountValue: number = 0
): ItemDiscountLineResult {
  const originalUnitPriceCRC = Math.max(0, Math.round(Number(rawBaseUnitPriceCRC) || 0));
  const qty = Math.max(1, Math.round(Number(rawQuantity) || 1));
  const grossLineCRC = originalUnitPriceCRC * qty;

  const upperType = String(rawDiscountType || "NONE").toUpperCase();
  const discountType: ItemDiscountType =
    upperType === "PERCENTAGE" || upperType === "FIXED" ? (upperType as ItemDiscountType) : "NONE";

  const rawVal = Math.max(0, Number(rawDiscountValue) || 0);
  const discountValue =
    discountType === "PERCENTAGE"
      ? Math.min(100, rawVal)
      : discountType === "FIXED"
      ? Math.min(grossLineCRC, Math.round(rawVal))
      : 0;

  let itemDiscountCRC = 0;
  if (discountType === "PERCENTAGE" && discountValue > 0) {
    itemDiscountCRC = Math.min(grossLineCRC, Math.round((grossLineCRC * discountValue) / 100));
  } else if (discountType === "FIXED" && discountValue > 0) {
    itemDiscountCRC = Math.min(grossLineCRC, Math.round(discountValue));
  }

  const lineSubtotalCRC = Math.max(0, grossLineCRC - itemDiscountCRC);
  const effectiveUnitPriceCRC = qty > 0 ? Math.max(0, Math.round(lineSubtotalCRC / qty)) : 0;

  return {
    originalUnitPriceCRC,
    effectiveUnitPriceCRC,
    itemDiscountCRC,
    lineSubtotalCRC,
    discountType: itemDiscountCRC > 0 ? discountType : "NONE",
    discountValue: itemDiscountCRC > 0 ? discountValue : 0,
  };
}

/**
 * Normalizes a quoted/order item object so its `priceCRC`, `unitPriceCRC`,
 * `originalUnitPriceCRC`, `discountType`, `discountValue`, and `itemDiscountCRC` are consistent.
 */
export function normalizeOrderItemWithDiscount<T extends Record<string, any>>(item: T): T & {
  priceCRC: number;
  unitPriceCRC: number;
  originalUnitPriceCRC: number;
  discountType: ItemDiscountType;
  discountValue: number;
  itemDiscountCRC: number;
} {
  const qty = Math.max(1, Math.round(Number(item?.quantity) || 1));
  const baseUnit =
    Number(item?.originalUnitPriceCRC) > 0
      ? Number(item.originalUnitPriceCRC)
      : Number(item?.priceCRC ?? item?.unitPriceCRC ?? item?.price ?? 0);

  const calc = computeItemDiscountLine(
    baseUnit,
    qty,
    item?.discountType || "NONE",
    Number(item?.discountValue) || 0
  );

  return {
    ...item,
    quantity: qty,
    originalUnitPriceCRC: calc.originalUnitPriceCRC,
    priceCRC: calc.effectiveUnitPriceCRC,
    unitPriceCRC: calc.effectiveUnitPriceCRC,
    discountType: calc.discountType,
    discountValue: calc.discountValue,
    itemDiscountCRC: calc.itemDiscountCRC,
  };
}
