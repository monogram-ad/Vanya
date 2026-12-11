import { ArrowRight, Building2, CheckCircle2, KeyRound, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { CitizenUser, SocialWorkerDirectoryEntry, TokenQuotaInfo } from '../types/coordination';

interface CitizenAuthSuccess {
  user: CitizenUser;
  tokenQuota: TokenQuotaInfo;
  verifiedSocialWorkers: SocialWorkerDirectoryEntry[];
}

interface CitizenAuthViewProps {
  onAuthenticated: (data: CitizenAuthSuccess) => void;
  onOpenHospitalPortal: () => void;
}

export function CitizenAuthView({
  onAuthenticated,
  onOpenHospitalPortal,
}: CitizenAuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [joinAsSocialWorker, setJoinAsSocialWorker] = useState(false);
  const [volunteerNote, setVolunteerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { phone, password }
          : {
              fullName,
              phone,
              address,
              password,
              joinAsSocialWorker,
              volunteerNote,
            };

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Authentication failed.');
        return;
      }

      onAuthenticated({
        user: data.user,
        tokenQuota: data.tokenQuota,
        verifiedSocialWorkers: data.verifiedSocialWorkers || [],
      });
    } catch {
      setError('Unable to reach Vanya authentication service.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickLoginDemo = async (demoPhone: string) => {
    setMode('login');
    setPhone(demoPhone);
    setPassword('vanya2026');
    setError(null);
    setSubmitting(true);
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: demoPhone, password: 'vanya2026' }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Demo sign in failed.');
        return;
      }
      onAuthenticated({
        user: data.user,
        tokenQuota: data.tokenQuota,
        verifiedSocialWorkers: data.verifiedSocialWorkers || [],
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto py-4 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Patient / Citizen Registration & Login Form */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-100">
          <div>
            <span className="text-xs font-semibold text-teal-700 tracking-wide">
              Vanya Care &amp; Emergency Access
            </span>
            <h1 className="text-2xl font-display font-bold text-slate-900 mt-0.5">
              {mode === 'register' ? 'Patient & Citizen Registration' : 'Sign In to Vanya'}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Register with your details to unlock AI intake, nearby hospital distances, and verified social worker contacts.
            </p>
          </div>

          <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Full Name</span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Ananya Sharma"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600 focus:bg-white"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">Phone Number</span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:border-teal-600 focus:bg-white"
                />
              </label>
            </div>
          )}

          {mode === 'login' && (
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Registered Phone Number</span>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit phone number"
                className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:border-teal-600 focus:bg-white"
              />
            </label>
          )}

          {mode === 'register' && (
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Address / Locality</span>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Block 4B, Karol Bagh, New Delhi"
                className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600 focus:bg-white"
              />
            </label>
          )}

          <label className="block">
            <span className="text-xs font-medium text-slate-700">Password</span>
            <input
              type="password"
              required
              minLength={4}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 4 characters"
              className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-teal-600 focus:bg-white"
            />
          </label>

          {mode === 'register' && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={joinAsSocialWorker}
                  onChange={(e) => setJoinAsSocialWorker(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                />
                <div>
                  <span className="text-sm font-semibold text-slate-900 block">
                    Join as Social Service Person
                  </span>
                  <span className="text-xs text-slate-600 leading-relaxed block mt-0.5">
                    Special responders receive up to <strong>30 SOS tokens per 4 hours</strong> and have their phone number listed to assist citizens—once verified by Hospital Staff. Until verified, you act as a Standard user (<strong>3 tokens / 4 hours</strong>).
                  </span>
                </div>
              </label>

              {joinAsSocialWorker && (
                <label className="block pt-2 border-t border-slate-200/80">
                  <span className="text-xs font-medium text-slate-700">
                    Volunteer Zone / NGO / Community Reference (shown to hospital verifier)
                  </span>
                  <input
                    type="text"
                    value={volunteerNote}
                    onChange={(e) => setVolunteerNote(e.target.value)}
                    placeholder="e.g. Red Cross Volunteer · Karol Bagh Sector"
                    className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                  />
                </label>
              )}
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-xl transition-colors"
          >
            {mode === 'register' ? (
              <UserPlus className="w-4 h-4" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            {submitting
              ? 'Authenticating...'
              : mode === 'register'
              ? joinAsSocialWorker
                ? 'Register & Apply as Social Service Person'
                : 'Register Standard Patient Account'
              : 'Sign In to Vanya'}
          </button>
        </form>

        {/* Quick 1-click evaluation sign-ins */}
        <div className="mt-6 pt-5 border-t border-slate-100">
          <p className="text-xs font-medium text-slate-500 mb-2.5">
            Quick Demo Accounts (Password: <code className="font-mono text-slate-800">vanya2026</code>)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void quickLoginDemo('9876543210')}
              className="px-3 py-2 text-left bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors"
            >
              <span className="text-xs font-semibold text-slate-900 block">Standard Patient</span>
              <span className="text-[11px] font-mono text-slate-500">9876543210 · 3/4h</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void quickLoginDemo('9811422011')}
              className="px-3 py-2 text-left bg-teal-50/70 hover:bg-teal-50 border border-teal-200 rounded-xl transition-colors"
            >
              <span className="text-xs font-semibold text-teal-900 block">Verified Worker</span>
              <span className="text-[11px] font-mono text-teal-700">9811422011 · 30/4h</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void quickLoginDemo('9711855042')}
              className="px-3 py-2 text-left bg-amber-50/70 hover:bg-amber-50 border border-amber-200 rounded-xl transition-colors"
            >
              <span className="text-xs font-semibold text-amber-900 block">Pending Worker</span>
              <span className="text-[11px] font-mono text-amber-700">9711855042 · 3/4h</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right: Clear Quota Rules & Direct Hospital Staff Shortcut */}
      <div className="lg:col-span-5 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            How Vanya Access &amp; Tokens Work
          </h2>
          <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900">Standard User · 3 Tokens / 4 Hours</p>
                <p className="mt-0.5">
                  Patients and family callers get 3 emergency coordination tokens per rolling 4-hour window to prevent overload.
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900">
                  Social Service Person · Up to 30 Tokens / 4 Hours
                </p>
                <p className="mt-0.5">
                  Applications stay at 3 tokens/4h until verified exclusively by Hospital Staff on the Hospital Portal.
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-3">
              <Users className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900">
                  Verified Social Worker Phone Directory
                </p>
                <p className="mt-0.5">
                  Once signed in, standard users also see phone numbers of verified regional social workers for on-ground help.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Building2 className="w-4 h-4 text-teal-700" />
            Are you Hospital Staff?
          </div>
          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
            Hospital staff sign in directly on <code className="font-mono text-slate-800">/hospitals</code> to update bed vacancies, allocate beds, and verify social worker applications.
          </p>
          <button
            type="button"
            onClick={onOpenHospitalPortal}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
          >
            Open Hospital Dashboard (/hospitals)
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
