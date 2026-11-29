import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
  APILoadingStatus,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  RotateCcw,
  School,
  Search,
} from 'lucide-react';
import {
  buildGoogleMapsLink,
  checkAndNotifyGmpQuotaError,
  DEFAULT_SCHOOL_QUERY,
  estimateFallbackDurationMinutes,
  formatLatLngText,
  getAdminConfiguredSchool,
  GMP_ATTRIBUTION_IDS,
  GOOGLE_MAPS_API_KEY,
  mapModaToTravelMode,
  parseLatLngText,
  searchSchoolOriginByText,
  type LatLngPoint,
  type ResolvedSchoolOrigin,
  type SupportedTravelMode,
} from '../lib/googleMaps';
import type { WcAppConfig } from '../types/waliconnect';

// Neutral Indonesia viewport center used strictly as an initial loading viewport
// until the live Places API resolves the school location.
const INITIAL_REGIONAL_VIEWPORT: LatLngPoint = { lat: -7.0, lng: 110.4 };

interface PlaceSuggestionItem {
  id: string;
  label: string;
  suggestion: google.maps.places.AutocompleteSuggestion;
}

function usePlaceAutocompleteSearch(biasLocation?: LatLngPoint | null) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestionItem[]>([]);
  const [searching, setSearching] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setSearching(true);
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const request: google.maps.places.AutocompleteRequest = {
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          language: 'id',
          region: 'id',
          includedRegionCodes: ['id'],
          ...(biasLocation
            ? {
                locationBias: {
                  center: biasLocation,
                  radius: 30000,
                },
              }
            : {}),
        };
        const res =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        if (cancelled) return;
        const items: PlaceSuggestionItem[] = (res.suggestions || [])
          .filter((s) => s.placePrediction)
          .slice(0, 5)
          .map((s, idx) => ({
            id: s.placePrediction?.placeId || `sug-${idx}`,
            label: s.placePrediction?.text?.text || '',
            suggestion: s,
          }));
        setSuggestions(items);
      } catch (err) {
        if (!cancelled) {
          checkAndNotifyGmpQuotaError(err);
          setSuggestions([]);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [placesLib, query, biasLocation?.lat, biasLocation?.lng]);

  const selectSuggestion = useCallback(
    async (item: PlaceSuggestionItem) => {
      if (!placesLib || !item.suggestion.placePrediction) return null;
      const place = item.suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
      });
      sessionTokenRef.current = null;
      setSuggestions([]);
      setQuery('');
      return place;
    },
    [placesLib]
  );

  const clearSuggestions = useCallback(() => {
    setSuggestions([]);
  }, []);

  return {
    query,
    setQuery,
    suggestions,
    searching,
    selectSuggestion,
    clearSuggestions,
  };
}

function MapsMissingOrErrorNotice() {
  const status = useApiLoadingStatus();
  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
        <div>
          <p className="font-bold">Google Maps API Key Belum Aktif</p>
          <p className="mt-0.5">
            Peta interaktif memerlukan konfigurasi <code>VITE_GOOGLE_MAPS_API_KEY</code>. Anda tetap dapat mengisi titik koordinat, jarak, dan waktu tempuh secara manual.
          </p>
        </div>
      </div>
    );
  }
  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Gagal Memuat Google Maps Platform</p>
          <p className="mt-0.5">
            Periksa koneksi internet, kuota API, atau pembatasan domain Google Maps API Key.
          </p>
        </div>
      </div>
    );
  }
  return null;
}

// =====================================================================
// 1. STUDENT HOME PICKER + LIVE ROUTE & REAL DISTANCE / TRAVEL TIME MAP
// =====================================================================

export interface RouteComputedResult {
  distanceKm: string;
  durationMinutes: string;
  modeUsed: SupportedTravelMode;
  modeLabel: string;
  usedFallbackToDriving: boolean;
  fallbackNote?: string;
  isBetaRoute: boolean;
  hasSelectedModa: boolean;
}

interface StudentHomeRouteMapProps {
  appConfig?: WcAppConfig;
  koordinatRumah: string;
  modaTransportasi: string;
  readOnly?: boolean;
  onSelectHomePoint: (point: LatLngPoint, mapsUrl: string) => void;
  onRouteComputed: (result: RouteComputedResult) => void;
  onCaptureGps?: () => void;
  gpsBusy?: boolean;
}

