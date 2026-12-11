import {
  AlertTriangle,
  Ambulance,
  Building2,
  Globe,
  Layers,
  MapPin,
  RefreshCw,
  Siren,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  geocodeLocationCoords,
  getHospitalRegion,
  haversineDistanceKm,
  HOSPITAL_REGIONS,
  HospitalRegion,
} from '../engine/intakeEngine';
import { HospitalFacility, HospitalMatch, RegionalSnapshot } from '../types/coordination';

interface CommandCenterViewProps {
  snapshot: RegionalSnapshot | null;
  pickupLocation?: string;
  matchedHospitals?: HospitalMatch[];
  onSelectHospitalForIntake: (hospitalId: string) => void;
}

type MapScope = 'nearby' | 'north_india' | 'delhi_ncr';
type RegionFilter = 'all' | HospitalRegion;

const VIEW_W = 800;
const VIEW_H = 480;

interface ViewportProjection {
  zoom: number;
  tilesN: number;
  originTx: number;
  originTy: number;
  pxPerTile: number;
  tiles: Array<{ tx: number; ty: number }>;
}

function latLngToTile(lat: number, lng: number, zoom: number): { tx: number; ty: number } {
  const n = 2 ** zoom;
  const tx = ((lng + 180) / 360) * n;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const ty = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * n;
  return { tx, ty };
}

function buildProjection(
  scope: MapScope,
  centerLat: number,
  centerLng: number,
  nearestDistKm: number
): ViewportProjection {
  if (scope === 'delhi_ncr') {
    const zoom = 12;
    const tiles: Array<{ tx: number; ty: number }> = [];
    for (let ty = 1707; ty <= 1710; ty++) {
      for (let tx = 2924; tx <= 2929; tx++) tiles.push({ tx, ty });
    }
    return {
      zoom,
      tilesN: 2 ** zoom,
      originTx: 2924.3,
      originTy: 1707.1,
      pxPerTile: VIEW_H / 3.05,
      tiles,
    };
  }

  if (scope === 'nearby') {
    // Choose Zoom-11 (~65 km viewport) for city-level hospitals, or Zoom-9 (~260 km) if caller is in an outlying town
    const zoom = nearestDistKm > 28 ? 9 : 11;
    const pxPerTile = 200;
    const { tx: centerTx, ty: centerTy } = latLngToTile(centerLat, centerLng, zoom);
    const originTx = centerTx - VIEW_W / 2 / pxPerTile;
    const originTy = centerTy - VIEW_H / 2 / pxPerTile;
    const minTx = Math.floor(originTx);
    const maxTx = Math.floor(originTx + VIEW_W / pxPerTile);
    const minTy = Math.floor(originTy);
    const maxTy = Math.floor(originTy + VIEW_H / pxPerTile);
    const tiles: Array<{ tx: number; ty: number }> = [];
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        tiles.push({ tx, ty });
      }
    }
    return {
      zoom,
      tilesN: 2 ** zoom,
      originTx,
      originTy,
      pxPerTile,
      tiles,
    };
  }

  // North India 5-State View (Zoom 6)
  const zoom = 6;
  const tiles: Array<{ tx: number; ty: number }> = [];
  for (let ty = 25; ty <= 27; ty++) {
    for (let tx = 44; tx <= 47; tx++) tiles.push({ tx, ty });
  }
  return {
    zoom,
    tilesN: 2 ** zoom,
    originTx: 44.7,
    originTy: 25.6,
    pxPerTile: 285,
    tiles,
  };
}

function projectWith(
  lat: number,
  lng: number,
  proj: ViewportProjection
): { x: number; y: number; inBounds: boolean } {
  const { tx, ty } = latLngToTile(lat, lng, proj.zoom);
  const rawX = (tx - proj.originTx) * proj.pxPerTile;
  const rawY = (ty - proj.originTy) * proj.pxPerTile;
  const inBounds = rawX >= 10 && rawX <= VIEW_W - 10 && rawY >= 10 && rawY <= VIEW_H - 10;
  return {
    x: Math.max(20, Math.min(VIEW_W - 20, rawX)),
    y: Math.max(20, Math.min(VIEW_H - 20, rawY)),
    inBounds,
  };
}

