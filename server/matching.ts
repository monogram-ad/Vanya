import { db } from './db.ts';

export interface DbHospitalRow {
  id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  er_load: number;
  er_capacity: number;
  icu_free: number;
  icu_total: number;
  trauma_free: number;
  trauma_total: number;
  general_free: number;
  general_total: number;
  maternity_free: number;
  maternity_total: number;
  pediatric_free: number;
  pediatric_total: number;
  oxygen_cylinders: number;
  ventilators_free: number;
  blood_units_json: string;
  capabilities_json: string;
  updated_at: string;
}

export interface DbAmbulanceRow {
  unit_id: string;
  tier: 'ALS' | 'BLS' | 'ICU_MOBILE' | 'MATERNAL_NEONATAL';
  zone: string;
  lat: number;
  lng: number;
  status: 'available' | 'dispatched' | 'en_route_hospital' | 'at_hospital';
  assigned_sos_id: string | null;
  target_hospital_id: string | null;
  eta_minutes: number;
  equipment_json: string;
}

const REGIONAL_LOCALITIES: Array<{ keywords: string[]; lat: number; lng: number }> = [
  // Delhi
  { keywords: ['karol bagh', 'patel nagar', 'rajendra place', 'rajinder nagar', 'pusa road', 'blk'], lat: 28.6512, lng: 77.1905 },
  { keywords: ['connaught', 'cp', 'janpath', 'mandi house', 'rml', 'paharganj'], lat: 28.6315, lng: 77.2167 },
  { keywords: ['aiims', 'safdarjung', 'south ex', 'hauz khas', 'green park', 'ansari nagar', 'lajpat nagar'], lat: 28.5672, lng: 77.2100 },
  { keywords: ['saket', 'malviya nagar', 'mehrauli', 'chhatarpur', 'vasant kunj'], lat: 28.5276, lng: 77.2119 },
  { keywords: ['sarita vihar', 'apollo', 'okhla', 'jasola', 'kalkaji', 'govindpuri'], lat: 28.5409, lng: 77.2834 },
  { keywords: ['old delhi', 'delhi gate', 'chandni chowk', 'ito', 'lnjp', 'kashmere gate'], lat: 28.6383, lng: 77.2392 },
  { keywords: ['model town', 'rohini', 'pitampura', 'civil lines delhi', 'kamla nagar', 'shalimar bagh'], lat: 28.7024, lng: 77.1932 },
  { keywords: ['dwarka', 'uttam nagar', 'janakpuri', 'palam', 'vikaspuri'], lat: 28.5921, lng: 77.0460 },
  { keywords: ['rajouri garden', 'punjabi bagh', 'tilak nagar', 'paschim vihar'], lat: 28.6422, lng: 77.1160 },
  { keywords: ['mayur vihar', 'laxmi nagar', 'preet vihar', 'anand vihar', 'east delhi'], lat: 28.6250, lng: 77.2950 },

  // Haryana
  { keywords: ['gurugram', 'gurgaon', 'cyber city', 'dlf', 'sohna road', 'manesar', 'medanta', 'artemis'], lat: 28.4595, lng: 77.0266 },
  { keywords: ['faridabad', 'ballabgarh', 'nit faridabad', 'neharpar'], lat: 28.4089, lng: 77.3178 },
  { keywords: ['rohtak', 'pgims rohtak', 'bahadurgarh', 'jhajjar'], lat: 28.8955, lng: 76.6066 },
  { keywords: ['karnal', 'panipat', 'kurukshetra', 'sonipat', 'sonepat'], lat: 29.6857, lng: 76.9905 },
  { keywords: ['panchkula', 'ambala', 'pinjore', 'kalka'], lat: 30.6942, lng: 76.8606 },
  { keywords: ['hisar', 'bhiwani', 'sirsa', 'rewari', 'haryana'], lat: 29.1492, lng: 75.7217 },

  // Uttar Pradesh (UP)
  { keywords: ['greater noida', 'noida', 'sector 62', 'sector 18 noida', 'sector 128'], lat: 28.5700, lng: 77.3500 },
  { keywords: ['ghaziabad', 'indirapuram', 'kaushambi', 'vaishali', 'raj nagar'], lat: 28.6692, lng: 77.4538 },
  { keywords: ['meerut', 'modinagar', 'hapur', 'muzaffarnagar', 'saharanpur'], lat: 28.9845, lng: 77.7064 },
  { keywords: ['agra', 'mathura', 'vrindavan', 'aligarh', 'firozabad'], lat: 27.1767, lng: 78.0081 },
  { keywords: ['lucknow', 'gomti nagar', 'hazratganj', 'alambagh', 'sgpgi', 'kgmu', 'kanpur', 'ayodhya'], lat: 26.8467, lng: 80.9462 },
  { keywords: ['varanasi', 'banaras', 'benaras', 'kashi', 'bhu', 'prayagraj', 'allahabad', 'gorakhpur'], lat: 25.3176, lng: 82.9739 },
  { keywords: ['uttar pradesh', ' up '], lat: 26.8467, lng: 80.9462 },

  // Chandigarh
  { keywords: ['chandigarh', 'pgimer', 'sector 17', 'sector 32', 'sector 16', 'sector 22', 'sector 35', 'manimajra', 'tricity'], lat: 30.7333, lng: 76.7794 },

  // Punjab
  { keywords: ['mohali', 'kharar', 'zirakpur', 'derabassi', 'phase 8 mohali'], lat: 30.7046, lng: 76.7179 },
  { keywords: ['ludhiana', 'dmch', 'cmc ludhiana', 'sarabha nagar', 'ferozepur road', 'khanna'], lat: 30.9010, lng: 75.8573 },
  { keywords: ['amritsar', 'golden temple', 'majitha road', 'ranjit avenue', 'tarn taran', 'pathankot', 'gurdaspur'], lat: 31.6340, lng: 74.8723 },
  { keywords: ['jalandhar', 'phagwara', 'kapurthala', 'hoshiarpur', 'moga'], lat: 31.3260, lng: 75.5762 },
  { keywords: ['patiala', 'rajindra', 'sangrur', 'rajpura', 'nabha'], lat: 30.3398, lng: 76.3869 },
  { keywords: ['bathinda', 'bhatinda', 'mansa', 'muktsar', 'faridkot', 'firozpur', 'abohar'], lat: 30.2110, lng: 74.9455 },
  { keywords: ['punjab'], lat: 30.9010, lng: 75.8573 },

  // Fallback Delhi
  { keywords: ['new delhi', 'delhi', 'ncr'], lat: 28.6315, lng: 77.2090 },
];

