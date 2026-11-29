import type { WcAppConfig } from '../types/waliconnect';

export const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

export const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export const DEFAULT_SCHOOL_QUERY = 'SMA Negeri 1 Kudus';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface ResolvedSchoolOrigin {
  name: string;
  address: string;
  location: LatLngPoint;
  isAdminConfigured: boolean;
}

export type SupportedTravelMode =
  | 'DRIVING'
  | 'WALKING'
  | 'BICYCLING'
  | 'TWO_WHEELER'
  | 'TRANSIT';

export interface MappedTransportMode {
  travelMode: SupportedTravelMode;
  label: string;
  isBeta: boolean;
  hasSelectedModa: boolean;
}

const resolvedPlaceCache: Record<string, ResolvedSchoolOrigin> = {};

export function dispatchGmpQuotaExceeded(detail?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('gmp-quota-exceeded', {
      detail: { reason: detail || 'quota_exceeded' },
    })
  );
}

export function checkAndNotifyGmpQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  const code = (err as { code?: unknown; status?: unknown })?.code;
  const status = (err as { status?: unknown })?.status;
  const combined = `${msg} ${String(code ?? '')} ${String(status ?? '')}`.toUpperCase();
  if (
    combined.includes('429') ||
    combined.includes('RESOURCE_EXHAUSTED') ||
    combined.includes('OVER_QUERY_LIMIT') ||
    combined.includes('OVERQUOTAMAPERROR') ||
    combined.includes('QUOTAEXCEEDED') ||
    combined.includes('QUOTA')
  ) {
    dispatchGmpQuotaExceeded(msg);
    return true;
  }
  return false;
}

export function parseLatLngText(coordText?: string | null): LatLngPoint | null {
  if (!coordText || !coordText.trim()) return null;
  const match = coordText.match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

export function formatLatLngText(point: LatLngPoint): string {
  return `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`;
}

export function buildGoogleMapsLink(point: LatLngPoint): string {
  return `https://maps.google.com/?q=${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

export function mapModaToTravelMode(moda?: string): MappedTransportMode {
  const normalized = (moda || '').trim();
  switch (normalized) {
    case 'Jalan kaki':
      return {
        travelMode: 'WALKING',
        label: 'Jalan Kaki',
        isBeta: true,
        hasSelectedModa: true,
      };
    case 'Sepeda':
      return {
        travelMode: 'BICYCLING',
        label: 'Sepeda',
        isBeta: true,
        hasSelectedModa: true,
      };
    case 'Sepeda motor pribadi':
      return {
        travelMode: 'TWO_WHEELER',
        label: 'Sepeda Motor Pribadi',
        isBeta: true,
        hasSelectedModa: true,
      };
    case 'Diantar orang tua':
      return {
        travelMode: 'DRIVING',
        label: 'Mobil / Diantar Orang Tua',
        isBeta: false,
        hasSelectedModa: true,
      };
    case 'Angkutan umum':
      return {
        travelMode: 'TRANSIT',
        label: 'Angkutan Umum',
        isBeta: false,
        hasSelectedModa: true,
      };
    case 'Lainnya':
      return {
        travelMode: 'DRIVING',
        label: 'Transportasi Lainnya (Rute Jalan Raya)',
        isBeta: false,
        hasSelectedModa: true,
      };
    default:
      return {
        travelMode: 'DRIVING',
        label: 'Rute Jalan Raya (Menunggu pilihan moda transportasi)',
        isBeta: false,
        hasSelectedModa: false,
      };
  }
}

export function estimateFallbackDurationMinutes(
  requestedMode: SupportedTravelMode,
  distanceMeters: number,
  fallbackRouteDurationMillis: number
): number {
  const baseMinutes = Math.max(1, Math.round(fallbackRouteDurationMillis / 60000));
  const safeMeters = Math.max(50, distanceMeters || 0);

  switch (requestedMode) {
    case 'WALKING':
      // ~4.8 km/jam (80 meter/menit) pada jarak rute jalan nyata
      return Math.max(1, Math.round(safeMeters / 80));
    case 'BICYCLING':
      // ~15 km/jam (250 meter/menit) + 1 menit jeda persimpangan pada jarak rute jalan nyata
      return Math.max(1, Math.round(safeMeters / 250 + 1));
    case 'TRANSIT':
      // Angkutan umum berhenti di beberapa titik & lebih lambat dari kendaraan pribadi (+ waktu tunggu singkat)
      return Math.max(baseMinutes + 4, Math.round(baseMinutes * 1.45 + 3));
    case 'TWO_WHEELER':
      // Sepeda motor lebih gesit di jalan kota (~85% waktu mobil pada rute jalan nyata)
      return Math.max(1, Math.round(baseMinutes * 0.85));
    case 'DRIVING':
    default:
      return baseMinutes;
  }
}

export function getAdminConfiguredSchool(appConfig?: WcAppConfig | null): ResolvedSchoolOrigin | null {
  if (
    appConfig &&
    typeof appConfig.school_lat === 'number' &&
    typeof appConfig.school_lng === 'number' &&
    Number.isFinite(appConfig.school_lat) &&
    Number.isFinite(appConfig.school_lng)
  ) {
    return {
      name: appConfig.school_place_name?.trim() || DEFAULT_SCHOOL_QUERY,
      address: appConfig.school_address?.trim() || '',
      location: {
        lat: appConfig.school_lat,
        lng: appConfig.school_lng,
      },
      isAdminConfigured: true,
    };
  }
  return null;
}

export async function searchSchoolOriginByText(
  placesLib: google.maps.PlacesLibrary,
  query: string
): Promise<ResolvedSchoolOrigin | null> {
  const cleanQuery = query.trim() || DEFAULT_SCHOOL_QUERY;
  const cacheKey = cleanQuery.toLowerCase();
  if (resolvedPlaceCache[cacheKey]) {
    return resolvedPlaceCache[cacheKey];
  }

  const { places } = await placesLib.Place.searchByText({
    textQuery: cleanQuery,
    fields: ['displayName', 'formattedAddress', 'location'],
    language: 'id',
    region: 'ID',
    maxResultCount: 1,
  });

  const first = places?.[0];
  if (!first || !first.location) return null;

  const resolved: ResolvedSchoolOrigin = {
    name: first.displayName || cleanQuery,
    address: first.formattedAddress || '',
    location: {
      lat: first.location.lat(),
      lng: first.location.lng(),
    },
    isAdminConfigured: false,
  };
  resolvedPlaceCache[cacheKey] = resolved;
  return resolved;
}
