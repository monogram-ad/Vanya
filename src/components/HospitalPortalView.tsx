import {
  Activity,
  BedDouble,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  LogOut,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  getHospitalRegion,
  HOSPITAL_REGIONS,
  HospitalRegion,
} from '../engine/intakeEngine';
import {
  HospitalFacility,
  HospitalStaffSession,
  RegionalSnapshot,
  SocialWorkerApplication,
} from '../types/coordination';

interface HospitalPortalViewProps {
  snapshot: RegionalSnapshot | null;
}

interface DirectoryAccount {
  username: string;
  display_name: string;
  hospital_id: string;
  hospital_name: string;
  zone: string;
}

type HospitalTab = 'beds' | 'requests' | 'social_workers';
type WardKey = 'icu' | 'trauma' | 'general' | 'maternity' | 'pediatric';

const WARD_LABELS: Array<{ key: WardKey; label: string; fieldKey: string; defaultMax: number }> = [
  { key: 'icu', label: 'ICU Beds', fieldKey: 'icuFree', defaultMax: 30 },
  { key: 'trauma', label: 'Trauma Bays', fieldKey: 'traumaFree', defaultMax: 20 },
  { key: 'general', label: 'General Beds', fieldKey: 'generalFree', defaultMax: 80 },
  { key: 'maternity', label: 'Maternity Beds', fieldKey: 'maternityFree', defaultMax: 20 },
  { key: 'pediatric', label: 'Pediatric Beds', fieldKey: 'pediatricFree', defaultMax: 20 },
];

