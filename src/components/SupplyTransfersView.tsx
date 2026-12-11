import { ArrowRightLeft, PackageCheck, ShieldAlert } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { RegionalSnapshot } from '../types/coordination';

interface SupplyTransfersViewProps {
  snapshot: RegionalSnapshot | null;
}

interface SupplyGap {
  item: string;
  deficitHospitalId: string;
  deficitHospitalName: string;
  deficitValue: number;
  donorHospitalId: string;
  donorHospitalName: string;
  donorValue: number;
  recommendedQty: number;
}

export function SupplyTransfersView({ snapshot }: SupplyTransfersViewProps) {
  const [gaps, setGaps] = useState<SupplyGap[]>([]);
  const [scanning, setScanning] = useState(false);

  // Patient transfer form state
  const [patientRef, setPatientRef] = useState('PT-409');
  const [fromHospitalId, setFromHospitalId] = useState('hosp-northern-er');
  const [toHospitalId, setToHospitalId] = useState('hosp-gangaram');
  const [bedType, setBedType] = useState('icu');
  const [urgency, setUrgency] = useState('urgent');
  const [authorisedBy, setAuthorisedBy] = useState('');
  const [transferError, setTransferError] = useState<string | null>(null);
  const [transferSuccess, setTransferSuccess] = useState<string | null>(null);

  const scanGaps = async () => {
    setScanning(true);
    try {
      const resp = await fetch('/api/supplies/scan');
      if (resp.ok) {
        const data = await resp.json();
        setGaps(data.gaps || []);
      }
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    scanGaps();
  }, [snapshot?.timestamp]);

  const handleReallocate = async (gap: SupplyGap) => {
    await fetch('/api/supplies/reallocate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromHospitalId: gap.donorHospitalId,
        toHospitalId: gap.deficitHospitalId,
        item: gap.item,
        quantity: gap.recommendedQty,
      }),
    });
    await scanGaps();
  };

  const handleCreateTransfer = async (e: FormEvent) => {
    e.preventDefault();
    setTransferError(null);
    setTransferSuccess(null);

    const resp = await fetch('/api/transfers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientRef,
        fromHospitalId,
        toHospitalId,
        bedType,
        urgency,
        authorisedBy,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setTransferError(data.error || 'Transfer submission failed.');
      return;
    }
    setTransferSuccess(`Transfer ${data.id} logged and receiving bed allocated.`);
    setAuthorisedBy('');
  };

  const hospitals = snapshot?.hospitals ?? [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Automated Supply Reallocation */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900 inline-flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-teal-700" />
              Critical Supply Gap Scanner
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Matches deficit hospitals with surplus regional donors for oxygen &amp; ventilators.
            </p>
          </div>
          <button
            type="button"
            onClick={scanGaps}
            disabled={scanning}
            className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors"
          >
            {scanning ? 'Scanning...' : 'Scan Supply Gaps'}
          </button>
        </div>

        {gaps.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            All regional hospital oxygen and ventilator buffers are above critical thresholds.
          </p>
        ) : (
          <div className="space-y-3">
            {gaps.map((g, idx) => (
              <div
                key={`${g.deficitHospitalId}-${g.item}-${idx}`}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {g.item}: {g.deficitHospitalName} ({g.deficitValue} left)
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Surplus Donor: {g.donorHospitalName} ({g.donorValue} available) · Move{' '}
                    <span className="font-mono font-semibold">{g.recommendedQty}</span> units
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleReallocate(g)}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  Approve Transfer
                </button>
              </div>
            ))}
          </div>
        )}

        {snapshot && snapshot.supplyTransfers.length > 0 && (
          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Recent Supply Transfers</h3>
            <div className="space-y-1.5 text-xs text-slate-600">
              {snapshot.supplyTransfers.slice(0, 5).map((st) => (
                <div key={st.id} className="flex justify-between">
                  <span>
                    {st.id}: {st.quantity} {st.item_name} → {st.to_hospital_id}
                  </span>
                  <span className="font-mono text-teal-700">{st.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right: Clinician-Authorized Inter-Hospital Patient Transfers */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900 inline-flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-teal-700" />
            Clinician-Authorized Patient Transfer
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Mandates certified clinician authorization before reallocating a receiving hospital bed.
          </p>
        </div>

        <form onSubmit={handleCreateTransfer} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-slate-600">Patient Reference ID</span>
              <input
                type="text"
                value={patientRef}
                onChange={(e) => setPatientRef(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-600">Bed Type &amp; Urgency</span>
              <div className="mt-1 flex gap-2">
                <select
                  value={bedType}
                  onChange={(e) => setBedType(e.target.value)}
                  className="flex-1 px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="icu">ICU</option>
                  <option value="trauma">Trauma</option>
                  <option value="general">General</option>
                </select>
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value)}
                  className="flex-1 px-2.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="urgent">Urgent</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-slate-600">Origin Hospital</span>
              <select
                value={fromHospitalId}
                onChange={(e) => setFromHospitalId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-600">Receiving Hospital</span>
              <select
                value={toHospitalId}
                onChange={(e) => setToHospitalId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.availableBeds.icu} ICU)
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-slate-700">
              Authorising Clinician Name &amp; Registration (Mandatory)
            </span>
            <input
              type="text"
              value={authorisedBy}
              onChange={(e) => setAuthorisedBy(e.target.value)}
              placeholder="e.g. Dr. R. Kapoor (DMC-48219)"
              className="mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 focus:bg-white"
            />
          </label>

          {transferError && (
            <div className="flex items-center gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{transferError}</span>
            </div>
          )}

          {transferSuccess && (
            <p className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
              {transferSuccess}
            </p>
          )}

          <button
            type="submit"
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition-colors"
          >
            Authorize &amp; Log Patient Transfer
          </button>
        </form>

        {snapshot && snapshot.transfers.length > 0 && (
          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Authorized Transfers</h3>
            <div className="space-y-1.5 text-xs text-slate-600">
              {snapshot.transfers.slice(0, 5).map((t) => (
                <div key={t.id} className="flex justify-between gap-2">
                  <span className="truncate">
                    {t.id} ({t.patient_ref}) · {t.authorised_by}
                  </span>
                  <span className="font-mono text-teal-700 shrink-0">{t.bed_type.toUpperCase()}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