export function geocodeDelhiLocation(address: string): { lat: number; lng: number } {
  const padded = ` ${address.toLowerCase()} `;
  for (const loc of REGIONAL_LOCALITIES) {
    if (loc.keywords.some((k) => padded.includes(k))) {
      return { lat: loc.lat, lng: loc.lng };
    }
  }
  return { lat: 28.6315, lng: 77.2090 };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateTravelMinutes(distanceKm: number): number {
  if (distanceKm <= 25) {
    return Math.max(4, Math.round((distanceKm / 28) * 60));
  }
  return Math.max(30, Math.round(54 + ((distanceKm - 25) / 55) * 60));
}

function scoreDistanceProximity(distanceKm: number): number {
  if (distanceKm <= 5) return 100 - distanceKm * 3;
  if (distanceKm <= 25) return 85 - (distanceKm - 5) * 1.75;
  if (distanceKm <= 80) return 50 - (distanceKm - 25) * 0.7;
  return Math.max(0, 10 - (distanceKm - 80) * 0.05);
}

export function serializeHospital(row: DbHospitalRow, refLat = 28.6315, refLng = 77.2090) {
  const erLoadPercent = Math.min(100, Math.round((row.er_load / Math.max(1, row.er_capacity)) * 100));
  const distanceKm = Number(haversineKm(refLat, refLng, row.lat, row.lng).toFixed(1));
  const etaMinutes = estimateTravelMinutes(distanceKm);
  return {
    id: row.id,
    name: row.name,
    zone: row.zone,
    lat: row.lat,
    lng: row.lng,
    distanceKm,
    etaMinutes,
    erLoad: row.er_load,
    erCapacity: row.er_capacity,
    erLoadPercent,
    availableBeds: {
      icu: row.icu_free,
      trauma: row.trauma_free,
      general: row.general_free,
      maternity: row.maternity_free,
      pediatric: row.pediatric_free,
    },
    totalBeds: {
      icu: row.icu_total,
      trauma: row.trauma_total,
      general: row.general_total,
      maternity: row.maternity_total,
      pediatric: row.pediatric_total,
    },
    criticalInventory: {
      oxygenCylinders: row.oxygen_cylinders,
      ventilatorsFree: row.ventilators_free,
      bloodUnitsByGroup: JSON.parse(row.blood_units_json) as Record<string, number>,
      bloodUnitsAvailable: Object.values(JSON.parse(row.blood_units_json) as Record<string, number>).reduce(
        (a, b) => a + b,
        0
      ),
    },
    capabilities: JSON.parse(row.capabilities_json) as string[],
    updatedAt: row.updated_at,
  };
}

export function serializeAmbulance(row: DbAmbulanceRow, refLat = 28.6315, refLng = 77.2090) {
  const distanceKm = Number(haversineKm(refLat, refLng, row.lat, row.lng).toFixed(1));
  const computedEta =
    row.status === 'available'
      ? Math.max(3, estimateTravelMinutes(distanceKm))
      : row.eta_minutes;
  return {
    unitId: row.unit_id,
    tier: row.tier,
    zone: row.zone,
    lat: row.lat,
    lng: row.lng,
    distanceKm,
    etaMinutes: computedEta,
    status: row.status,
    assignedSosId: row.assigned_sos_id,
    targetHospitalId: row.target_hospital_id,
    equipmentOnboard: JSON.parse(row.equipment_json) as string[],
  };
}

export function matchHospitalsAndAmbulance(params: {
  locationAddress: string;
  incidentCategory: string;
  priority: string;
  equipmentNeeds: string[];
}) {
  const coords = geocodeDelhiLocation(params.locationAddress);
  const hospRows = db.prepare(`SELECT * FROM hospitals`).all() as DbHospitalRow[];
  const ambRows = db.prepare(`SELECT * FROM ambulances`).all() as DbAmbulanceRow[];

  const needIcu =
    params.equipmentNeeds.includes('ICU Bed') || params.priority === 'P1_IMMEDIATE_ALS';
  const needTrauma =
    params.incidentCategory === 'trauma_injury' || params.equipmentNeeds.includes('Trauma Bay');
  const needMaternity = params.incidentCategory === 'maternal_transfer';
  const needVent =
    params.equipmentNeeds.includes('Ventilator') ||
    params.equipmentNeeds.includes('Oxygen Support');

  const scoredHospitals = hospRows.map((row) => {
    const base = serializeHospital(row, coords.lat, coords.lng);
    const distanceKm = base.distanceKm;
    const etaMinutes = base.etaMinutes;

    const sEta = scoreDistanceProximity(distanceKm);
    const relevantBeds = needTrauma
      ? row.trauma_free / Math.max(1, row.trauma_total)
      : needMaternity
      ? row.maternity_free / Math.max(1, row.maternity_total)
      : row.icu_free / Math.max(1, row.icu_total);
    const sBeds = Math.min(100, Math.round(relevantBeds * 100));
    const sEr = Math.max(0, Math.round((1 - row.er_load / Math.max(1, row.er_capacity)) * 100));

    const capsLower = base.capabilities.join(' ').toLowerCase();
    let sSpecialty = 65;
    if (needTrauma && capsLower.includes('trauma')) sSpecialty = 100;
    else if (needMaternity && capsLower.includes('obstetric')) sSpecialty = 100;
    else if (params.incidentCategory === 'cardiac_transport' && capsLower.includes('cardiac'))
      sSpecialty = 100;
    else if (params.incidentCategory === 'respiratory_support' && capsLower.includes('respiratory'))
      sSpecialty = 100;

    const sStock = Math.min(
      100,
      Math.round(
        ((row.oxygen_cylinders / 50) * 0.5 + (row.ventilators_free / 6) * 0.5) * 100
      )
    );

    const saturated = row.er_load >= row.er_capacity;
    const zeroRequiredBeds =
      (needIcu && row.icu_free === 0) ||
      (needTrauma && row.trauma_free === 0) ||
      (needMaternity && row.maternity_free === 0);

    const excludedReason = saturated
      ? 'ER at 100% saturation'
      : zeroRequiredBeds
      ? '0 required specialty beds free'
      : null;

    const rawScore =
      0.50 * sEta + 0.18 * sBeds + 0.14 * sEr + 0.10 * sSpecialty + 0.08 * sStock;

    let matchScore = excludedReason ? Math.min(25, Math.round(rawScore * 0.35)) : Math.round(rawScore);
    if (distanceKm > 150) matchScore = Math.min(matchScore, 18);
    else if (distanceKm > 80) matchScore = Math.min(matchScore, 35);

    const matchReasons = [
      `${distanceKm} km (${etaMinutes} min ETA)`,
      `ER Load ${base.erLoadPercent}%`,
      `${row.icu_free} ICU · ${row.trauma_free} Trauma free`,
    ];
    if (excludedReason) matchReasons.unshift(`Excluded: ${excludedReason}`);

    return {
      ...base,
      distanceKm,
      etaMinutes,
      matchScore,
      excludedReason,
      scoreBreakdown: {
        eta: Math.round(sEta),
        beds: sBeds,
        erLoad: sEr,
        specialty: sSpecialty,
        stock: sStock,
      },
      matchReasons,
    };
  });

  scoredHospitals.sort((a, b) => b.matchScore - a.matchScore || a.distanceKm - b.distanceKm);

  const recommendedTier =
    params.incidentCategory === 'maternal_transfer'
      ? 'MATERNAL_NEONATAL'
      : needVent || params.incidentCategory === 'interfacility_transfer'
      ? 'ICU_MOBILE'
      : params.priority === 'P1_IMMEDIATE_ALS'
      ? 'ALS'
      : 'BLS';

  const serializedAmbs = ambRows.map((a) => serializeAmbulance(a, coords.lat, coords.lng));
  const availableAmbs = serializedAmbs.filter((a) => a.status === 'available');
  const pool = availableAmbs.length > 0 ? availableAmbs : serializedAmbs;

  // Prefer nearest ambulance in the same locality first; only pick a tier-matched unit if within 6 km of nearest (max 15 km)
  const sortedByDist = [...pool].sort((a, b) => a.distanceKm - b.distanceKm);
  const nearestDist = sortedByDist[0]?.distanceKm ?? 0;
  const nearbyTierMatch = sortedByDist.find(
    (a) => a.tier === recommendedTier && a.distanceKm <= Math.min(15, nearestDist + 6)
  );
  const matchedAmbulance = nearbyTierMatch ?? sortedByDist[0] ?? null;

  return {
    coords,
    recommendedTier,
    matchedAmbulance,
    matchedHospitals: scoredHospitals,
  };
}
