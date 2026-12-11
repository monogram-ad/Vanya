import {
  Ambulance,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Lock,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import { useState } from 'react';
import { getCategoryLabel } from '../engine/intakeEngine';
import { ComputedCoordinationPlan, IntakeData } from '../types/coordination';

interface IntakeComputationPanelProps {
  intake: IntakeData;
  plan: ComputedCoordinationPlan;
  sosDispatched: boolean;
  heldHospitalId: string | null;
  onSelectHospital: (hospitalId: string) => void;
  onDispatchSos: () => void;
  onHoldBed: (hospitalId: string) => void;
  onToggleFollowUpStep: (stepId: string) => void;
  onUpdateField: (patch: Partial<IntakeData>) => void;
}

export function IntakeComputationPanel({
  intake,
  plan,
  sosDispatched,
  heldHospitalId,
  onSelectHospital,
  onDispatchSos,
  onHoldBed,
  onToggleFollowUpStep,
  onUpdateField,
}: IntakeComputationPanelProps) {
  const [copiedSummary, setCopiedSummary] = useState(false);

  const topHospital =
    plan.matchedHospitals.find((h) => h.id === plan.selectedHospitalId) ??
    plan.matchedHospitals[0];

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(plan.handoffSummary);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const priorityTone =
    plan.priority === 'P1_IMMEDIATE_ALS'
      ? 'text-rose-700 bg-rose-50 border-rose-200'
      : plan.priority === 'P2_URGENT_ALS_BLS'
      ? 'text-amber-800 bg-amber-50 border-amber-200'
      : 'text-teal-800 bg-teal-50 border-teal-200';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col gap-6">
      {/* Computed Dispatch Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Computed Coordination Plan · Intake Readiness{' '}
            <span className="font-mono tabular-nums text-slate-900 font-semibold">
              {plan.readinessPercent}%
            </span>
          </p>
          <h3 className="text-lg font-semibold text-slate-900 mt-1">
            {getCategoryLabel(intake.incidentCategory)}
          </h3>
        </div>

        <div className={`px-3 py-1.5 text-xs font-semibold border rounded-lg whitespace-nowrap ${priorityTone}`}>
          {plan.priorityLabel}
        </div>
      </div>

      {/* AI Final Decision Gate (Holds SOS Dispatch & Crisis Bed Booking until AI verifies acuity) */}
      <div
        className={`p-4 rounded-xl border flex items-start gap-3 ${
          plan.aiGateStatus === 'approved_full_coordination'
            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
            : plan.aiGateStatus === 'approved_transport_only'
            ? 'bg-teal-50/70 border-teal-200 text-teal-950'
            : plan.aiGateStatus === 'held_minor_issue'
            ? 'bg-amber-50/80 border-amber-200 text-amber-950'
            : 'bg-slate-50 border-slate-200 text-slate-900'
        }`}
      >
        <div className="mt-0.5 shrink-0">
          {plan.aiGateStatus === 'approved_full_coordination' ? (
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
          ) : plan.aiGateStatus === 'approved_transport_only' ? (
            <ShieldCheck className="w-4 h-4 text-teal-700" />
          ) : plan.aiGateStatus === 'held_minor_issue' ? (
            <ShieldAlert className="w-4 h-4 text-amber-700" />
          ) : (
            <Lock className="w-4 h-4 text-slate-500" />
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide">
              AI Decision Gate · {plan.aiDecisionTitle}
            </h4>
            <span className="text-[11px] font-mono tabular-nums opacity-80">
              SOS: {plan.allowSosDispatch ? 'Unlocked' : 'On Hold'} · Bed Hold:{' '}
              {plan.allowBedHold ? 'Unlocked' : 'On Hold'}
            </span>
          </div>
          <p className="text-xs mt-1 leading-relaxed opacity-90">{plan.aiDecisionReason}</p>
        </div>
      </div>

      {/* Extracted & Editable Intake Fields */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-sm font-semibold text-slate-900">Captured Intake Details</h4>
          {plan.missingFields.length > 0 && (
            <span className="text-xs text-slate-500 tabular-nums">
              {plan.missingFields.length} remaining
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-slate-500">Pickup Location</span>
            <div className="mt-1 relative">
              <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={intake.locationAddress}
                onChange={(e) => onUpdateField({ locationAddress: e.target.value })}
                placeholder="Waiting for address or landmark..."
                className="w-full pl-8 pr-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 focus:bg-white transition-colors"
              />
            </div>
          </label>

          <label className="block">
            <span className="text-xs text-slate-500">Callback Number</span>
            <div className="mt-1 relative">
              <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={intake.callerPhone}
                onChange={(e) => onUpdateField({ callerPhone: e.target.value })}
                placeholder="Waiting for phone number..."
                className="w-full pl-8 pr-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:border-teal-600 focus:bg-white transition-colors"
              />
            </div>
          </label>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-3 text-xs border-t border-slate-100 pt-3">
          <div>
            <span className="text-slate-500 block">Caller</span>
            <span className="font-medium text-slate-900 mt-0.5 block truncate">
              {intake.callerName || 'Not provided'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Alertness</span>
            <span className="font-medium text-slate-900 mt-0.5 block capitalize">
              {intake.consciousnessStatus === 'unknown'
                ? 'Checking...'
                : intake.consciousnessStatus.replace('_', ' ')}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Breathing</span>
            <span className="font-medium text-slate-900 mt-0.5 block capitalize">
              {intake.breathingStatus === 'unknown'
                ? 'Checking...'
                : intake.breathingStatus.replace('_', ' ')}
            </span>
          </div>
        </div>
      </div>

      {/* Matched Ambulance & Hospital Allocation */}
      <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <Ambulance className="w-4 h-4 text-teal-700" />
                Matched Ambulance
              </span>
              <span className="font-mono tabular-nums">
                {(plan.matchedAmbulance?.distanceKm ?? 2.1).toFixed(1)} km ·{' '}
                {plan.matchedAmbulance?.etaMinutes ?? 6} min ETA
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              {plan.matchedAmbulance?.unitId ?? 'AMB-14'} ·{' '}
              {plan.matchedAmbulance?.tier ?? plan.recommendedAmbulanceTier}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {plan.matchedAmbulance?.equipmentOnboard.slice(0, 3).join(' · ')}
            </p>
          </div>
          <button
            type="button"
            disabled={!plan.allowSosDispatch}
            onClick={onDispatchSos}
            className={`mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              !plan.allowSosDispatch
                ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                : sosDispatched
                ? 'bg-emerald-700 text-white'
                : 'bg-rose-600 text-white hover:bg-rose-700'
            }`}
          >
            {!plan.allowSosDispatch ? (
              <>
                <Lock className="w-3.5 h-3.5" />
                {plan.aiGateStatus === 'held_minor_issue'
                  ? 'SOS Held by AI Gate'
                  : 'SOS Held (Pending AI)'}
              </>
            ) : sosDispatched ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                SOS Dispatched ({plan.matchedAmbulance?.unitId})
              </>
            ) : (
              <>
                <Siren className="w-4 h-4" />
                Confirm &amp; Dispatch SOS
              </>
            )}
          </button>
        </div>

        {topHospital && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <Building2 className="w-4 h-4 text-teal-700" />
                  Best Receiving Hospital
                </span>
                <span className="font-mono tabular-nums">
                  {topHospital.distanceKm.toFixed(1)} km · Match {topHospital.matchScore}%
                </span>
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900 truncate">
                {topHospital.name}
              </p>
              <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
                {topHospital.etaMinutes} min ETA · ER Load {topHospital.erLoadPercent}% · ICU{' '}
                {topHospital.availableBeds.icu} · O2 {topHospital.criticalInventory.oxygenCylinders}
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                disabled={!plan.allowBedHold}
                onClick={() => onHoldBed(topHospital.id)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  !plan.allowBedHold
                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    : heldHospitalId === topHospital.id
                    ? 'bg-teal-600 text-white'
                    : 'bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100'
                }`}
              >
                {!plan.allowBedHold ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    {plan.aiGateStatus === 'held_minor_issue'
                      ? 'Held by AI Gate'
                      : 'Bed Hold Locked'}
                  </>
                ) : heldHospitalId === topHospital.id ? (
                  'Bed Pre-Reserved'
                ) : (
                  'Hold Receiving Bed'
                )}
              </button>
              {plan.matchedHospitals.length > 1 && (
                <select
                  aria-label="Switch receiving hospital"
                  value={topHospital.id}
                  onChange={(e) => onSelectHospital(e.target.value)}
                  className="px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 max-w-[110px] truncate"
                >
                  {plan.matchedHospitals.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} · {h.distanceKm.toFixed(1)} km ({h.matchScore}%)
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Follow-Up Coordination Checklist */}
      <div className="pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h4 className="text-sm font-semibold text-slate-900">Coordinator Follow-Up Steps</h4>
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedSummary ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Handoff Copied
              </>
            ) : (
              <>
                <ClipboardCopy className="w-3.5 h-3.5" />
                Copy Handoff Summary
              </>
            )}
          </button>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {plan.followUpChecklist.map((step) => {
            const done = step.status === 'completed';
            return (
              <div
                key={step.id}
                className="flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0">
                  <p
                    className={`text-sm font-medium ${
                      done ? 'text-slate-500 line-through' : 'text-slate-900'
                    }`}
                  >
                    {step.label}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{step.detail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleFollowUpStep(step.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    done
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {done ? 'Done' : step.actionLabel}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