function getBedSummary(h: HospitalFacility) {
  const avail = h.availableBeds;
  const total = h.totalBeds ?? {
    icu: avail.icu,
    trauma: avail.trauma,
    general: avail.general,
    maternity: avail.maternity,
    pediatric: avail.pediatric,
  };
  const totalFree =
    avail.icu + avail.trauma + avail.general + avail.maternity + avail.pediatric;
  const totalCap =
    total.icu + total.trauma + total.general + total.maternity + total.pediatric;
  return { avail, total, totalFree, totalCap };
}

const REGION_CALLOUTS: Array<{ label: string; lat: number; lng: number }> = [
  { label: 'PUNJAB', lat: 31.35, lng: 75.35 },
  { label: 'CHANDIGARH', lat: 30.88, lng: 76.85 },
  { label: 'HARYANA', lat: 29.15, lng: 76.25 },
  { label: 'DELHI-NCR', lat: 28.63, lng: 77.21 },
  { label: 'UTTAR PRADESH', lat: 27.1, lng: 80.5 },
];

export function CommandCenterView({
  snapshot,
  pickupLocation,
  matchedHospitals,
  onSelectHospitalForIntake,
}: CommandCenterViewProps) {
  const hasChatLocation = Boolean(pickupLocation && pickupLocation.trim().length > 0);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [hoveredHospitalId, setHoveredHospitalId] = useState<string | null>(null);
  const [mapMode, setMapMode] = useState<'map' | 'satellite'>('map');
  const [mapScope, setMapScope] = useState<MapScope>(() =>
    hasChatLocation ? 'nearby' : 'north_india'
  );
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [surgeBusy, setSurgeBusy] = useState(false);

  // Automatically center map on requested chatbot location whenever it changes
  useEffect(() => {
    if (pickupLocation && pickupLocation.trim()) {
      setMapScope('nearby');
      setRegionFilter('all');
    }
  }, [pickupLocation]);

  const chatCoords = useMemo(
    () => (hasChatLocation ? geocodeLocationCoords(pickupLocation!) : null),
    [hasChatLocation, pickupLocation]
  );

  // Merge live snapshot beds with chatbot-computed distances & ETAs
  const localizedHospitals = useMemo(() => {
    if (!snapshot) return [];
    const matchMap = new Map((matchedHospitals ?? []).map((m) => [m.id, m]));
    return snapshot.hospitals
      .map((h) => {
        const matched = matchMap.get(h.id);
        if (chatCoords && typeof h.lat === 'number' && typeof h.lng === 'number') {
          const dist = Number(
            haversineDistanceKm(chatCoords.lat, chatCoords.lng, h.lat, h.lng).toFixed(1)
          );
          return {
            ...h,
            distanceKm: matched?.distanceKm ?? dist,
            etaMinutes: matched?.etaMinutes ?? Math.max(4, Math.round((dist / 28) * 60)),
          };
        }
        return h;
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [snapshot, matchedHospitals, chatCoords]);

  const nearestDistKm = localizedHospitals[0]?.distanceKm ?? 5;

  const projection = useMemo(() => {
    const centerLat = chatCoords?.lat ?? 28.6315;
    const centerLng = chatCoords?.lng ?? 77.209;
    return buildProjection(mapScope, centerLat, centerLng, nearestDistKm);
  }, [mapScope, chatCoords, nearestDistKm]);

  const visibleHospitals = useMemo(() => {
    return localizedHospitals.filter((h) => {
      if (regionFilter !== 'all' && getHospitalRegion(h.zone) !== regionFilter) {
        return false;
      }
      if (mapScope !== 'north_india') {
        const p = projectWith(h.lat ?? 28.63, h.lng ?? 77.21, projection);
        return p.inBounds;
      }
      return true;
    });
  }, [localizedHospitals, regionFilter, mapScope, projection]);

  const visibleAmbulances = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.ambulances.filter((a) => {
      if (regionFilter !== 'all' && getHospitalRegion(a.zone) !== regionFilter) {
        return false;
      }
      if (mapScope !== 'north_india') {
        const p = projectWith(a.lat ?? 28.63, a.lng ?? 77.21, projection);
        return p.inBounds;
      }
      return true;
    });
  }, [snapshot, regionFilter, mapScope, projection]);

  if (!snapshot) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
        Connecting to real-time SQLite &amp; SSE dispatch stream...
      </div>
    );
  }

  const totalIcuFree = visibleHospitals.reduce((s, h) => s + h.availableBeds.icu, 0);
  const totalO2 = visibleHospitals.reduce(
    (s, h) => s + h.criticalInventory.oxygenCylinders,
    0
  );
  const availableAmbs = visibleAmbulances.filter((a) => a.status === 'available').length;
  const activeSos = snapshot.sosRequests.filter((s) => s.status !== 'admitted').length;

  const triggerSurge = async (scenario: string) => {
    setSurgeBusy(true);
    try {
      await fetch('/api/admin/surge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      });
    } finally {
      setSurgeBusy(false);
    }
  };

  const resetBaseline = async () => {
    setSurgeBusy(true);
    try {
      await fetch('/api/admin/reset', { method: 'POST' });
    } finally {
      setSurgeBusy(false);
    }
  };

  const selectedHosp =
    visibleHospitals.find((h) => h.id === selectedHospitalId) ??
    localizedHospitals.find((h) => h.id === selectedHospitalId) ??
    visibleHospitals[0] ??
    localizedHospitals[0];
  const hoveredHosp = hoveredHospitalId
    ? localizedHospitals.find((h) => h.id === hoveredHospitalId) ?? null
    : null;
  const hoveredPos = hoveredHosp
    ? projectWith(hoveredHosp.lat ?? 28.63, hoveredHosp.lng ?? 77.21, projection)
    : null;
  const callerPinPos = chatCoords
    ? projectWith(chatCoords.lat, chatCoords.lng, projection)
    : null;
  const isSat = mapMode === 'satellite';

  const nearbyTop5 = localizedHospitals.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Chatbot Location Sync Notice */}
      {hasChatLocation && (
        <div className="bg-teal-50/70 border border-teal-200 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-teal-950">
            <MapPin className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              Map synced to chatbot location:{' '}
              <strong className="font-semibold">{pickupLocation}</strong> · Showing nearest hospitals &amp; live bed counts.
            </span>
          </div>
          {mapScope !== 'nearby' && (
            <button
              type="button"
              onClick={() => {
                setMapScope('nearby');
                setRegionFilter('all');
              }}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Center on {pickupLocation}
            </button>
          )}
        </div>
      )}

      {/* 4-Column Regional KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <span className="text-xs text-slate-500">
            {mapScope === 'nearby' && hasChatLocation
              ? 'Nearby ICU Beds Open'
              : regionFilter === 'all'
              ? '5-Region ICU Beds Open'
              : `${regionFilter} ICU Beds Open`}
          </span>
          <p className="text-2xl font-display font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {totalIcuFree}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <span className="text-xs text-slate-500">Ambulances in View</span>
          <p className="text-2xl font-display font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {availableAmbs} / {visibleAmbulances.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <span className="text-xs text-slate-500">Active SOS Incidents</span>
          <p className="text-2xl font-display font-bold text-rose-600 mt-1 font-mono tabular-nums">
            {activeSos}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <span className="text-xs text-slate-500">Hospitals in View</span>
          <p className="text-2xl font-display font-bold text-teal-700 mt-1 font-mono tabular-nums">
            {visibleHospitals.length}{' '}
            <span className="text-xs font-normal text-slate-500">({totalO2} O2)</span>
          </p>
        </div>
      </div>

      {/* Main Split: Live Map + Nearby Hospitals / Selected Hospital / Surge Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {mapScope === 'nearby' && hasChatLocation
                  ? `Nearby Hospitals around ${pickupLocation}`
                  : mapScope === 'north_india'
                  ? 'North India Live Map (Delhi · Haryana · UP · Chandigarh · Punjab)'
                  : 'Delhi-NCR Sector Live Dispatch Map'}
              </h2>
              <p className="text-xs text-slate-500">
                Hover over any hospital node for live bed counts &amp; distance; click to inspect or send to Bed Allotment.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* Regional Coverage Toggle */}
              <div
                role="group"
                aria-label="Map coverage area"
                className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
              >
                {hasChatLocation && (
                  <button
                    type="button"
                    onClick={() => {
                      setMapScope('nearby');
                      setRegionFilter('all');
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mapScope === 'nearby'
                        ? 'bg-teal-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Nearby Chat Location
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMapScope('north_india')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mapScope === 'north_india'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  5-State View
                </button>
                <button
                  type="button"
                  onClick={() => setMapScope('delhi_ncr')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mapScope === 'delhi_ncr'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Delhi-NCR Zoom
                </button>
              </div>

              {/* Map / Satellite Mode Toggle */}
              <div
                role="group"
                aria-label="Map layer mode"
                className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => setMapMode('map')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    mapMode === 'map'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Map
                </button>
                <button
                  type="button"
                  onClick={() => setMapMode('satellite')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    mapMode === 'satellite'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  Satellite
                </button>
              </div>
            </div>
          </div>

          {/* State Filter + Legend Strip */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', ...HOSPITAL_REGIONS] as const).map((region) => (
                <button
                  key={region}
                  type="button"
                  onClick={() => {
                    setRegionFilter(region);
                    if (region !== 'all') {
                      setMapScope(region === 'Delhi' ? 'delhi_ncr' : 'north_india');
                    }
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                    regionFilter === region
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {region === 'all' ? 'All 5 Regions' : region}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span>Teal: Hospital</span>
              <span>Amber: Ambulance</span>
              {hasChatLocation && <span>Blue: Chat Location</span>}
              <span>Crimson: SOS</span>
            </div>
          </div>

          <div
            className={`mt-3 relative border border-slate-200 rounded-xl overflow-hidden ${
              isSat ? 'bg-slate-900' : 'bg-slate-50'
            }`}
          >
            {/* Base SVG & Satellite Tile Canvas */}
            <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="w-full h-auto block select-none">
              <defs>
                <linearGradient id="satEarthGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#1e2923" />
                  <stop offset="55%" stopColor="#1a242b" />
                  <stop offset="100%" stopColor="#16201d" />
                </linearGradient>
              </defs>

              {isSat ? (
                <g>
                  <rect width={VIEW_W} height={VIEW_H} fill="url(#satEarthGrad)" />
                  {projection.tiles.map(({ tx, ty }) => {
                    const x = (tx - projection.originTx) * projection.pxPerTile;
                    const y = (ty - projection.originTy) * projection.pxPerTile;
                    return (
                      <image
                        key={`sat-${projection.zoom}-${tx}-${ty}`}
                        href={`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${projection.zoom}/${ty}/${tx}`}
                        x={x}
                        y={y}
                        width={projection.pxPerTile + 0.6}
                        height={projection.pxPerTile + 0.6}
                        preserveAspectRatio="none"
                      />
                    );
                  })}
                  <rect width={VIEW_W} height={VIEW_H} fill="#020617" fillOpacity="0.22" />
                </g>
              ) : (
                <g>
                  <rect width={VIEW_W} height={VIEW_H} fill="#f8fafc" />
                  {[80, 160, 240, 320, 400].map((y) => (
                    <line key={y} x1="0" y1={y} x2={VIEW_W} y2={y} stroke="#e2e8f0" strokeWidth="1" />
                  ))}
                  {[120, 240, 360, 480, 600, 720].map((x) => (
                    <line key={x} x1={x} y1="0" x2={x} y2={VIEW_H} stroke="#e2e8f0" strokeWidth="1" />
                  ))}
                  {mapScope === 'delhi_ncr' ? (
                    <>
                      <path
                        d="M 425 0 C 420 110, 445 210, 468 310 C 482 370, 515 430, 540 480"
                        fill="none"
                        stroke="#bae6fd"
                        strokeWidth="14"
                        strokeLinecap="round"
                      />
                      <ellipse
                        cx="355"
                        cy="255"
                        rx="108"
                        ry="118"
                        fill="none"
                        stroke="#cbd5e1"
                        strokeWidth="2"
                        strokeDasharray="6 4"
                      />
                    </>
                  ) : mapScope === 'nearby' && callerPinPos ? (
                    <>
                      {/* Concentric distance rings around requested chatbot location */}
                      <circle
                        cx={callerPinPos.x}
                        cy={callerPinPos.y}
                        r="85"
                        fill="none"
                        stroke="#cbd5e1"
                        strokeWidth="1.5"
                        strokeDasharray="5 5"
                      />
                      <circle
                        cx={callerPinPos.x}
                        cy={callerPinPos.y}
                        r="175"
                        fill="none"
                        stroke="#e2e8f0"
                        strokeWidth="1.5"
                        strokeDasharray="5 5"
                      />
                    </>
                  ) : (
                    <>
                      {(() => {
                        const amr = projectWith(31.634, 74.872, projection);
                        const lud = projectWith(30.901, 75.857, projection);
                        const chd = projectWith(30.733, 76.779, projection);
                        const del = projectWith(28.632, 77.209, projection);
                        const agr = projectWith(27.177, 78.008, projection);
                        const lko = projectWith(26.847, 80.946, projection);
                        const vns = projectWith(25.318, 82.974, projection);
                        return (
                          <g fill="none" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="5 4">
                            <polyline points={`${amr.x},${amr.y} ${lud.x},${lud.y} ${chd.x},${chd.y} ${del.x},${del.y} ${agr.x},${agr.y}`} />
                            <polyline points={`${del.x},${del.y} ${lko.x},${lko.y} ${vns.x},${vns.y}`} />
                          </g>
                        );
                      })()}
                      {REGION_CALLOUTS.map((r) => {
                        const p = projectWith(r.lat, r.lng, projection);
                        return (
                          <text
                            key={r.label}
                            x={p.x}
                            y={p.y}
                            fontSize="10"
                            fontWeight="700"
                            letterSpacing="1.2"
                            fill="#94a3b8"
                            textAnchor="middle"
                          >
                            {r.label}
                          </text>
                        );
                      })}
                    </>
                  )}
                </g>
              )}

              {/* Dotted Sightlines from Requested Chatbot Location to Top 3 Nearby Hospitals */}
              {callerPinPos &&
                nearbyTop5.slice(0, 3).map((h) => {
                  const hp = projectWith(h.lat ?? 28.63, h.lng ?? 77.21, projection);
                  if (!hp.inBounds) return null;
                  return (
                    <line
                      key={`near-line-${h.id}`}
                      x1={callerPinPos.x}
                      y1={callerPinPos.y}
                      x2={hp.x}
                      y2={hp.y}
                      stroke={isSat ? '#38bdf8' : '#0284c7'}
                      strokeOpacity="0.65"
                      strokeWidth="1.8"
                      strokeDasharray="4 4"
                    />
                  );
                })}

              {/* Active Dispatch Polylines */}
              {visibleAmbulances
                .filter((a) => a.status !== 'available' && a.targetHospitalId)
                .map((amb) => {
                  const from = projectWith(amb.lat ?? 28.63, amb.lng ?? 77.21, projection);
                  const hosp = snapshot.hospitals.find((h) => h.id === amb.targetHospitalId);
                  if (!hosp) return null;
                  const to = projectWith(hosp.lat ?? 28.63, hosp.lng ?? 77.21, projection);
                  return (
                    <line
                      key={`route-${amb.unitId}`}
                      x1={from.x}
                      y1={from.y}
                      x2={to.x}
                      y2={to.y}
                      stroke={isSat ? '#2dd4bf' : '#0d9488'}
                      strokeWidth="2.5"
                      strokeDasharray="6 4"
                    />
                  );
                })}

              {/* Hospital Nodes with Hover Bed Inspection */}
              {visibleHospitals.map((h) => {
                const pos = projectWith(h.lat ?? 28.63, h.lng ?? 77.21, projection);
                const isSelected = selectedHosp?.id === h.id;
                const isHovered = hoveredHospitalId === h.id;
                const overloaded = h.erLoadPercent >= 85 || h.availableBeds.icu === 0;
                const shortName = h.name
                  .replace(' Hospital', '')
                  .replace(' Medical Center', '')
                  .replace(' Super Speciality', '')
                  .replace(' Multi-Specialty', '');
                const showPermanentLabel =
                  mapScope !== 'north_india' ||
                  regionFilter !== 'all' ||
                  isSelected ||
                  isHovered ||
                  ['h-pgimer', 'h-dmch-ludhiana', 'h-gndh-amritsar', 'h-aiims-bathinda', 'h-sgpgi-lucknow', 'h-bhu-varanasi', 'h-snmc-agra', 'h-medanta-ggn', 'h-ganga-ram'].includes(
                    h.id
                  );

                return (
                  <g
                    key={h.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => setSelectedHospitalId(h.id)}
                    onMouseEnter={() => setHoveredHospitalId(h.id)}
                    onMouseLeave={() => setHoveredHospitalId((cur) => (cur === h.id ? null : cur))}
                    onFocus={() => setHoveredHospitalId(h.id)}
                    onBlur={() => setHoveredHospitalId((cur) => (cur === h.id ? null : cur))}
                    tabIndex={0}
                    role="button"
                    aria-label={`${h.name}, ${h.availableBeds.icu} ICU beds available`}
                    className="cursor-pointer outline-none"
                  >
                    <circle r="15" fill="transparent" />
                    {(isHovered || isSelected) && (
                      <circle
                        r={isHovered ? 13 : 11}
                        fill="none"
                        stroke={overloaded ? '#f43f5e' : '#14b8a6'}
                        strokeWidth="2"
                        strokeOpacity="0.85"
                      />
                    )}
                    <circle
                      r={isSelected || isHovered ? 8.5 : mapScope === 'north_india' ? 6 : 8}
                      fill={overloaded ? '#dc2626' : '#0d9488'}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                    {showPermanentLabel && (
                      <text
                        x="11"
                        y="3.5"
                        fontSize={mapScope === 'north_india' ? '9.5' : '11'}
                        fontWeight="600"
                        fill={isSat ? '#f8fafc' : '#0f172a'}
                        stroke={isSat ? '#020617' : '#ffffff'}
                        strokeWidth={isSat ? '3.5' : '3'}
                        paintOrder="stroke"
                      >
                        {shortName} ({h.availableBeds.icu} ICU)
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Requested Chatbot Location Marker */}
              {callerPinPos && callerPinPos.inBounds && (
                <g transform={`translate(${callerPinPos.x}, ${callerPinPos.y})`}>
                  <circle r="14" fill="#0284c7" fillOpacity="0.22" />
                  <circle r="7" fill="#0284c7" stroke="#ffffff" strokeWidth="2.5" />
                  <text
                    x="12"
                    y="-8"
                    fontSize="11"
                    fontWeight="700"
                    fill={isSat ? '#e0f2fe' : '#0369a1'}
                    stroke={isSat ? '#020617' : '#ffffff'}
                    strokeWidth="3.5"
                    paintOrder="stroke"
                  >
                    {pickupLocation}
                  </text>
                </g>
              )}

              {/* Active SOS Pins */}
              {snapshot.sosRequests
                .filter((s) => s.status !== 'admitted')
                .map((s) => {
                  const pos = projectWith(s.lat, s.lng, projection);
                  if (mapScope !== 'north_india' && !pos.inBounds) return null;
                  return (
                    <g key={s.id} transform={`translate(${pos.x}, ${pos.y})`}>
                      <polygon points="0,-9 8,6 -8,6" fill="#e11d48" stroke="#fff" strokeWidth="1.8" />
                      <text
                        x="10"
                        y="4"
                        fontSize="9.5"
                        fontWeight="700"
                        fill={isSat ? '#fda4af' : '#be123c'}
                        stroke={isSat ? '#020617' : '#ffffff'}
                        strokeWidth="3"
                        paintOrder="stroke"
                      >
                        {s.id}
                      </text>
                    </g>
                  );
                })}

              {/* Ambulance Fleet Markers */}
              {visibleAmbulances.map((a) => {
                const pos = projectWith(a.lat ?? 28.63, a.lng ?? 77.21, projection);
                return (
                  <g key={a.unitId} transform={`translate(${pos.x}, ${pos.y})`}>
                    <rect
                      x="-4.5"
                      y="-4.5"
                      width="9"
                      height="9"
                      rx="2.5"
                      fill={a.status === 'available' ? '#d97706' : '#0284c7'}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Satellite Mode Attribution Strip */}
            {isSat && (
              <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-slate-950/75 text-[10px] text-slate-300 rounded pointer-events-none">
                Satellite Imagery ·{' '}
                {mapScope === 'nearby' && hasChatLocation
                  ? `${pickupLocation} Nearby Grid`
                  : mapScope === 'north_india'
                  ? 'North India 5-Region Grid'
                  : 'Delhi-NCR Sector Grid'}
              </div>
            )}

            {/* Hover Bed Count & Availability Floating Card */}
            {hoveredHosp && hoveredPos && (() => {
              const { avail, total, totalFree, totalCap } = getBedSummary(hoveredHosp);
              const leftPct = (hoveredPos.x / VIEW_W) * 100;
              const topPct = (hoveredPos.y / VIEW_H) * 100;
              const placeLeft = leftPct > 62;
              const placeBelow = topPct < 42;
              const overloaded = hoveredHosp.erLoadPercent >= 85 || avail.icu === 0;

              return (
                <div
                  role="tooltip"
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    transform: `translate(${placeLeft ? 'calc(-100% - 14px)' : '14px'}, ${
                      placeBelow ? '12px' : 'calc(-100% - 12px)'
                    })`,
                  }}
                  className="absolute z-20 w-72 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-lg p-3.5 pointer-events-none text-left"
                >
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {hoveredHosp.name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {hoveredHosp.zone} · {hoveredHosp.distanceKm.toFixed(1)} km ({hoveredHosp.etaMinutes}m)
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-mono tabular-nums font-semibold shrink-0 ${
                        overloaded ? 'text-rose-700' : 'text-teal-700'
                      }`}
                    >
                      ER {hoveredHosp.erLoadPercent}%
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-medium">Total Available Beds</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {totalFree} / {totalCap} open
                    </span>
                  </div>

                  <div className="mt-2 grid grid-cols-5 gap-1.5 text-center">
                    {(
                      [
                        ['ICU', avail.icu, total.icu],
                        ['Trauma', avail.trauma, total.trauma],
                        ['Gen', avail.general, total.general],
                        ['Mat', avail.maternity, total.maternity],
                        ['Ped', avail.pediatric, total.pediatric],
                      ] as const
                    ).map(([label, free, cap]) => (
                      <div
                        key={label}
                        className={`px-1 py-1.5 rounded-lg border ${
                          free === 0
                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                            : 'bg-slate-50 border-slate-200 text-slate-900'
                        }`}
                      >
                        <span className="block text-[10px] text-slate-500">{label}</span>
                        <span className="block text-[11px] font-mono tabular-nums font-semibold">
                          {free}/{cap}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600 font-mono tabular-nums">
                    <span>O2: {hoveredHosp.criticalInventory.oxygenCylinders}</span>
                    <span>Vent: {hoveredHosp.criticalInventory.ventilatorsFree}</span>
                    <span>Blood: {hoveredHosp.criticalInventory.bloodUnitsAvailable}</span>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Right Column: Nearby Hospitals (from Chat), Selected Facility & Crisis Surge Simulator */}
        <div className="lg:col-span-4 space-y-6">
          {/* Closest Hospitals for Requested Chat Location */}
          {hasChatLocation && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">
                  Nearest to {pickupLocation}
                </h3>
                <span className="text-[11px] text-slate-500">Top 5</span>
              </div>
              <div className="divide-y divide-slate-100">
                {nearbyTop5.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setSelectedHospitalId(h.id)}
                    className={`w-full py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                      selectedHosp?.id === h.id ? 'text-teal-800' : 'text-slate-800 hover:text-teal-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{h.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {h.distanceKm.toFixed(1)} km · {h.etaMinutes}m · {h.availableBeds.icu} ICU
                      </p>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-600 shrink-0">
                      ER {h.erLoadPercent}%
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedHosp && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-teal-700" />
                    Selected Facility
                  </span>
                  <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                    {selectedHosp.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedHosp.zone} · {selectedHosp.distanceKm.toFixed(1)} km ({selectedHosp.etaMinutes} min ETA)
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs font-semibold text-slate-800">
                  ER {selectedHosp.erLoadPercent}%
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[11px] text-slate-500 block">ICU</span>
                  <span className="text-sm font-mono tabular-nums font-bold text-slate-900">
                    {selectedHosp.availableBeds.icu}
                  </span>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[11px] text-slate-500 block">Trauma</span>
                  <span className="text-sm font-mono tabular-nums font-bold text-slate-900">
                    {selectedHosp.availableBeds.trauma}
                  </span>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-[11px] text-slate-500 block">Oxygen</span>
                  <span className="text-sm font-mono tabular-nums font-bold text-slate-900">
                    {selectedHosp.criticalInventory.oxygenCylinders}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectHospitalForIntake(selectedHosp.id)}
                className="w-full py-2 px-3 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors"
              >
                Open in Bed Allotment
              </button>
            </div>
          )}

          {/* Crisis Surge Simulator */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Crisis Surge Simulator
            </div>
            <p className="text-xs text-slate-500">
              Simulate regional casualty surges to verify AI bed filtering and hospital portal alerts in real time.
            </p>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                disabled={surgeBusy}
                onClick={() => triggerSurge('building_collapse')}
                className="px-3 py-2 text-xs font-medium text-left text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
              >
                Trigger: Karol Bagh Building Collapse
              </button>
              <button
                type="button"
                disabled={surgeBusy}
                onClick={() => triggerSurge('highway_pileup')}
                className="px-3 py-2 text-xs font-medium text-left text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors"
              >
                Trigger: Ring Road Highway Pileup
              </button>
              <button
                type="button"
                disabled={surgeBusy}
                onClick={() => triggerSurge('yamuna_flood')}
                className="px-3 py-2 text-xs font-medium text-left text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors"
              >
                Trigger: Yamuna Flood Evacuation Surge
              </button>
              <button
                type="button"
                disabled={surgeBusy}
                onClick={resetBaseline}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors mt-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset Demo Baseline State
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Active SOS Requests & Fleet Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2 mb-4">
            <Siren className="w-4 h-4 text-rose-600" />
            Live SOS Requests &amp; Bed Hold Status
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {snapshot.sosRequests.slice(0, 6).map((s) => (
              <div key={s.id} className="py-3 flex items-start justify-between gap-3">
                <div>
                  <span className="font-mono font-semibold text-slate-900">{s.id}</span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="font-medium text-slate-800">{s.location_address}</span>
                  <p className="text-slate-500 mt-0.5">
                    Unit: {s.assigned_unit_id || 'Pending'} · Bed Request:{' '}
                    <span className="font-semibold capitalize">{s.bed_request_status}</span>
                  </p>
                </div>
                <span className="font-mono capitalize text-slate-700 shrink-0">{s.status}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2 mb-4">
            <Ambulance className="w-4 h-4 text-teal-700" />
            Live Ambulance Fleet Telemetry
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {snapshot.ambulances.map((a) => (
              <div key={a.unitId} className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between font-mono">
                  <span className="font-semibold text-slate-900">{a.unitId}</span>
                  <span className="tabular-nums text-slate-600">{a.etaMinutes}m</span>
                </div>
                <p className="text-slate-600 mt-1 truncate">
                  {a.tier} · {a.status.replace(/_/g, ' ')}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
