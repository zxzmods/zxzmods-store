export interface LocalizableItemLike {
  nameEs?: string | null;
  nameEn?: string | null;
  titleEs?: string | null;
  titleEn?: string | null;
  p_title?: string | null;
  title?: string | null;
  name?: string | null;
  itemTitleEs?: string | null;
  itemTitleEn?: string | null;
  itemTitle?: string | null;
}

/**
 * Resolves the localized display name of a product, combo, cart item, or order item
 * according to the active UI language (`"es"` or `"en"`).
 */
export function getLocalizedItemName(
  item: LocalizableItemLike | null | undefined,
  lang: "es" | "en" | string = "es",
  fallback?: string
): string {
  const defaultFallback = fallback ?? (lang === "en" ? "Item" : "Artículo");
  if (!item) return defaultFallback;

  const clean = (val?: string | null): string => (typeof val === "string" ? val.trim() : "");

  const esCandidate =
    clean(item.nameEs) ||
    clean(item.titleEs) ||
    clean(item.itemTitleEs) ||
    clean(item.p_title);
  const enCandidate =
    clean(item.nameEn) ||
    clean(item.titleEn) ||
    clean(item.itemTitleEn);
  const genericCandidate =
    clean(item.title) ||
    clean(item.name) ||
    clean(item.itemTitle);

  if (lang === "en") {
    return enCandidate || genericCandidate || esCandidate || defaultFallback;
  }

  return esCandidate || genericCandidate || enCandidate || defaultFallback;
}
