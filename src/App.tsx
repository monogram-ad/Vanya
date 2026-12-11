import { ArrowRight, BedDouble, LogOut, ShieldAlert, ShieldCheck, Ticket } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AvatarStage } from './components/AvatarStage';
import { CitizenAuthView } from './components/CitizenAuthView';
import { CommandCenterView } from './components/CommandCenterView';
import { ConversationThread } from './components/ConversationThread';
import { HospitalPortalView } from './components/HospitalPortalView';
import { IntakeComputationPanel } from './components/IntakeComputationPanel';
import { ResourceMatchView } from './components/ResourceMatchView';
import { SocialWorkerDirectoryPanel } from './components/SocialWorkerDirectoryPanel';
import { SupplyTransfersView } from './components/SupplyTransfersView';
import { LOCALIZED_SCENARIOS, LOCALIZED_TEMPLATES } from './data/languages';
import {
  cleanLocationCandidate,
  computeCoordinationPlan,
  createInitialIntake,
  extractIntakeFromUtterance,
  generateNextCoordinatorTurn,
  sanitizeCallerNameCandidate,
} from './engine/intakeEngine';
import { useVoiceAvatar } from './hooks/useVoiceAvatar';
import {
  AntigravityBridgePayload,
  AvatarState,
  CitizenUser,
  ConversationMessage,
  IntakeData,
  RegionalSnapshot,
  SocialWorkerDirectoryEntry,
  SupportedLanguage,
  TokenQuotaInfo,
} from './types/coordination';

type ActiveRoute =
  | 'avatar'
  | 'bed_allotment'
  | 'command'
  | 'resources'
  | 'transfers'
  | 'hospitals';

function routeFromPath(pathname: string): ActiveRoute {
  const clean = pathname.toLowerCase().replace(/\/+$/, '');
  if (clean === '/bed-allotment') return 'bed_allotment';
  if (clean === '/hospitals') return 'hospitals';
  if (clean === '/command') return 'command';
  if (clean === '/resources') return 'resources';
  if (clean === '/transfers') return 'transfers';
  return 'avatar';
}

function pathForRoute(route: ActiveRoute): string {
  switch (route) {
    case 'bed_allotment':
      return '/bed-allotment';
    case 'hospitals':
      return '/hospitals';
    case 'command':
      return '/command';
    case 'resources':
      return '/resources';
    case 'transfers':
      return '/transfers';
    default:
      return '/';
  }
}

function formatTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function makeSessionId(): string {
  return `SES-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

export default function App() {
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>(() =>
    routeFromPath(window.location.pathname)
  );
  const [language, setLanguage] = useState<SupportedLanguage>('hinglish');
  const [sessionId, setSessionId] = useState<string>(() => makeSessionId());
  const [intake, setIntake] = useState<IntakeData>(() => createInitialIntake());
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [completedStepIds, setCompletedStepIds] = useState<string[]>([]);
  const [sosDispatched, setSosDispatched] = useState(false);
  const [heldHospitalId, setHeldHospitalId] = useState<string | null>(null);
  const [isComputing, setIsComputing] = useState(false);
  const [scenarioProgress, setScenarioProgress] = useState<Record<string, number>>({});
  const [snapshot, setSnapshot] = useState<RegionalSnapshot | null>(null);
  const [lastEventType, setLastEventType] =
    useState<AntigravityBridgePayload['eventType']>('INTAKE_UPDATED');

  // Patient / Citizen Auth + Rolling 4-Hour Token Quota state
  const [citizenUser, setCitizenUser] = useState<CitizenUser | null>(null);
  const [tokenQuota, setTokenQuota] = useState<TokenQuotaInfo | null>(null);
  const [verifiedWorkersFallback, setVerifiedWorkersFallback] = useState<
    SocialWorkerDirectoryEntry[]
  >([]);
  const [checkingCitizenAuth, setCheckingCitizenAuth] = useState(true);
  const [quotaError, setQuotaError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ConversationMessage[]>([
    {
      id: 'msg-init',
      sender: 'avatar',
      text: LOCALIZED_TEMPLATES.hinglish.greeting,
      language: 'hinglish',
      timestamp: formatTime(),
    },
  ]);

  const refreshCitizenSession = useCallback(async () => {
    try {
      const resp = await fetch('/api/auth/me');
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        authenticated?: boolean;
        user?: CitizenUser | null;
        tokenQuota?: TokenQuotaInfo | null;
        verifiedSocialWorkers?: SocialWorkerDirectoryEntry[];
      };
      if (data.authenticated && data.user) {
        setCitizenUser(data.user);
        setTokenQuota(data.tokenQuota ?? null);
        if (Array.isArray(data.verifiedSocialWorkers)) {
          setVerifiedWorkersFallback(data.verifiedSocialWorkers);
        }
      } else {
        setCitizenUser(null);
        setTokenQuota(null);
      }
    } finally {
      setCheckingCitizenAuth(false);
    }
  }, []);

  useEffect(() => {
    void refreshCitizenSession();
  }, [refreshCitizenSession]);

  // Live refresh user verification status & 3 -> 30 token upgrade when SSE updates
  useEffect(() => {
    if (citizenUser && snapshot?.timestamp) {
      void refreshCitizenSession();
    }
  }, [snapshot?.timestamp]);

  const navigate = useCallback((route: ActiveRoute) => {
    setActiveRoute(route);
    const nextPath = pathForRoute(route);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActiveRoute(routeFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Connect to full-stack SSE real-time regional stream
  useEffect(() => {
    fetch('/api/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: RegionalSnapshot | null) => {
        if (data) setSnapshot(data);
      })
      .catch(() => {
        // Ignore initial fetch failure if offline
      });

    const es = new EventSource('/api/stream');
    es.addEventListener('state_sync', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as RegionalSnapshot;
        setSnapshot(parsed);
      } catch {
        // ignore malformed chunk
      }
    });
    return () => es.close();
  }, []);

  const plan = useMemo(
    () =>
      computeCoordinationPlan(
        intake,
        selectedHospitalId,
        completedStepIds,
        snapshot?.hospitals,
        snapshot?.ambulances
      ),
    [intake, selectedHospitalId, completedStepIds, snapshot?.hospitals, snapshot?.ambulances]
  );

  const bridgePayload: AntigravityBridgePayload = useMemo(
    () => ({
      eventType: lastEventType,
      sessionId,
      language,
      intake,
      coordinationPlan: plan,
      transcript: messages,
    }),
    [lastEventType, sessionId, language, intake, plan, messages]
  );

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('vanya:intake-computed', { detail: bridgePayload })
    );
  }, [bridgePayload]);

  const handleUserUtteranceRef = useCallback(
    async (rawText: string) => {
      const clean = rawText.trim();
      if (!clean) return;

      setIsComputing(true);

      // 1. Instant local deterministic NLU (with Karol Bagh / live-in bug fixed)
      const { updated: localUpdated, extractedTags: localTags } =
        extractIntakeFromUtterance(clean, intake);

      let mergedIntake = localUpdated;
      let mergedTags = localTags;
      let aiReply: string | undefined;

      // 2. Server-side Gemini AI extraction & warm localized reply (if configured)
      try {
        const resp = await fetch('/api/intake/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            utterance: clean,
            language,
            currentIntake: localUpdated,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            aiPatch?: Partial<IntakeData> & {
              replyText?: string;
              extractedTags?: string[];
              usedGemini?: boolean;
            };
          };
          const patch = data.aiPatch;
          if (patch?.usedGemini) {
            const safeLoc = patch.locationAddress
              ? cleanLocationCandidate(patch.locationAddress)
              : '';
            const nextLocation =
              safeLoc.length >= 3 ? safeLoc : localUpdated.locationAddress;

            const safeName = patch.callerName
              ? sanitizeCallerNameCandidate(patch.callerName, nextLocation)
              : '';
            const nextCallerName = safeName || localUpdated.callerName;

            mergedIntake = {
              ...localUpdated,
              ...(nextCallerName ? { callerName: nextCallerName } : {}),
              ...(patch.callerPhone ? { callerPhone: patch.callerPhone } : {}),
              ...(patch.callerRole ? { callerRole: patch.callerRole } : {}),
              ...(nextLocation ? { locationAddress: nextLocation } : {}),
              ...(patch.accessNotes ? { accessNotes: patch.accessNotes } : {}),
              ...(patch.incidentCategory ? { incidentCategory: patch.incidentCategory } : {}),
              ...(patch.consciousnessStatus
                ? { consciousnessStatus: patch.consciousnessStatus }
                : {}),
              ...(patch.breathingStatus ? { breathingStatus: patch.breathingStatus } : {}),
              ...(patch.patientCount ? { patientCount: patch.patientCount } : {}),
              ...(patch.aiSeverityVerdict ? { aiSeverityVerdict: patch.aiSeverityVerdict } : {}),
              ...(patch.aiDecisionReason ? { aiDecisionReason: patch.aiDecisionReason } : {}),
              ...(patch.equipmentNeeds && patch.equipmentNeeds.length > 0
                ? {
                    equipmentNeeds: Array.from(
                      new Set([...localUpdated.equipmentNeeds, ...patch.equipmentNeeds])
                    ),
                  }
                : {}),
            };
            if (patch.extractedTags && patch.extractedTags.length > 0) {
              mergedTags = patch.extractedTags;
            }
            if (patch.replyText) {
              aiReply = patch.replyText;
            }
          }
        }
      } catch {
        // Use deterministic local output cleanly
      }

      const nextPlan = computeCoordinationPlan(
        mergedIntake,
        selectedHospitalId,
        completedStepIds,
        snapshot?.hospitals,
        snapshot?.ambulances
      );
      const replyText =
        aiReply || generateNextCoordinatorTurn(mergedIntake, nextPlan, clean, language);

      const userMsg: ConversationMessage = {
        id: `msg-u-${Date.now()}`,
        sender: 'user',
        text: clean,
        language,
        timestamp: formatTime(),
        extractedTags: mergedTags,
      };

      const avatarMsg: ConversationMessage = {
        id: `msg-a-${Date.now() + 1}`,
        sender: 'avatar',
        text: replyText,
        language,
        timestamp: formatTime(),
      };

      setIntake(mergedIntake);
      setLastEventType('INTAKE_UPDATED');
      setMessages((prev) => [...prev, userMsg, avatarMsg]);
      setIsComputing(false);
    },
    [
      intake,
      selectedHospitalId,
      completedStepIds,
      language,
      snapshot?.hospitals,
      snapshot?.ambulances,
    ]
  );

  const voice = useVoiceAvatar({
    language,
    onFinalTranscript: (transcript) => {
      void handleUserUtteranceRef(transcript);
    },
  });

  const lastAvatarMessage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender === 'avatar') return messages[i];
    }
    return messages[0];
  }, [messages]);

  useEffect(() => {
    if (messages.length > 1 && lastAvatarMessage) {
      void voice.speak(lastAvatarMessage.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastAvatarMessage.id]);

  const appendCoordinatorFollowUp = (text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-a-${Date.now()}`,
        sender: 'avatar',
        text,
        language,
        timestamp: formatTime(),
      },
    ]);
  };

  const handleChangeLanguage = (nextLang: SupportedLanguage) => {
    voice.stopSpeaking();
    voice.stopListening();
    setLanguage(nextLang);
    setScenarioProgress({});

    if (messages.length <= 1) {
      setMessages([
        {
          id: `msg-init-${Date.now()}`,
          sender: 'avatar',
          text: LOCALIZED_TEMPLATES[nextLang].greeting,
          language: nextLang,
          timestamp: formatTime(),
        },
      ]);
    } else {
      const nextReply = generateNextCoordinatorTurn(intake, plan, '', nextLang);
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-a-${Date.now()}`,
          sender: 'avatar',
          text: nextReply,
          language: nextLang,
          timestamp: formatTime(),
        },
      ]);
    }
  };

  const handleRunScenarioTurn = (scenarioId: string) => {
    const scenarios = LOCALIZED_SCENARIOS[language] ?? LOCALIZED_SCENARIOS.hinglish;
    const scenario = scenarios.find((s) => s.id === scenarioId);
    if (!scenario) return;

    const currentIdx = scenarioProgress[scenarioId] ?? 0;
    if (currentIdx >= scenario.utterances.length) {
      const freshIntake = createInitialIntake();
      const firstLine = scenario.utterances[0];
      const { updated, extractedTags } = extractIntakeFromUtterance(firstLine, freshIntake);
      const nextPlan = computeCoordinationPlan(
        updated,
        null,
        [],
        snapshot?.hospitals,
        snapshot?.ambulances
      );
      const replyText = generateNextCoordinatorTurn(updated, nextPlan, firstLine, language);

      setSessionId(makeSessionId());
      setIntake(updated);
      setSelectedHospitalId(null);
      setCompletedStepIds([]);
      setSosDispatched(false);
      setHeldHospitalId(null);
      setLastEventType('INTAKE_UPDATED');
      setScenarioProgress({ [scenarioId]: 1 });
      setMessages([
        {
          id: `msg-init-${Date.now()}`,
          sender: 'avatar',
          text: LOCALIZED_TEMPLATES[language].greeting,
          language,
          timestamp: formatTime(),
        },
        {
          id: `msg-u-${Date.now() + 1}`,
          sender: 'user',
          text: firstLine,
          language,
          timestamp: formatTime(),
          extractedTags,
        },
        {
          id: `msg-a-${Date.now() + 2}`,
          sender: 'avatar',
          text: replyText,
          language,
          timestamp: formatTime(),
        },
      ]);
      return;
    }

    const utterance = scenario.utterances[currentIdx];
    voice.stopSpeaking();
    setScenarioProgress((prev) => ({ ...prev, [scenarioId]: currentIdx + 1 }));
    void handleUserUtteranceRef(utterance);
  };

  const handleResetIntake = () => {
    voice.stopSpeaking();
    voice.stopListening();
    setSessionId(makeSessionId());
    setIntake(createInitialIntake());
    setSelectedHospitalId(null);
    setCompletedStepIds([]);
    setSosDispatched(false);
    setHeldHospitalId(null);
    setScenarioProgress({});
    setLastEventType('INTAKE_UPDATED');
    setMessages([
      {
        id: `msg-init-${Date.now()}`,
        sender: 'avatar',
        text: LOCALIZED_TEMPLATES[language].greeting,
        language,
        timestamp: formatTime(),
      },
    ]);
  };

  const handleCitizenLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setCitizenUser(null);
    setTokenQuota(null);
    setQuotaError(null);
  };

  const persistSosToDatabase = async (
    bedStatus: 'pending' | 'none',
    hospitalId?: string
  ): Promise<boolean> => {
    setQuotaError(null);
    try {
      const resp = await fetch('/api/sos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          callerName: intake.callerName || citizenUser?.fullName || '',
          callerPhone: intake.callerPhone || citizenUser?.phone || '',
          callerRole: intake.callerRole,
          locationAddress: intake.locationAddress || citizenUser?.address || 'Central Delhi Pickup',
          accessNotes: intake.accessNotes,
          incidentCategory: intake.incidentCategory,
          priority: plan.priority,
          consciousnessStatus: intake.consciousnessStatus,
          breathingStatus: intake.breathingStatus,
          patientCount: intake.patientCount,
          equipmentNeeds: intake.equipmentNeeds,
          assignedUnitId: plan.matchedAmbulance?.unitId,
          targetHospitalId: hospitalId || plan.selectedHospitalId,
          bedRequestStatus: bedStatus,
          bedTypeRequested: intake.equipmentNeeds.includes('Trauma Bay') ? 'trauma' : 'icu',
          status: 'dispatched',
          aiRationale: plan.handoffSummary,
          aiGateStatus: plan.aiGateStatus,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        tokenQuota?: TokenQuotaInfo;
      };
      if (data.tokenQuota) {
        setTokenQuota(data.tokenQuota);
      }
      if (!resp.ok) {
        setQuotaError(data.error || 'Unable to submit SOS request.');
        return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleDispatchSos = async () => {
    if (!plan.allowSosDispatch) return;
    const ok = await persistSosToDatabase(plan.allowBedHold ? 'pending' : 'none');
    if (!ok) return;
    setSosDispatched(true);
    setLastEventType('SOS_DISPATCH_CONFIRMED');
    if (!completedStepIds.includes('confirm-sos')) {
      setCompletedStepIds((prev) => [...prev, 'confirm-sos']);
    }
    const unit = plan.matchedAmbulance?.unitId ?? 'AMB-14';
    const eta = plan.matchedAmbulance?.etaMinutes ?? 6;
    appendCoordinatorFollowUp(
      LOCALIZED_TEMPLATES[language].sosDispatched(
        unit,
        intake.locationAddress || 'aapki location',
        eta
      )
    );
  };

  const handleHoldBed = async (hospitalId: string) => {
    if (!plan.allowBedHold) return;
    const ok = await persistSosToDatabase('pending', hospitalId);
    if (!ok) return;
    setSelectedHospitalId(hospitalId);
    setHeldHospitalId(hospitalId);
    setLastEventType('BED_HOLD_REQUESTED');
    if (!completedStepIds.includes('hold-bed')) {
      setCompletedStepIds((prev) => [...prev, 'hold-bed']);
    }
    const target = plan.matchedHospitals.find((h) => h.id === hospitalId);
    if (target) {
      appendCoordinatorFollowUp(
        LOCALIZED_TEMPLATES[language].bedHeld(
          target.name,
          target.erLoadPercent,
          target.availableBeds.icu
        )
      );
    }
  };

  const handleToggleFollowUpStep = (stepId: string) => {
    setCompletedStepIds((prev) =>
      prev.includes(stepId) ? prev.filter((id) => id !== stepId) : [...prev, stepId]
    );
    setLastEventType('FOLLOWUP_COMPLETED');
  };

  const handleUpdateField = (patch: Partial<IntakeData>) => {
    setIntake((prev) => ({ ...prev, ...patch }));
    setLastEventType('INTAKE_UPDATED');
  };

  const avatarState: AvatarState = voice.isListening
    ? 'listening'
    : isComputing
    ? 'computing'
    : voice.isSpeaking
    ? 'speaking'
    : plan.readinessPercent >= 80
    ? 'awaiting_followup'
    : 'idle';

  const handleCycleRate = () => {
    const rates = [0.85, 0.91, 1.0, 1.1];
    const idx = rates.findIndex((r) => Math.abs(r - voice.speechRate) < 0.02);
    const nextIdx = (idx + 1) % rates.length;
    voice.setSpeechRate(rates[nextIdx]);
  };

  return (
    <div className="min-h-screen bg-slate-50/80 text-slate-900 flex flex-col">
      {/* Top Bar Contract: Zone 1 (Wordmark) — Zone 2 (Clean Nav Links) — Zone 3 (1 Primary CTA) */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200/80 sticky top-0 z-30">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('avatar')}
            className="text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            Vanya
          </button>

          <nav aria-label="Primary navigation" className="flex items-center gap-6 overflow-x-auto">
            {(
              [
                ['avatar', 'Care Chat'],
                ['bed_allotment', 'Bed Allotment'],
                ['command', 'Command & Map'],
                ['resources', 'Resources'],
                ['transfers', 'Supply & Transfers'],
                ['hospitals', 'Hospital Portal'],
              ] as const
            ).map(([routeKey, label]) => {
              const isActive = activeRoute === routeKey;
              const isBedUnlocked =
                routeKey === 'bed_allotment' && (plan.allowBedHold || plan.allowSosDispatch);
              return (
                <button
                  key={routeKey}
                  type="button"
                  onClick={() => navigate(routeKey)}
                  className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                    isActive
                      ? 'border-teal-600 text-slate-900'
                      : isBedUnlocked
                      ? 'border-transparent text-rose-700 hover:text-rose-800 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{label}</span>
                  {isBedUnlocked && (
                    <span className="text-[11px] font-semibold text-rose-700">(Open)</span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {citizenUser && tokenQuota && (
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <Ticket className="w-3.5 h-3.5 text-teal-700" />
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {tokenQuota.tokensRemaining}/{tokenQuota.maxTokens}
                </span>
                <span className="text-slate-500">tokens / 4h</span>
              </div>
            )}

            {citizenUser && (
              <button
                type="button"
                onClick={() => void handleCitizenLogout()}
                title={`Signed in as ${citizenUser.fullName}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{citizenUser.fullName.split(' ')[0]}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                handleResetIntake();
                navigate('avatar');
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              New Intake
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Citizen Account & Token Status Bar (shown after login on non-hospital routes) */}
        {activeRoute !== 'hospitals' && citizenUser && tokenQuota && (
          <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-slate-900">{citizenUser.fullName}</span>
              <span className="font-mono text-slate-500">{citizenUser.phone}</span>
              {citizenUser.accountType === 'social_worker' && citizenUser.socialStatus === 'verified' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified Social Service Person · 30 tokens / 4h
                </span>
              ) : citizenUser.accountType === 'social_worker' && citizenUser.socialStatus === 'pending' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Social Worker Pending Hospital Verification · Acting as Standard User (3 tokens / 4h)
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                  Standard Patient Account · 3 tokens / 4h
                </span>
              )}
            </div>

            <div className="text-xs font-mono tabular-nums text-slate-700">
              Remaining Requests:{' '}
              <strong className={tokenQuota.tokensRemaining === 0 ? 'text-rose-700' : 'text-teal-800'}>
                {tokenQuota.tokensRemaining} of {tokenQuota.maxTokens}
              </strong>{' '}
              ({tokenQuota.windowHours}h rolling window)
            </div>
          </div>
        )}

        {quotaError && activeRoute !== 'hospitals' && (
          <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3">
            <span>{quotaError}</span>
            <button
              type="button"
              onClick={() => setQuotaError(null)}
              className="text-rose-700 hover:text-rose-900 font-semibold"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeRoute === 'hospitals' ? (
          <HospitalPortalView snapshot={snapshot} />
        ) : checkingCitizenAuth ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Loading Vanya session...
          </div>
        ) : !citizenUser ? (
          <CitizenAuthView
            onAuthenticated={(data) => {
              setCitizenUser(data.user);
              setTokenQuota(data.tokenQuota);
              setVerifiedWorkersFallback(data.verifiedSocialWorkers);
              setQuotaError(null);
            }}
            onOpenHospitalPortal={() => navigate('hospitals')}
          />
        ) : (
          <>
            {activeRoute === 'avatar' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 tracking-tight text-balance">
                      Vanya · Care &amp; Mental Wellbeing Companion
                    </h1>
                    <p className="text-sm text-slate-600 mt-1">
                      Talk or text freely with Avni for calm mental wellbeing support, or share a medical emergency to unlock hospital Bed Allotment and update nearby hospitals on the map.
                    </p>
                  </div>
                </div>

                {/* Contextual Handoff Bar shown only when AI unlocks Bed Allotment / SOS for a serious case */}
                {(plan.allowBedHold || plan.allowSosDispatch) && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <BedDouble className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold text-emerald-950">
                          {plan.aiDecisionTitle}
                        </p>
                        <p className="text-xs text-emerald-900/90 mt-0.5">
                          {plan.matchedHospitals[0]
                            ? `Top nearby match: ${plan.matchedHospitals[0].name} (${plan.matchedHospitals[0].distanceKm.toFixed(1)} km, ${plan.matchedHospitals[0].availableBeds.icu} ICU free). Open the Bed Allotment tab to hold a bed or dispatch SOS.`
                            : 'Open the Bed Allotment tab in the top menu to confirm SOS dispatch or hold a receiving bed.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate('command')}
                        className="px-3.5 py-2 text-xs font-medium text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-100/60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        View Nearby Map
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('bed_allotment')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                      >
                        Open Bed Allotment
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Main Page Focused Majorly on Chatbot Avatar & Spacious Text Conversation */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  <div className="lg:col-span-5 flex flex-col">
                    <AvatarStage
                      language={language}
                      onChangeLanguage={handleChangeLanguage}
                      avatarState={avatarState}
                      audioLevel={voice.audioLevel}
                      speechProgress={voice.speechProgress}
                      isListening={voice.isListening}
                      isSpeaking={voice.isSpeaking}
                      voiceMuted={voice.voiceMuted}
                      interimTranscript={voice.interimTranscript}
                      micError={voice.micError}
                      recognitionSupported={voice.recognitionSupported}
                      speechRate={voice.speechRate}
                      activeVoiceName={voice.activeVoiceName}
                      onToggleListening={() =>
                        voice.isListening ? voice.stopListening() : voice.startListening()
                      }
                      onToggleMute={() => voice.setVoiceMuted(!voice.voiceMuted)}
                      onReplayLast={() => void voice.speak(lastAvatarMessage.text)}
                      onCycleRate={handleCycleRate}
                      lastCoordinatorLine={lastAvatarMessage.text}
                    />
                  </div>

                  <div className="lg:col-span-7 flex flex-col">
                    <ConversationThread
                      language={language}
                      messages={messages}
                      onSendMessage={(text) => {
                        voice.stopSpeaking();
                        void handleUserUtteranceRef(text);
                      }}
                      onRunScenarioTurn={handleRunScenarioTurn}
                      activeScenarioProgress={scenarioProgress}
                    />
                  </div>
                </div>

                {/* Registered Verified Social Workers Phone Directory (Kept on Main Page) */}
                <SocialWorkerDirectoryPanel
                  workers={
                    snapshot?.verifiedSocialWorkers && snapshot.verifiedSocialWorkers.length > 0
                      ? snapshot.verifiedSocialWorkers
                      : verifiedWorkersFallback
                  }
                />
              </div>
            )}

            {activeRoute === 'bed_allotment' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 tracking-tight text-balance">
                      Bed Allotment &amp; Emergency Dispatch
                    </h1>
                    <p className="text-sm text-slate-600 mt-1">
                      Session <span className="font-mono tabular-nums text-slate-800">{sessionId}</span> · Respiratory support requests, AI severity gating, ambulance matching, and live hospital bed reservations across Delhi, Haryana, UP, Chandigarh &amp; Punjab.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('command')}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Open Nearby Map
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('avatar')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Back to Care Chat
                    </button>
                  </div>
                </div>

                <IntakeComputationPanel
                  intake={intake}
                  plan={plan}
                  sosDispatched={sosDispatched}
                  heldHospitalId={heldHospitalId}
                  onSelectHospital={(id) => setSelectedHospitalId(id)}
                  onDispatchSos={() => void handleDispatchSos()}
                  onHoldBed={(id) => void handleHoldBed(id)}
                  onToggleFollowUpStep={handleToggleFollowUpStep}
                  onUpdateField={handleUpdateField}
                />
              </div>
            )}

            {activeRoute === 'command' && (
              <CommandCenterView
                snapshot={snapshot}
                pickupLocation={intake.locationAddress}
                matchedHospitals={plan.matchedHospitals}
                onSelectHospitalForIntake={(id) => {
                  setSelectedHospitalId(id);
                  navigate('bed_allotment');
                }}
              />
            )}

            {activeRoute === 'resources' && (
              <div className="space-y-6">
                <ResourceMatchView
                  plan={plan}
                  liveAmbulances={snapshot?.ambulances}
                  heldHospitalId={heldHospitalId}
                  pickupLocation={intake.locationAddress}
                  onSelectHospital={(id) => {
                    setSelectedHospitalId(id);
                    navigate('bed_allotment');
                  }}
                  onHoldBed={(id) => void handleHoldBed(id)}
                />
                <SocialWorkerDirectoryPanel
                  workers={
                    snapshot?.verifiedSocialWorkers && snapshot.verifiedSocialWorkers.length > 0
                      ? snapshot.verifiedSocialWorkers
                      : verifiedWorkersFallback
                  }
                />
              </div>
            )}

            {activeRoute === 'transfers' && <SupplyTransfersView snapshot={snapshot} />}
          </>
        )}
      </main>
    </div>
  );
}
