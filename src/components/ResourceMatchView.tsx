import { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Search } from 'lucide-react';
import { REGIONAL_AMBULANCES } from '../data/regionalResources';
import {
  getHospitalRegion,
  HOSPITAL_REGIONS,
  HospitalRegion,
} from '../engine/intakeEngine';
import { AmbulanceUnit, ComputedCoordinationPlan } from '../types/coordination';

interface ResourceMatchViewProps {
  plan: ComputedCoordinationPlan;
  liveAmbulances?: AmbulanceUnit[];
  heldHospitalId: string | null;
  pickupLocation?: string;
  onSelectHospital: (hospitalId: string) => void;
  onHoldBed: (hospitalId: string) => void;
}

type FacilityFilter = 'all' | 'low_load' | 'icu_ready' | 'trauma';
type RegionFilter = 'all' | HospitalRegion;

export function ResourceMatchView({
  plan,
  liveAmbulances,
  heldHospitalId,
  pickupLocation,
  onSelectHospital,
  onHoldBed,
}: ResourceMatchViewProps) {
  const fleet = liveAmbulances && liveAmbulances.length > 0 ? liveAmbulances : REGIONAL_AMBULANCES;
  const [filter, setFilter] = useState<FacilityFilter>('all');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [query, setQuery] = useState('');

  const regionCounts = useMemo(() => {
    const counts: Record<RegionFilter, number> = {
      all: plan.matchedHospitals.length,
      Delhi: 0,
      Haryana: 0,
      UP: 0,
      Chandigarh: 0,
      Punjab: 0,
    };
    for (const h of plan.matchedHospitals) {
      counts[getHospitalRegion(h.zone)] += 1;
    }
    return counts;
  }, [plan.matchedHospitals]);

  const filteredHospitals = useMemo(() => {
    return plan.matchedHospitals.filter((hosp) => {
      if (regionFilter !== 'all' && getHospitalRegion(hosp.zone) !== regionFilter) {
        return false;
      }
      if (query.trim()) {
        const q = query.toLowerCase();
        const hit =
          hosp.name.toLowerCase().includes(q) ||
          hosp.zone.toLowerCase().includes(q) ||
          hosp.capabilities.some((c) => c.toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (filter === 'low_load') return hosp.erLoadPercent < 65;
      if (filter === 'icu_ready') return hosp.availableBeds.icu >= 4;
      if (filter === 'trauma') return hosp.availableBeds.trauma >= 3;
      return true;
    });
  }, [plan.matchedHospitals, filter, regionFilter, query]);

  const filteredFleet = useMemo(() => {
    if (regionFilter === 'all') return fleet;
    return fleet.filter((u) => getHospitalRegion(u.zone) === regionFilter);
  }, [fleet, regionFilter]);

  return (
    <div className="space-y-6">
      {/* Top Coordination Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Regional Resource &amp; Capacity Match
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Distances &amp; ETAs computed live from{' '}
              <span className="font-medium text-slate-900">
                {pickupLocation?.trim() ||
                  'Central Delhi baseline (speak any city in Delhi, Haryana, UP, Chandigarh, or Punjab)'}
              </span>{' '}
              across {plan.matchedHospitals.length} major hospitals.
            </p>
          </div>
          <div className="text-right font-mono tabular-nums text-xs text-slate-600">
            <div>{plan.priorityLabel}</div>
            <div className="text-slate-900 font-semibold mt-0.5">
              Recommended Tier: {plan.recommendedAmbulanceTier}
            </div>
          </div>
        </div>

        {/* 4-column Key Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-5">
          <div>
            <span className="text-xs text-slate-500">Matched Ambulance</span>
            <p className="text-lg font-semibold text-slate-900 mt-1 font-mono tabular-nums">
              {plan.matchedAmbulance?.unitId ?? 'AMB-14'} ·{' '}
              {plan.matchedAmbulance?.etaMinutes ?? 6}m
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500">Regional ICU Beds Open</span>
            <p className="text-lg font-semibold text-slate-900 mt-1 font-mono tabular-nums">
              {filteredHospitals.reduce((acc, h) => acc + h.availableBeds.icu, 0)} beds
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500">Available Ventilators</span>
            <p className="text-lg font-semibold text-slate-900 mt-1 font-mono tabular-nums">
              {filteredHospitals.reduce(
                (acc, h) => acc + h.criticalInventory.ventilatorsFree,
                0
              )}{' '}
              units
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500">Blood Bank Stock</span>
            <p className="text-lg font-semibold text-slate-900 mt-1 font-mono tabular-nums">
              {filteredHospitals.reduce(
                (acc, h) => acc + h.criticalInventory.bloodUnitsAvailable,
                0
              )}{' '}
              units
            </p>
          </div>
        </div>
      </div>

      {/* Hospital Bed & Inventory Directory */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        {/* State / UT Region Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pb-4 mb-4 border-b border-slate-100">
          {(
            [
              ['all', `All Regions (${regionCounts.all})`],
              ...HOSPITAL_REGIONS.map((r) => [r, `${r} (${regionCounts[r]})`] as const),
            ] as Array<readonly [RegionFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRegionFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                regionFilter === key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          {/* Segmented Capacity Filter Control */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'All Facilities'],
                ['low_load', 'ER Load < 65%'],
                ['icu_ready', 'ICU Ready (4+)'],
                ['trauma', 'Trauma Capable'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter hospital, city, or capability..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 focus:bg-white"
            />
          </div>
        </div>

        {filteredHospitals.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl">
            <p className="text-sm font-medium text-slate-700">
              No facilities match your current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setRegionFilter('all');
                setQuery('');
              }}
              className="mt-3 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              Reset Facility Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 pr-4">Hospital &amp; Capabilities</th>
                  <th className="py-3 px-3 text-right">Match</th>
                  <th className="py-3 px-3 text-right">Distance</th>
                  <th className="py-3 px-3 text-right">ETA</th>
                  <th className="py-3 px-3 text-right">ER Load</th>
                  <th className="py-3 px-3 text-right">ICU / Trauma</th>
                  <th className="py-3 px-3 text-right">O2 / Vent</th>
                  <th className="py-3 pl-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredHospitals.map((hosp) => {
                  const isSelected = plan.selectedHospitalId === hosp.id;
                  const isHeld = heldHospitalId === hosp.id;
                  return (
                    <tr
                      key={hosp.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-teal-50/50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3.5 pr-4">
                        <div className="font-semibold text-slate-900">{hosp.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {hosp.zone} · {hosp.capabilities.slice(0, 3).join(' · ')}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-teal-800">
                        {hosp.matchScore}%
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                        {hosp.distanceKm.toFixed(1)} km
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {hosp.etaMinutes} min
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-mono tabular-nums font-medium ${
                          hosp.erLoadPercent >= 75
                            ? 'text-rose-700'
                            : hosp.erLoadPercent >= 60
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {hosp.erLoadPercent}%
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {hosp.availableBeds.icu} / {hosp.availableBeds.trauma}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {hosp.criticalInventory.oxygenCylinders} / {hosp.criticalInventory.ventilatorsFree}
                      </td>
                      <td className="py-3.5 pl-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectHospital(hosp.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {isSelected ? 'Target' : 'Select'}
                          </button>
                          <button
                            type="button"
                            disabled={!plan.allowBedHold && !isHeld}
                            onClick={() => onHoldBed(hosp.id)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                              isHeld
                                ? 'bg-teal-700 text-white'
                                : !plan.allowBedHold
                                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                : 'border border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {isHeld ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : !plan.allowBedHold ? (
                              <Lock className="w-3 h-3" />
                            ) : null}
                            {isHeld ? 'Held' : !plan.allowBedHold ? 'AI Held' : 'Hold Bed'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Ambulance Fleet Status Table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-4">
          Active Regional Ambulance Fleet ({filteredFleet.length} units)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {filteredFleet.map((unit) => {
            const isMatched = plan.matchedAmbulance?.unitId === unit.unitId;
            return (
              <div
                key={unit.unitId}
                className={`p-4 rounded-xl border ${
                  isMatched
                    ? 'border-teal-600 bg-teal-50/40'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-900">{unit.unitId}</span>
                  <span className="font-mono tabular-nums text-slate-600">
                    {unit.etaMinutes} min · {unit.distanceKm} km
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-medium text-slate-900">
                  {unit.tier.replace('_', ' ')} · {unit.zone}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {unit.equipmentOnboard.join(' · ')}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
