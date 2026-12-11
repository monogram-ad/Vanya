import { Check, ClipboardCopy, Phone, ShieldCheck, Users } from 'lucide-react';
import { useState } from 'react';
import { SocialWorkerDirectoryEntry } from '../types/coordination';

interface SocialWorkerDirectoryPanelProps {
  workers: SocialWorkerDirectoryEntry[];
}

export function SocialWorkerDirectoryPanel({ workers }: SocialWorkerDirectoryPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-700" />
            Verified Social Service Responders Directory
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Hospital-verified volunteers available to help patients and families with transport &amp; admissions.
          </p>
        </div>
        <span className="font-mono tabular-nums text-xs text-teal-800 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-lg">
          {workers.length} verified
        </span>
      </div>

      {workers.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500">
          No hospital-verified social workers listed yet.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          {workers.map((w) => (
            <div
              key={w.id}
              className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{w.fullName}</p>
                  <ShieldCheck
                    className="w-4 h-4 text-teal-700 shrink-0 mt-0.5"
                    aria-label="Verified by hospital staff"
                  />
                </div>
                <p className="text-xs text-slate-600 mt-0.5">{w.address}</p>
                {w.volunteerNote && (
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{w.volunteerNote}</p>
                )}
                <p className="text-[11px] text-teal-800 mt-1.5">
                  Verified by {w.verifiedByHospitalName}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2">
                <a
                  href={`tel:${w.phone.replace(/\s+/g, '')}`}
                  className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-teal-800 hover:text-teal-900"
                >
                  <Phone className="w-3.5 h-3.5" />
                  {w.phone}
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopy(w.id, w.phone)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-md"
                >
                  {copiedId === w.id ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-3 h-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