const StudentRouteController: React.FC<{
  schoolLocation: LatLngPoint | null;
  homeLocation: LatLngPoint | null;
  modaTransportasi: string;
  recomputeNonce: number;
  onRouteComputed: (result: RouteComputedResult) => void;
  onStatusChange: (status: {
    loading: boolean;
    error: string;
    summary: RouteComputedResult | null;
  }) => void;
}> = ({
  schoolLocation,
  homeLocation,
  modaTransportasi,
  recomputeNonce,
  onRouteComputed,
  onStatusChange,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const onRouteComputedRef = useRef(onRouteComputed);
  const onStatusChangeRef = useRef(onStatusChange);

  useEffect(() => {
    onRouteComputedRef.current = onRouteComputed;
  }, [onRouteComputed]);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  // Fit bounds cleanly when only school or both markers are present initially
  useEffect(() => {
    if (!map) return;
    if (schoolLocation && !homeLocation) {
      map.setCenter(schoolLocation);
      map.setZoom(14);
    }
  }, [map, schoolLocation?.lat, schoolLocation?.lng, Boolean(homeLocation)]);

  useEffect(() => {
    // Cleanup previous polylines
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || !routesLib || !schoolLocation || !homeLocation) {
      return;
    }

    let cancelled = false;
    const mapped = mapModaToTravelMode(modaTransportasi);

    const runCompute = async () => {
      onStatusChangeRef.current({ loading: true, error: '', summary: null });

      const callRoutes = async (mode: SupportedTravelMode) => {
        const request: google.maps.routes.ComputeRoutesRequest = {
          origin: homeLocation,
          destination: schoolLocation,
          travelMode: mode,
          fields: [
            'path',
            'distanceMeters',
            'durationMillis',
            'staticDurationMillis',
            'viewport',
          ],
          language: 'id',
          region: 'ID',
          ...(mode === 'DRIVING' ? { routingPreference: 'TRAFFIC_AWARE' } : {}),
          ...(mode === 'TRANSIT'
            ? { departureTime: new Date(Date.now() + 60_000) }
            : {}),
        };
        return await routesLib.Route.computeRoutes(request);
      };

      try {
        let usedMode: SupportedTravelMode = mapped.travelMode;
        let usedFallback = false;
        let response: Awaited<ReturnType<typeof routesLib.Route.computeRoutes>> | null = null;

        try {
          response = await callRoutes(mapped.travelMode);
        } catch (primaryErr) {
          if (checkAndNotifyGmpQuotaError(primaryErr)) {
            throw primaryErr;
          }
          if (mapped.travelMode !== 'DRIVING') {
            usedFallback = true;
          } else {
            throw primaryErr;
          }
        }

        if (
          (!response?.routes || response.routes.length === 0) &&
          mapped.travelMode !== 'DRIVING'
        ) {
          usedFallback = true;
        }

        if (usedFallback) {
          if (mapped.travelMode === 'BICYCLING') {
            try {
              const walkResp = await callRoutes('WALKING');
              if (walkResp?.routes && walkResp.routes.length > 0) {
                usedMode = 'WALKING';
                response = walkResp;
              }
            } catch (walkErr) {
              if (checkAndNotifyGmpQuotaError(walkErr)) {
                throw walkErr;
              }
            }
          }
          if (!response?.routes || response.routes.length === 0) {
            usedMode = 'DRIVING';
            response = await callRoutes('DRIVING');
          }
        }

        if (cancelled) return;

        const primaryRoute = response?.routes?.[0];
        if (!primaryRoute) {
          onStatusChangeRef.current({
            loading: false,
            error:
              'Rute jalan tidak ditemukan di sekitar titik tersebut. Geser pin rumah ke jalan terdekat.',
            summary: null,
          });
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((poly) => {
          poly.setOptions({
            strokeColor:
              mapped.travelMode === 'WALKING'
                ? '#059669'
                : mapped.travelMode === 'BICYCLING'
                ? '#0d9488'
                : '#2563eb',
            strokeOpacity: 0.9,
            strokeWeight: 5,
          });
          poly.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 48);
        } else if (typeof google !== 'undefined' && google.maps?.LatLngBounds) {
          const bounds = new google.maps.LatLngBounds();
          bounds.extend(schoolLocation);
          bounds.extend(homeLocation);
          map.fitBounds(bounds, 64);
        }

        const distanceMeters = primaryRoute.distanceMeters ?? 0;
        const rawDurationMillis =
          primaryRoute.durationMillis ??
          primaryRoute.staticDurationMillis ??
          primaryRoute.legs?.[0]?.durationMillis ??
          primaryRoute.legs?.[0]?.staticDurationMillis ??
          0;
        const distanceKm = (distanceMeters / 1000).toFixed(2);

        const computedMinutes = usedFallback
          ? estimateFallbackDurationMinutes(
              mapped.travelMode,
              distanceMeters,
              rawDurationMillis
            )
          : Math.max(1, Math.round(rawDurationMillis / 60000));

        const durationMinutes = String(computedMinutes);

        const fallbackNote = usedFallback
          ? mapped.travelMode === 'BICYCLING'
            ? 'Jalur khusus sepeda belum tersedia di peta area ini; waktu tempuh dihitung dari jarak rute jalan nyata (~15 km/jam).'
            : mapped.travelMode === 'TRANSIT'
            ? 'Jadwal angkutan umum real-time belum tersedia di titik ini; waktu tempuh diestimasi dari rute jalan nyata.'
            : mapped.travelMode === 'TWO_WHEELER'
            ? 'Rute khusus motor tidak tersedia pada ruas ini; waktu tempuh disesuaikan dari rute jalan nyata.'
            : 'Estimasi waktu tempuh dihitung dari rute jalan nyata.'
          : undefined;

        const result: RouteComputedResult = {
          distanceKm,
          durationMinutes: mapped.hasSelectedModa ? durationMinutes : '',
          modeUsed: usedMode,
          modeLabel: mapped.label,
          usedFallbackToDriving: usedFallback,
          fallbackNote,
          isBetaRoute:
            mapped.travelMode === 'WALKING' ||
            mapped.travelMode === 'BICYCLING' ||
            mapped.travelMode === 'TWO_WHEELER',
          hasSelectedModa: mapped.hasSelectedModa,
        };

        onStatusChangeRef.current({ loading: false, error: '', summary: result });
        onRouteComputedRef.current(result);
      } catch (err) {
        if (cancelled) return;
        checkAndNotifyGmpQuotaError(err);
        const message =
          err instanceof Error ? err.message : 'Gagal menghitung rute ke sekolah.';
        onStatusChangeRef.current({
          loading: false,
          error: `Tidak dapat menghitung rute otomatis (${message}). Silakan geser titik rumah ke jalan terdekat.`,
          summary: null,
        });
      }
    };

    void runCompute();

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [
    map,
    routesLib,
    schoolLocation?.lat,
    schoolLocation?.lng,
    homeLocation?.lat,
    homeLocation?.lng,
    modaTransportasi,
    recomputeNonce,
  ]);

  return null;
};

export const StudentHomeRouteMap: React.FC<StudentHomeRouteMapProps> = ({
  appConfig,
  koordinatRumah,
  modaTransportasi,
  readOnly = false,
  onSelectHomePoint,
  onRouteComputed,
  onCaptureGps,
  gpsBusy = false,
}) => {
  const apiIsLoaded = useApiIsLoaded();
  const placesLib = useMapsLibrary('places');
  const [schoolMarkerRef, schoolMarker] = useAdvancedMarkerRef();
  const [homeMarkerRef, homeMarker] = useAdvancedMarkerRef();
  const [openInfo, setOpenInfo] = useState<'school' | 'home' | null>(null);
  const [schoolOrigin, setSchoolOrigin] = useState<ResolvedSchoolOrigin | null>(() =>
    getAdminConfiguredSchool(appConfig)
  );
  const [resolvingSchool, setResolvingSchool] = useState(false);
  const [recomputeNonce, setRecomputeNonce] = useState(0);
  const [routeStatus, setRouteStatus] = useState<{
    loading: boolean;
    error: string;
    summary: RouteComputedResult | null;
  }>({ loading: false, error: '', summary: null });

  const homePoint = parseLatLngText(koordinatRumah);

  // Sync Admin-configured school point OR dynamically resolve SMA Negeri 1 Kudus via Places API
  useEffect(() => {
    const adminSchool = getAdminConfiguredSchool(appConfig);
    if (adminSchool) {
      setSchoolOrigin(adminSchool);
      return;
    }
    if (!placesLib) return;

    let cancelled = false;
    const query = appConfig?.school_place_name?.trim() || DEFAULT_SCHOOL_QUERY;
    setResolvingSchool(true);
    searchSchoolOriginByText(placesLib, query)
      .then((res) => {
        if (!cancelled && res) {
          setSchoolOrigin(res);
        }
      })
      .catch((err) => {
        checkAndNotifyGmpQuotaError(err);
      })
      .finally(() => {
        if (!cancelled) setResolvingSchool(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    placesLib,
    appConfig?.school_lat,
    appConfig?.school_lng,
    appConfig?.school_place_name,
    appConfig?.school_address,
  ]);

  const {
    query,
    setQuery,
    suggestions,
    searching,
    selectSuggestion,
    clearSuggestions,
  } = usePlaceAutocompleteSearch(schoolOrigin?.location);

  const handleMapClick = useCallback(
    (ev: MapMouseEvent) => {
      if (readOnly) return;
      const latLng = ev.detail?.latLng;
      if (!latLng) return;
      const nextPoint: LatLngPoint = { lat: latLng.lat, lng: latLng.lng };
      onSelectHomePoint(nextPoint, buildGoogleMapsLink(nextPoint));
    },
    [readOnly, onSelectHomePoint]
  );

  const handleHomeMarkerDragEnd = useCallback(
    (ev: google.maps.MapMouseEvent) => {
      if (readOnly || !ev.latLng) return;
      const nextPoint: LatLngPoint = {
        lat: ev.latLng.lat(),
        lng: ev.latLng.lng(),
      };
      onSelectHomePoint(nextPoint, buildGoogleMapsLink(nextPoint));
    },
    [readOnly, onSelectHomePoint]
  );

  const handlePickSuggestion = async (item: PlaceSuggestionItem) => {
    try {
      const place = await selectSuggestion(item);
      if (place?.location) {
        const nextPoint: LatLngPoint = {
          lat: place.location.lat(),
          lng: place.location.lng(),
        };
        onSelectHomePoint(nextPoint, buildGoogleMapsLink(nextPoint));
      }
    } catch (err) {
      checkAndNotifyGmpQuotaError(err);
    }
  };

  if (!GOOGLE_MAPS_API_KEY) {
    return <MapsMissingOrErrorNotice />;
  }

  return (
    <div className="space-y-3">
      {/* Titik Acuan Sekolah Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/80">
        <div className="flex items-start gap-2.5 min-w-0">
          <School className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-blue-900 dark:text-blue-200">
              Titik Acuan Sekolah:{' '}
              {resolvingSchool
                ? 'Mencari koordinat sekolah...'
                : schoolOrigin?.name || DEFAULT_SCHOOL_QUERY}
              {schoolOrigin?.isAdminConfigured && (
                <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300">
                  Diatur Admin
                </span>
              )}
            </p>
            <p className="text-[10px] text-blue-700/90 dark:text-blue-300/90 truncate">
              {schoolOrigin
                ? `${schoolOrigin.address ? `${schoolOrigin.address} · ` : ''}${formatLatLngText(schoolOrigin.location)}`
                : 'Memuat titik lokasi sekolah dari Google Maps...'}
            </p>
          </div>
        </div>

        {homePoint && schoolOrigin && (
          <button
            type="button"
            onClick={() => setRecomputeNonce((n) => n + 1)}
            disabled={routeStatus.loading || readOnly}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-700 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 cursor-pointer disabled:opacity-50"
          >
            {routeStatus.loading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Navigation className="w-3 h-3" />
            )}
            <span>Hitung Ulang Rute</span>
          </button>
        )}
      </div>

      {/* Search Bar Alamat Rumah + GPS Button */}
      {!readOnly && (
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onBlur={() => setTimeout(clearSuggestions, 200)}
              placeholder="Cari alamat, desa, atau jalan rumah di sekitar Kudus..."
              className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searching && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500 absolute right-3 top-1/2 -translate-y-1/2" />
            )}
            {suggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                {suggestions.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void handlePickSuggestion(item);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center gap-2 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {onCaptureGps && (
            <button
              type="button"
              onClick={onCaptureGps}
              disabled={gpsBusy}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 shrink-0"
            >
              {gpsBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Crosshair className="w-3.5 h-3.5" />
              )}
              <span>Gunakan GPS Lokasi Saya</span>
            </button>
          )}
        </div>
      )}

      {/* Map Container */}
      <MapsMissingOrErrorNotice />
      <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
        {!apiIsLoaded && (
          <div className="h-[360px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span>Memuat Peta Interaktif Google Maps...</span>
          </div>
        )}
        {apiIsLoaded && (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={schoolOrigin?.location || homePoint || INITIAL_REGIONAL_VIEWPORT}
            defaultZoom={schoolOrigin || homePoint ? 14 : 9}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={true}
            onClick={handleMapClick}
            internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
            style={{ width: '100%', height: '360px' }}
          >
            {schoolOrigin && (
              <AdvancedMarker
                ref={schoolMarkerRef}
                position={schoolOrigin.location}
                title={schoolOrigin.name}
                onClick={() => setOpenInfo(openInfo === 'school' ? null : 'school')}
              >
                <Pin background="#2563eb" borderColor="#1e40af" glyphColor="#ffffff" scale={1.15}>
                  🏫
                </Pin>
              </AdvancedMarker>
            )}

            {homePoint && (
              <AdvancedMarker
                ref={homeMarkerRef}
                position={homePoint}
                draggable={!readOnly}
                title="Titik Rumah Siswa (Klik peta atau geser pin ini)"
                onDragEnd={handleHomeMarkerDragEnd}
                onClick={() => setOpenInfo(openInfo === 'home' ? null : 'home')}
              >
                <Pin background="#059669" borderColor="#065f46" glyphColor="#ffffff" scale={1.15}>
                  🏠
                </Pin>
              </AdvancedMarker>
            )}

            {openInfo === 'school' && schoolOrigin && schoolMarker && (
              <InfoWindow anchor={schoolMarker} onCloseClick={() => setOpenInfo(null)}>
                <div className="text-xs text-slate-800 max-w-[220px]">
                  <p className="font-bold">{schoolOrigin.name}</p>
                  {schoolOrigin.address && (
                    <p className="text-[11px] text-slate-600 mt-0.5">{schoolOrigin.address}</p>
                  )}
                  <p className="text-[10px] font-mono mt-1 text-blue-700">
                    {formatLatLngText(schoolOrigin.location)}
                  </p>
                </div>
              </InfoWindow>
            )}

            {openInfo === 'home' && homePoint && homeMarker && (
              <InfoWindow anchor={homeMarker} onCloseClick={() => setOpenInfo(null)}>
                <div className="text-xs text-slate-800 max-w-[220px]">
                  <p className="font-bold">Titik Rumah Siswa</p>
                  <p className="text-[10px] font-mono mt-1 text-emerald-700">
                    {formatLatLngText(homePoint)}
                  </p>
                  {!readOnly && (
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Geser pin hijau ini untuk menyesuaikan posisi rumah.
                    </p>
                  )}
                </div>
              </InfoWindow>
            )}

            <StudentRouteController
              schoolLocation={schoolOrigin?.location || null}
              homeLocation={homePoint}
              modaTransportasi={modaTransportasi}
              recomputeNonce={recomputeNonce}
              onRouteComputed={onRouteComputed}
              onStatusChange={setRouteStatus}
            />
          </GoogleMap>
        )}

        {!readOnly && (
          <div className="px-3 py-2 bg-white/95 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span>
              <strong>Cara pilih titik rumah:</strong> klik langsung di peta, geser pin hijau 🏠, cari alamat di atas, atau pakai tombol GPS.
            </span>
            <span className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" /> Sekolah
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Rumah Siswa
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Status & Route Result Summary */}
      {routeStatus.loading && (
        <div className="px-3.5 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-700 dark:text-blue-300 flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>Menghitung jarak nyata dan estimasi waktu tempuh dari rumah ke sekolah...</span>
        </div>
      )}

      {routeStatus.error && (
        <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {routeStatus.error}
        </div>
      )}

      {!routeStatus.loading && routeStatus.summary && (
        <div className="space-y-2">
          <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold">Jarak Rute Nyata: {routeStatus.summary.distanceKm} km</span>
              {routeStatus.summary.hasSelectedModa ? (
                <span className="ml-2">
                  · Estimasi Waktu Tempuh (<strong>{routeStatus.summary.modeLabel}</strong>):{' '}
                  <strong>{routeStatus.summary.durationMinutes} menit</strong>
                </span>
              ) : (
                <span className="ml-2 text-amber-700 dark:text-amber-300 font-semibold">
                  · Pilih &ldquo;13. Moda Transportasi Utama&rdquo; di bawah untuk menghitung waktu tempuh secara nyata.
                </span>
              )}
            </div>
            {routeStatus.summary.usedFallbackToDriving && (
              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-semibold">
                {routeStatus.summary.fallbackNote ||
                  'Jalur khusus tidak tersedia di titik ini; estimasi disesuaikan dari rute jalan raya.'}
              </span>
            )}
          </div>

          {routeStatus.summary.isBetaRoute && (
            <p className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 text-[11px] text-amber-800 dark:text-amber-200">
              <strong>Peringatan Rute Beta:</strong> Rute untuk moda jalan kaki, sepeda, dan sepeda motor bersifat beta dan mungkin belum selalu menampilkan seluruh trotoar, jalur sepeda, atau gang sempit. Tetap utamakan keselamatan di jalan.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

// =====================================================================
// 2. ADMIN SCHOOL ORIGIN LOCATION PICKER MAP
// =====================================================================

interface AdminSchoolMapPickerProps {
  schoolNameQuery: string;
  schoolPlaceName?: string;
  schoolAddress?: string;
  schoolLat?: number;
  schoolLng?: number;
  onChangeSchoolLocation: (next: {
    school_place_name: string;
    school_address: string;
    school_lat: number;
    school_lng: number;
  }) => void;
}

const AdminMapCameraController: React.FC<{ target: LatLngPoint | null }> = ({ target }) => {
  const map = useMap();
  useEffect(() => {
    if (!map || !target) return;
    map.panTo(target);
    if ((map.getZoom() || 0) < 14) {
      map.setZoom(15);
    }
  }, [map, target?.lat, target?.lng]);
  return null;
};

export const AdminSchoolMapPicker: React.FC<AdminSchoolMapPickerProps> = ({
  schoolNameQuery,
  schoolPlaceName,
  schoolAddress,
  schoolLat,
  schoolLng,
  onChangeSchoolLocation,
}) => {
  const apiIsLoaded = useApiIsLoaded();
  const placesLib = useMapsLibrary('places');
  const [searchingDefault, setSearchingDefault] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const hasCoords =
    typeof schoolLat === 'number' &&
    typeof schoolLng === 'number' &&
    Number.isFinite(schoolLat) &&
    Number.isFinite(schoolLng);

  const currentPoint: LatLngPoint | null = hasCoords
    ? { lat: schoolLat as number, lng: schoolLng as number }
    : null;

  // Auto-resolve SMA Negeri 1 Kudus if Admin has not set coordinates yet
  useEffect(() => {
    if (hasCoords || !placesLib) return;
    let cancelled = false;
    setSearchingDefault(true);
    searchSchoolOriginByText(placesLib, schoolPlaceName || DEFAULT_SCHOOL_QUERY)
      .then((res) => {
        if (!cancelled && res) {
          onChangeSchoolLocation({
            school_place_name: res.name,
            school_address: res.address,
            school_lat: res.location.lat,
            school_lng: res.location.lng,
          });
        }
      })
      .catch((err) => {
        checkAndNotifyGmpQuotaError(err);
      })
      .finally(() => {
        if (!cancelled) setSearchingDefault(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hasCoords, placesLib]);

  const {
    query,
    setQuery,
    suggestions,
    searching,
    selectSuggestion,
    clearSuggestions,
  } = usePlaceAutocompleteSearch(currentPoint);

  const handleSearchSchool = async (customQuery: string) => {
    if (!placesLib) return;
    setSearchingDefault(true);
    setStatusMsg('');
    try {
      const res = await searchSchoolOriginByText(placesLib, customQuery);
      if (res) {
        onChangeSchoolLocation({
          school_place_name: res.name,
          school_address: res.address,
          school_lat: res.location.lat,
          school_lng: res.location.lng,
        });
        setStatusMsg(`Titik sekolah diperbarui ke ${res.name}. Jangan lupa klik "Simpan Pengaturan".`);
      } else {
        setStatusMsg(`Lokasi "${customQuery}" tidak ditemukan di Google Maps.`);
      }
    } catch (err) {
      checkAndNotifyGmpQuotaError(err);
      setStatusMsg('Gagal mencari lokasi sekolah dari Google Maps.');
    } finally {
      setSearchingDefault(false);
    }
  };

  const handlePickSuggestion = async (item: PlaceSuggestionItem) => {
    try {
      const place = await selectSuggestion(item);
      if (place?.location) {
        onChangeSchoolLocation({
          school_place_name: place.displayName || item.label,
          school_address: place.formattedAddress || '',
          school_lat: place.location.lat(),
          school_lng: place.location.lng(),
        });
        setStatusMsg(
          `Titik sekolah dipilih: ${place.displayName || item.label}. Klik "Simpan Pengaturan" untuk menerapkan.`
        );
      }
    } catch (err) {
      checkAndNotifyGmpQuotaError(err);
    }
  };

  const handleMapClick = (ev: MapMouseEvent) => {
    const latLng = ev.detail?.latLng;
    if (!latLng) return;
    onChangeSchoolLocation({
      school_place_name: schoolPlaceName || schoolNameQuery || DEFAULT_SCHOOL_QUERY,
      school_address: schoolAddress || 'Titik sekolah dipilih langsung pada peta',
      school_lat: Number(latLng.lat.toFixed(6)),
      school_lng: Number(latLng.lng.toFixed(6)),
    });
    setStatusMsg('Koordinat sekolah dipindahkan via peta. Klik "Simpan Pengaturan" untuk menyimpan.');
  };

  const handleDragEnd = (ev: google.maps.MapMouseEvent) => {
    if (!ev.latLng) return;
    onChangeSchoolLocation({
      school_place_name: schoolPlaceName || schoolNameQuery || DEFAULT_SCHOOL_QUERY,
      school_address: schoolAddress || 'Titik sekolah disesuaikan pada peta',
      school_lat: Number(ev.latLng.lat().toFixed(6)),
      school_lng: Number(ev.latLng.lng().toFixed(6)),
    });
    setStatusMsg('Pin sekolah digeser. Klik "Simpan Pengaturan" untuk menyimpan permanen.');
  };

  if (!GOOGLE_MAPS_API_KEY) {
    return <MapsMissingOrErrorNotice />;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onBlur={() => setTimeout(clearSuggestions, 200)}
            placeholder="Cari nama sekolah atau alamat di Google Maps (misal: SMA Negeri 1 Kudus)..."
            className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {searching && (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500 absolute right-3 top-1/2 -translate-y-1/2" />
          )}
          {suggestions.length > 0 && (
            <ul className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
              {suggestions.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void handlePickSuggestion(item);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center gap-2 cursor-pointer"
                  >
                    <School className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleSearchSchool(DEFAULT_SCHOOL_QUERY)}
          disabled={searchingDefault}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer shrink-0 disabled:opacity-60"
        >
          {searchingDefault ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RotateCcw className="w-3.5 h-3.5" />
          )}
          <span>Set SMA Negeri 1 Kudus</span>
        </button>
      </div>

      <MapsMissingOrErrorNotice />

      <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
        {!apiIsLoaded ? (
          <div className="h-[300px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span>Memuat Peta Pengaturan Lokasi Sekolah...</span>
          </div>
        ) : (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={currentPoint || INITIAL_REGIONAL_VIEWPORT}
            defaultZoom={currentPoint ? 15 : 9}
            gestureHandling="greedy"
            streetViewControl={false}
            onClick={handleMapClick}
            internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
            style={{ width: '100%', height: '300px' }}
          >
            <AdminMapCameraController target={currentPoint} />
            {currentPoint && (
              <AdvancedMarker
                position={currentPoint}
                draggable
                title={schoolPlaceName || DEFAULT_SCHOOL_QUERY}
                onDragEnd={handleDragEnd}
              >
                <Pin background="#2563eb" borderColor="#1e40af" glyphColor="#ffffff" scale={1.2}>
                  🏫
                </Pin>
              </AdvancedMarker>
            )}
          </GoogleMap>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="sm:col-span-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Lokasi Sekolah Aktif
          </p>
          <p className="font-bold text-slate-900 dark:text-white mt-0.5">
            {schoolPlaceName || DEFAULT_SCHOOL_QUERY}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {schoolAddress || 'Klik peta, geser pin biru, atau cari nama sekolah di atas.'}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Koordinat (Lat, Lng)
          </p>
          <p className="font-mono-tabular font-semibold text-blue-700 dark:text-blue-300 mt-1">
            {currentPoint ? formatLatLngText(currentPoint) : 'Belum ditentukan'}
          </p>
        </div>
      </div>

      {statusMsg && (
        <p className="text-[11px] font-medium text-blue-700 dark:text-blue-300">{statusMsg}</p>
      )}
    </div>
  );
};