export function HospitalPortalView({ snapshot }: HospitalPortalViewProps) {
  const [staff, setStaff] = useState<HospitalStaffSession | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [username, setUsername] = useState('gangaram');
  const [password, setPassword] = useState('vision2026');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [directory, setDirectory] = useState<DirectoryAccount[]>([]);
  const [dirRegion, setDirRegion] = useState<'all' | HospitalRegion>('all');
  const [dirSearch, setDirSearch] = useState('');

  const [activeTab, setActiveTab] = useState<HospitalTab>('beds');
  const [selectedWard, setSelectedWard] = useState<WardKey>('icu');
  const [addAmount, setAddAmount] = useState<number>(1);
  const [showStockControls, setShowStockControls] = useState(false);

  const [savingCapacity, setSavingCapacity] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [socialApplications, setSocialApplications] = useState<SocialWorkerApplication[]>([]);
  const [verifyingUserId, setVerifyingUserId] = useState<string | null>(null);

  const fetchSocialApplications = useCallback(async () => {
    try {
      const resp = await fetch('/api/hospitals/social-workers');
      if (resp.ok) {
        const data = (await resp.json()) as { applications?: SocialWorkerApplication[] };
        if (Array.isArray(data.applications)) {
          setSocialApplications(data.applications);
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/hospitals/me').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/hospitals/directory').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([meData, dirData]) => {
        if (!active) return;
        if (meData?.authenticated && meData.staff) {
          setStaff(meData.staff);
        }
        if (dirData?.accounts) {
          setDirectory(dirData.accounts);
        }
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load & sync social worker applications for authenticated hospital staff only
  useEffect(() => {
    if (!staff) {
      setSocialApplications([]);
      return;
    }
    void fetchSocialApplications();
  }, [staff, snapshot?.timestamp, fetchSocialApplications]);

  const myHospital: HospitalFacility | undefined = useMemo(() => {
    if (!staff || !snapshot) return undefined;
    return snapshot.hospitals.find((h) => h.id === staff.hospitalId);
  }, [staff, snapshot]);

  const hospitalRequests = useMemo(() => {
    if (!staff || !snapshot) return [];
    return snapshot.sosRequests.filter(
      (s) => s.target_hospital_id === staff.hospitalId || !s.target_hospital_id
    );
  }, [staff, snapshot]);

  const pendingApplications = useMemo(
    () => socialApplications.filter((a) => a.socialStatus === 'pending'),
    [socialApplications]
  );

  const reviewedApplications = useMemo(
    () => socialApplications.filter((a) => a.socialStatus !== 'pending'),
    [socialApplications]
  );

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingAuth(true);
    try {
      const resp = await fetch('/api/hospitals/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAuthError(data.error || 'Login failed.');
        return;
      }
      setStaff(data.staff);
    } catch {
      setAuthError('Network error connecting to hospital authentication service.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/hospitals/logout', { method: 'POST' });
    setStaff(null);
    setSocialApplications([]);
  };

  const patchHospitalCapacity = async (payload: Record<string, number>, noticeText: string) => {
    if (!staff) return;
    setSavingCapacity(true);
    setSaveNotice(null);
    try {
      const resp = await fetch(`/api/hospitals/${staff.hospitalId}/capacity`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (resp.ok) {
        setSaveNotice(noticeText);
        window.setTimeout(() => setSaveNotice(null), 3000);
      }
    } finally {
      setSavingCapacity(false);
    }
  };

  const adjustWardVacancy = (ward: WardKey, delta: number) => {
    if (!myHospital) return;
    const wardMeta = WARD_LABELS.find((w) => w.key === ward)!;
    const current = myHospital.availableBeds[ward];
    const maxCap = myHospital.totalBeds?.[ward] ?? wardMeta.defaultMax;
    const nextVal = Math.max(0, Math.min(maxCap, current + delta));
    void patchHospitalCapacity(
      { [wardMeta.fieldKey]: nextVal },
      `${wardMeta.label} updated to ${nextVal} free (${nextVal}/${maxCap}).`
    );
  };

  const handleQuickAddForm = (e: FormEvent) => {
    e.preventDefault();
    adjustWardVacancy(selectedWard, addAmount);
  };

  const handleRespondToRequest = async (
    sosId: string,
    decision: 'approve_hold' | 'allocate_bed' | 'decline'
  ) => {
    if (!staff) return;
    await fetch(`/api/hospitals/${staff.hospitalId}/requests/${sosId}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    });
  };

  const handleVerifySocialWorker = async (userId: string, decision: 'verify' | 'reject') => {
    setVerifyingUserId(userId);
    try {
      const resp = await fetch(`/api/hospitals/social-workers/${userId}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      if (resp.ok) {
        await fetchSocialApplications();
      }
    } finally {
      setVerifyingUserId(null);
    }
  };

  if (checkingAuth) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
        Checking hospital staff session...
      </div>
    );
  }

  if (!staff) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-2.5 text-teal-700 mb-2">
            <KeyRound className="w-5 h-5" />
            <span className="text-xs font-semibold tracking-wide">
              Hospital Portal · /hospitals
            </span>
          </div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            Hospital Staff Sign In
          </h1>
          <p className="text-sm text-slate-600 mt-1.5">
            Update bed vacancies in one click, manage incoming bed holds, and verify social worker accounts.
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Hospital Username</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder="e.g. gangaram"
                className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600 focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="Enter staff password"
                className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600 focus:bg-white"
              />
            </label>

            {authError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={submittingAuth}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-xl transition-colors"
            >
              {submittingAuth ? 'Signing In...' : 'Sign In to Hospital Dashboard'}
            </button>
          </form>
        </div>

        {/* Quick Reference Directory */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              Registered Hospital Staff Accounts (Delhi · Haryana · UP · Chandigarh · Punjab)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any hospital below to prefill credentials (default password:{' '}
              <code className="font-mono text-slate-800">vision2026</code>).
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(['all', ...HOSPITAL_REGIONS] as const).map((region) => (
                  <button
                    key={region}
                    type="button"
                    onClick={() => setDirRegion(region)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                      dirRegion === region
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {region === 'all' ? `All (${directory.length})` : region}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  placeholder="Search hospital or city..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 focus:bg-white"
                />
              </div>
            </div>
          </div>

          <div className="mt-3 divide-y divide-slate-100 max-h-[460px] overflow-y-auto pr-1">
            {directory
              .filter((acct) => {
                if (dirRegion !== 'all' && getHospitalRegion(acct.zone) !== dirRegion) {
                  return false;
                }
                if (dirSearch.trim()) {
                  const q = dirSearch.toLowerCase();
                  return (
                    acct.hospital_name.toLowerCase().includes(q) ||
                    acct.zone.toLowerCase().includes(q) ||
                    acct.username.toLowerCase().includes(q)
                  );
                }
                return true;
              })
              .map((acct) => (
                <div
                  key={acct.username}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{acct.hospital_name}</p>
                    <p className="text-xs text-slate-500">
                      {acct.zone} · Username:{' '}
                      <span className="font-mono text-slate-800">{acct.username}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUsername(acct.username);
                      setPassword('vision2026');
                      setAuthError(null);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Use Account
                  </button>
                </div>
              ))}
          </div>
        </div>
      </div>
    );
  }

  const pendingReqCount = hospitalRequests.filter(
    (r) => r.bed_request_status === 'pending'
  ).length;

  return (
    <div className="space-y-5">
      {/* Simplified Hospital Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-teal-700 font-medium">
            Hospital Desk · {staff.displayName}
          </p>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 mt-0.5">
            {myHospital?.name || staff.hospitalName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">{myHospital?.zone}</p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      {/* 4 Key Snapshot Numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <span className="text-xs text-slate-500">ICU Beds Open</span>
          <p className="text-2xl font-display font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {myHospital?.availableBeds.icu ?? 0}{' '}
            <span className="text-sm font-normal text-slate-400">
              / {myHospital?.totalBeds?.icu ?? 20}
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <span className="text-xs text-slate-500">Trauma / General Open</span>
          <p className="text-2xl font-display font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {myHospital?.availableBeds.trauma ?? 0} / {myHospital?.availableBeds.general ?? 0}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <span className="text-xs text-slate-500">Pending Bed Requests</span>
          <p className="text-2xl font-display font-bold text-rose-600 mt-1 font-mono tabular-nums">
            {pendingReqCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <span className="text-xs text-slate-500">Social Worker Approvals</span>
          <p className="text-2xl font-display font-bold text-teal-700 mt-1 font-mono tabular-nums">
            {pendingApplications.length} open
          </p>
        </div>
      </div>

      {/* Clean Focused Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('beds')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-colors ${
            activeTab === 'beds'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <BedDouble className="w-4 h-4" />
          Add Bed Vacancy
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-colors ${
            activeTab === 'requests'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Activity className="w-4 h-4" />
          Bed Requests ({hospitalRequests.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('social_workers')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-colors ${
            activeTab === 'social_workers'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          Social Worker Verification ({pendingApplications.length} open)
        </button>
      </div>

      {saveNotice && (
        <div className="text-xs font-medium text-teal-900 bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5">
          {saveNotice}
        </div>
      )}

      {/* TAB 1: SIMPLE BED VACANCY CONTROLS */}
      {activeTab === 'beds' && myHospital && (
        <div className="space-y-5">
          {/* Quick 1-Click Add Bed Vacancy Bar */}
          <form
            onSubmit={handleQuickAddForm}
            className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-end gap-4"
          >
            <label className="block flex-1 min-w-[180px]">
              <span className="text-xs font-medium text-slate-600">Select Ward</span>
              <select
                value={selectedWard}
                onChange={(e) => setSelectedWard(e.target.value as WardKey)}
                className="mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
              >
                {WARD_LABELS.map((w) => (
                  <option key={w.key} value={w.key}>
                    {w.label} (Currently {myHospital.availableBeds[w.key]} free)
                  </option>
                ))}
              </select>
            </label>

            <label className="block w-36">
              <span className="text-xs font-medium text-slate-600">Beds Vacated</span>
              <input
                type="number"
                min={1}
                max={20}
                value={addAmount}
                onChange={(e) => setAddAmount(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
              />
            </label>

            <button
              type="submit"
              disabled={savingCapacity}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Bed Vacancy
            </button>
          </form>

          {/* Clean Ward Cards with Quick +1 / +2 / -1 Buttons */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {WARD_LABELS.map((ward) => {
              const free = myHospital.availableBeds[ward.key];
              const total = myHospital.totalBeds?.[ward.key] ?? ward.defaultMax;
              return (
                <div
                  key={ward.key}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{ward.label}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Capacity: {total} total beds
                      </p>
                    </div>
                    <span className="text-2xl font-display font-bold font-mono tabular-nums text-teal-800">
                      {free}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={savingCapacity || free <= 0}
                      onClick={() => adjustWardVacancy(ward.key, -1)}
                      className="px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 rounded-lg inline-flex items-center gap-1"
                    >
                      <Minus className="w-3.5 h-3.5" />1
                    </button>
                    <button
                      type="button"
                      disabled={savingCapacity || free >= total}
                      onClick={() => adjustWardVacancy(ward.key, 1)}
                      className="flex-1 px-3 py-2 text-xs font-semibold bg-teal-50 hover:bg-teal-100 border border-teal-200 disabled:opacity-40 text-teal-900 rounded-lg"
                    >
                      +1 Free Bed
                    </button>
                    <button
                      type="button"
                      disabled={savingCapacity || free >= total}
                      onClick={() => adjustWardVacancy(ward.key, 2)}
                      className="px-3 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white rounded-lg"
                    >
                      +2
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Collapsible Optional ER & Stock Adjustments */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowStockControls((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span>Optional: ER Load, Oxygen Cylinders &amp; Ventilator Adjustments</span>
              {showStockControls ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showStockControls && (
              <div className="px-5 pb-5 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-xs text-slate-500 block">ER Load</span>
                    <span className="text-lg font-mono font-bold text-slate-900">
                      {myHospital.erLoad ?? 0} / {myHospital.erCapacity ?? 40}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void patchHospitalCapacity(
                          { erLoad: Math.max(0, (myHospital.erLoad ?? 0) - 2) },
                          'ER load reduced by 2.'
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      -2
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void patchHospitalCapacity(
                          { erLoad: (myHospital.erLoad ?? 0) + 2 },
                          'ER load increased by 2.'
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      +2
                    </button>
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-xs text-slate-500 block">Oxygen Cylinders</span>
                    <span className="text-lg font-mono font-bold text-slate-900">
                      {myHospital.criticalInventory.oxygenCylinders}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void patchHospitalCapacity(
                          {
                            oxygenCylinders: Math.max(
                              0,
                              myHospital.criticalInventory.oxygenCylinders - 5
                            ),
                          },
                          'Oxygen stock updated.'
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      -5
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void patchHospitalCapacity(
                          { oxygenCylinders: myHospital.criticalInventory.oxygenCylinders + 5 },
                          'Added 5 oxygen cylinders.'
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      +5
                    </button>
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-xs text-slate-500 block">Ventilators Free</span>
                    <span className="text-lg font-mono font-bold text-slate-900">
                      {myHospital.criticalInventory.ventilatorsFree}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void patchHospitalCapacity(
                          {
                            ventilatorsFree: Math.max(
                              0,
                              myHospital.criticalInventory.ventilatorsFree - 1
                            ),
                          },
                          'Ventilator count updated.'
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void patchHospitalCapacity(
                          { ventilatorsFree: myHospital.criticalInventory.ventilatorsFree + 1 },
                          'Added 1 free ventilator.'
                        )
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      +1
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LIVE INCOMING BED REQUESTS */}
      {activeTab === 'requests' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Real-Time Bed Requests &amp; Allocations
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Incoming SOS bed requests sync here automatically.
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-slate-600">
              {hospitalRequests.length} total
            </span>
          </div>

          {hospitalRequests.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No incoming bed requests for this facility right now.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {hospitalRequests.map((req) => {
                const isAllocated = req.bed_request_status === 'allocated';
                const isApproved = req.bed_request_status === 'approved';
                const isDeclined = req.bed_request_status === 'declined';

                return (
                  <div
                    key={req.id}
                    className="p-4 border border-slate-200 rounded-xl bg-slate-50/70 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className="font-semibold text-slate-900">{req.id}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            req.priority === 'P1_IMMEDIATE_ALS'
                              ? 'text-rose-700 font-semibold'
                              : 'text-amber-800 font-medium'
                          }
                        >
                          {req.priority.replace(/_/g, ' ')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase text-slate-600">
                          {req.bed_type_requested} Bed
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 mt-1">
                        {req.location_address} · {req.patient_count} patient(s)
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Caller: {req.caller_name || 'Anonymous'} ({req.caller_phone || 'No phone'}) · Unit:{' '}
                        {req.assigned_unit_id || 'Unassigned'} · Status:{' '}
                        <span className="font-semibold capitalize">{req.bed_request_status}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isAllocated && !isDeclined && (
                        <>
                          {!isApproved && (
                            <button
                              type="button"
                              onClick={() => handleRespondToRequest(req.id, 'approve_hold')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Approve Hold
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRespondToRequest(req.id, 'allocate_bed')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Allocate Bed
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondToRequest(req.id, 'decline')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reroute
                          </button>
                        </>
                      )}
                      {isAllocated && (
                        <span className="text-xs font-semibold text-emerald-700">
                          Bed Allocated &amp; Admitted
                        </span>
                      )}
                      {isDeclined && (
                        <span className="text-xs font-medium text-rose-700">
                          Declined / Rerouted
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: HOSPITAL-ONLY SOCIAL WORKER VERIFICATION */}
      {activeTab === 'social_workers' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Open Social Service Worker Applications
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Only hospital staff can verify social service accounts. Until verified, applicants stay capped at 3 tokens / 4 hours and are hidden from the public phone directory.
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                {pendingApplications.length} pending review
              </span>
            </div>

            {pendingApplications.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No pending social worker verification requests right now.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {pendingApplications.map((appItem) => (
                  <div
                    key={appItem.id}
                    className="p-4 border border-amber-200 bg-amber-50/40 rounded-xl flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{appItem.fullName}</p>
                      <p className="text-xs text-slate-600 mt-0.5 font-mono">
                        {appItem.phone} · <span className="font-sans">{appItem.address}</span>
                      </p>
                      {appItem.volunteerNote && (
                        <p className="text-xs text-slate-700 mt-1">
                          Note: {appItem.volunteerNote}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={verifyingUserId === appItem.id}
                        onClick={() => void handleVerifySocialWorker(appItem.id, 'verify')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg transition-colors"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verify (Unlock 30 Tokens / 4h)
                      </button>
                      <button
                        type="button"
                        disabled={verifyingUserId === appItem.id}
                        onClick={() => void handleVerifySocialWorker(appItem.id, 'reject')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 disabled:opacity-50 rounded-lg transition-colors"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {reviewedApplications.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Reviewed Social Service Accounts
              </h3>
              <div className="divide-y divide-slate-100 text-xs">
                {reviewedApplications.map((appItem) => (
                  <div
                    key={appItem.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">{appItem.fullName}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="font-mono text-slate-600">{appItem.phone}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="text-slate-500">{appItem.address}</span>
                    </div>
                    <span
                      className={`font-semibold capitalize ${
                        appItem.socialStatus === 'verified' ? 'text-teal-700' : 'text-rose-700'
                      }`}
                    >
                      {appItem.socialStatus === 'verified'
                        ? `Verified (${appItem.verifiedByHospitalName || 'Hospital'}) · 30/4h`
                        : 'Declined · 3/4h'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
