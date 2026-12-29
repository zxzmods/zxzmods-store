/**
 * Shared utilities for parsing GPS coordinates / map links and computing
 * logistics service prices consistently across Backdoor & Storefront.
 */

export interface ParsedCoordinates {
  lat: number;
  lng: number;
  source: "decimal" | "dms" | "google_maps_url" | "waze_url" | "query_url";
}

export interface LogisticsRateVariables {
  pickupRatePerKmCRC: number;
  deliveryRatePerKmCRC: number;
  homeInstallationRatePerKmCRC: number;
  pickupBaseFeeCRC: number;
  deliveryBaseFeeCRC: number;
  homeInstallationBaseFeeCRC: number;
  pickupServiceEnabled?: boolean;
  maxConcurrentInstallations?: number;
  garageAddress?: string;
  garageLatitude?: number;
  garageLongitude?: number;
}

export const DEFAULT_LOGISTICS_RATES: Required<
  Pick<
    LogisticsRateVariables,
    | "pickupRatePerKmCRC"
    | "deliveryRatePerKmCRC"
    | "homeInstallationRatePerKmCRC"
    | "pickupBaseFeeCRC"
    | "deliveryBaseFeeCRC"
    | "homeInstallationBaseFeeCRC"
    | "garageAddress"
    | "garageLatitude"
    | "garageLongitude"
  >
> = {
  pickupRatePerKmCRC: 1500,
  deliveryRatePerKmCRC: 800,
  homeInstallationRatePerKmCRC: 2000,
  pickupBaseFeeCRC: 10000,
  deliveryBaseFeeCRC: 3000,
  homeInstallationBaseFeeCRC: 15000,
  garageAddress: "Calle 34, Pozos, Santa Ana, San José, Costa Rica",
  garageLatitude: 9.9482,
  garageLongitude: -84.1967,
};

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Parses GPS coordinates from raw user input:
 * - Decimal pairs: "9.9326, -84.1825", "9.9326 -84.1825", "(9.9326, -84.1825)", "lat: 9.9326, lng: -84.1825"
 * - Cardinal decimals: "9.9326° N, 84.1825° W", "N 9.9326 W 84.1825"
 * - DMS (Degrees Minutes Seconds): `9°55'57.4"N 84°10'57.0"W`
 * - Google Maps URLs: `...!3d9.9326!4d-84.1825...`, `.../@9.9326,-84.1825,17z`, `...?q=9.9326,-84.1825`, `...daddr=9.9326,-84.1825`
 * - Waze URLs: `https://waze.com/ul?ll=9.9326,-84.1825` (including `%2C`)
 */
export function parseCoordinatesFromInput(rawInput: string | null | undefined): ParsedCoordinates | null {
  if (!rawInput || typeof rawInput !== "string") return null;
  let text = rawInput.trim();
  if (!text) return null;

  // Decode URL-encoded commas/spaces safely if it looks like a URL
  let decoded = text;
  if (/%[0-9A-Fa-f]{2}/.test(text)) {
    try {
      decoded = decodeURIComponent(text);
    } catch {
      decoded = text;
    }
  }

  // 1. Google Maps exact pin coordinates inside place URL: !3d<lat>!4d<lng>
  const gmapsPinMatch = decoded.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (gmapsPinMatch) {
    const lat = parseFloat(gmapsPinMatch[1]);
    const lng = parseFloat(gmapsPinMatch[2]);
    if (isValidLatLng(lat, lng)) {
      return { lat, lng, source: "google_maps_url" };
    }
  }

  // 2. Waze or query parameter: ll=lat,lng | q=lat,lng | daddr=lat,lng | destination=lat,lng
  const queryCoordMatch = decoded.match(
    /(?:[?&](?:ll|q|query|daddr|destination|center)=)(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/i
  );
  if (queryCoordMatch) {
    const lat = parseFloat(queryCoordMatch[1]);
    const lng = parseFloat(queryCoordMatch[2]);
    if (isValidLatLng(lat, lng)) {
      return {
        lat,
        lng,
        source: /waze\.com/i.test(decoded) ? "waze_url" : "query_url",
      };
    }
  }

  // 3. Google Maps viewport coordinates: /@lat,lng
  const gmapsAtMatch = decoded.match(/@(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (gmapsAtMatch) {
    const lat = parseFloat(gmapsAtMatch[1]);
    const lng = parseFloat(gmapsAtMatch[2]);
    if (isValidLatLng(lat, lng)) {
      return { lat, lng, source: "google_maps_url" };
    }
  }

  // 4. DMS format: 9°55'57.4"N 84°10'57.0"W (supports straight/curly quotes)
  const dmsRegex =
    /(\d{1,2})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:\.\d+)?)\s*["″”]?\s*([NS])[\s,;]+(\d{1,3})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:\.\d+)?)\s*["″”]?\s*([EWWO])/i;
  const dmsMatch = decoded.match(dmsRegex);
  if (dmsMatch) {
    const latDeg = parseFloat(dmsMatch[1]);
    const latMin = parseFloat(dmsMatch[2]);
    const latSec = parseFloat(dmsMatch[3]);
    const latDir = dmsMatch[4].toUpperCase();

    const lngDeg = parseFloat(dmsMatch[5]);
    const lngMin = parseFloat(dmsMatch[6]);
    const lngSec = parseFloat(dmsMatch[7]);
    const lngDir = dmsMatch[8].toUpperCase();

    let lat = latDeg + latMin / 60 + latSec / 3600;
    if (latDir === "S") lat = -lat;

    let lng = lngDeg + lngMin / 60 + lngSec / 3600;
    if (lngDir === "W" || lngDir === "O") lng = -lng;

    if (isValidLatLng(lat, lng)) {
      return {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        source: "dms",
      };
    }
  }

  // 5. Cardinal decimal format: "9.9482° N, 84.1967° W" or "N 9.9482, W 84.1967"
  const cardinalTrailing = decoded.match(
    /^\(?\s*(-?\d{1,2}(?:\.\d+)?)\s*[°º]?\s*([NS])\s*[,;\s]+\s*(-?\d{1,3}(?:\.\d+)?)\s*[°º]?\s*([EWWO])\s*\)?$/i
  );
  if (cardinalTrailing) {
    let lat = Math.abs(parseFloat(cardinalTrailing[1]));
    if (cardinalTrailing[2].toUpperCase() === "S") lat = -lat;
    let lng = Math.abs(parseFloat(cardinalTrailing[3]));
    const dir = cardinalTrailing[4].toUpperCase();
    if (dir === "W" || dir === "O") lng = -lng;
    if (isValidLatLng(lat, lng)) {
      return { lat, lng, source: "decimal" };
    }
  }

  const cardinalLeading = decoded.match(
    /^\(?\s*([NS])\s*(-?\d{1,2}(?:\.\d+)?)\s*[°º]?\s*[,;\s]+\s*([EWWO])\s*(-?\d{1,3}(?:\.\d+)?)\s*[°º]?\s*\)?$/i
  );
  if (cardinalLeading) {
    let lat = Math.abs(parseFloat(cardinalLeading[2]));
    if (cardinalLeading[1].toUpperCase() === "S") lat = -lat;
    let lng = Math.abs(parseFloat(cardinalLeading[4]));
    const dir = cardinalLeading[3].toUpperCase();
    if (dir === "W" || dir === "O") lng = -lng;
    if (isValidLatLng(lat, lng)) {
      return { lat, lng, source: "decimal" };
    }
  }

  // 6. Plain decimal coordinates: "9.9326, -84.1825" | "9.9326 -84.1825" | "lat: 9.9326, lng: -84.1825"
  // Require at least one decimal point so street numbers ("Calle 34, 50") aren't misparsed as coordinates.
  const cleaned = decoded
    .replace(/^(?:gps|coords?|coordenadas|ubicaci[oó]n)\s*[:=-]?\s*/i, "")
    .replace(/\b(?:lat|latitude|latitud)\s*[:=]\s*/i, "")
    .replace(/\b(?:lng|lon|long|longitude|longitud)\s*[:=]\s*/i, "")
    .replace(/^\(\s*|\s*\)$/g, "")
    .trim();

  const decimalPairMatch = cleaned.match(
    /^([+-]?\d{1,2}(?:\.\d+)?)\s*(?:,\s*|\s+;\s*|\s+)([+-]?\d{1,3}(?:\.\d+)?)$/
  );
  if (decimalPairMatch) {
    const rawLat = decimalPairMatch[1];
    const rawLng = decimalPairMatch[2];
    if (rawLat.includes(".") || rawLng.includes(".")) {
      const lat = parseFloat(rawLat);
      const lng = parseFloat(rawLng);
      if (isValidLatLng(lat, lng)) {
        return { lat, lng, source: "decimal" };
      }
    }
  }

  return null;
}

export function formatCoordinates(lat: number, lng: number, decimals = 6): string {
  return `${lat.toFixed(decimals)}, ${lng.toFixed(decimals)}`;
}

/**
 * Resolves live rate per km and base fee for a service type while strictly
 * respecting 0 values configured in Backdoor Logistics Variables (uses ?? not ||).
 */
export function resolveServiceRateAndBase(
  serviceType: string,
  rates?: Partial<LogisticsRateVariables> | null
): { ratePerKmCRC: number; baseFeeCRC: number } {
  if (serviceType === "shop_installation") {
    return { ratePerKmCRC: 0, baseFeeCRC: 0 };
  }

  if (serviceType === "installation") {
    return {
      ratePerKmCRC:
        typeof rates?.homeInstallationRatePerKmCRC === "number" &&
        Number.isFinite(rates.homeInstallationRatePerKmCRC)
          ? Math.max(0, rates.homeInstallationRatePerKmCRC)
          : DEFAULT_LOGISTICS_RATES.homeInstallationRatePerKmCRC,
      baseFeeCRC:
        typeof rates?.homeInstallationBaseFeeCRC === "number" &&
        Number.isFinite(rates.homeInstallationBaseFeeCRC)
          ? Math.max(0, rates.homeInstallationBaseFeeCRC)
          : DEFAULT_LOGISTICS_RATES.homeInstallationBaseFeeCRC,
    };
  }

  if (serviceType === "pickup") {
    return {
      ratePerKmCRC:
        typeof rates?.pickupRatePerKmCRC === "number" &&
        Number.isFinite(rates.pickupRatePerKmCRC)
          ? Math.max(0, rates.pickupRatePerKmCRC)
          : DEFAULT_LOGISTICS_RATES.pickupRatePerKmCRC,
      baseFeeCRC:
        typeof rates?.pickupBaseFeeCRC === "number" &&
        Number.isFinite(rates.pickupBaseFeeCRC)
          ? Math.max(0, rates.pickupBaseFeeCRC)
          : DEFAULT_LOGISTICS_RATES.pickupBaseFeeCRC,
    };
  }

  // delivery (default)
  return {
    ratePerKmCRC:
      typeof rates?.deliveryRatePerKmCRC === "number" &&
      Number.isFinite(rates.deliveryRatePerKmCRC)
        ? Math.max(0, rates.deliveryRatePerKmCRC)
        : DEFAULT_LOGISTICS_RATES.deliveryRatePerKmCRC,
    baseFeeCRC:
      typeof rates?.deliveryBaseFeeCRC === "number" &&
      Number.isFinite(rates.deliveryBaseFeeCRC)
        ? Math.max(0, rates.deliveryBaseFeeCRC)
        : DEFAULT_LOGISTICS_RATES.deliveryBaseFeeCRC,
  };
}

/**
 * Computes transport cost = baseFee + round(oneWayKm * ratePerKm).
 */
export function computeServiceTransportCost(
  serviceType: string,
  distanceKm: number,
  rates?: Partial<LogisticsRateVariables> | null
): {
  ratePerKmCRC: number;
  baseFeeCRC: number;
  variableKmCostCRC: number;
  transportSubtotalCRC: number;
} {
  const { ratePerKmCRC, baseFeeCRC } = resolveServiceRateAndBase(serviceType, rates);
  if (serviceType === "shop_installation") {
    return {
      ratePerKmCRC: 0,
      baseFeeCRC: 0,
      variableKmCostCRC: 0,
      transportSubtotalCRC: 0,
    };
  }
  const safeKm = Math.max(0, Number(distanceKm) || 0);
  const variableKmCostCRC = Math.round(safeKm * ratePerKmCRC);
  const transportSubtotalCRC = baseFeeCRC + variableKmCostCRC;
  return {
    ratePerKmCRC,
    baseFeeCRC,
    variableKmCostCRC,
    transportSubtotalCRC,
  };
}

/**
 * Computes final service total with optional +13% IVA ONLY when Factura Electrónica is selected.
 */
export function computeServiceTotalWithInvoice(params: {
  transportSubtotalCRC: number;
  installationCostCRC?: number;
  includeElectronicInvoice: boolean;
}): {
  subtotalCRC: number;
  ivaCRC: number;
  totalCRC: number;
} {
  const transport = Math.max(0, Math.round(Number(params.transportSubtotalCRC) || 0));
  const install = Math.max(0, Math.round(Number(params.installationCostCRC) || 0));
  const subtotalCRC = transport + install;
  const ivaCRC =
    params.includeElectronicInvoice && subtotalCRC > 0
      ? Math.round(subtotalCRC * 0.13)
      : 0;
  return {
    subtotalCRC,
    ivaCRC,
    totalCRC: subtotalCRC + ivaCRC,
  };
}
