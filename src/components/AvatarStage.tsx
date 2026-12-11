import { useEffect, useRef, useState } from 'react';
import {
  Globe,
  Mic,
  MicOff,
  RotateCcw,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  getLanguageConfig,
  LOCALIZED_TEMPLATES,
  SUPPORTED_LANGUAGES,
} from '../data/languages';
import { AvatarState, SupportedLanguage } from '../types/coordination';
import { AvatarVideo } from './AvatarVideo';

interface AvatarStageProps {
  language: SupportedLanguage;
  onChangeLanguage: (lang: SupportedLanguage) => void;
  avatarState: AvatarState;
  audioLevel: number;
  speechProgress: number;
  isListening: boolean;
  isSpeaking: boolean;
  voiceMuted: boolean;
  interimTranscript: string;
  micError: string | null;
  recognitionSupported: boolean;
  speechRate: number;
  activeVoiceName: string;
  onToggleListening: () => void;
  onToggleMute: () => void;
  onReplayLast: () => void;
  onCycleRate: () => void;
  lastCoordinatorLine: string;
}

const STATE_LABELS: Record<AvatarState, string> = {
  idle: 'Here to listen or coordinate care',
  listening: 'Listening carefully...',
  computing: 'Updating wellbeing & nearby hospitals...',
  speaking: 'Avni is speaking',
  awaiting_followup: 'Bed Allotment ready in top menu',
};

export function AvatarStage({
  language,
  onChangeLanguage,
  avatarState,
  audioLevel,
  speechProgress,
  isListening,
  isSpeaking,
  voiceMuted,
  interimTranscript,
  micError,
  recognitionSupported,
  speechRate,
  activeVoiceName,
  onToggleListening,
  onToggleMute,
  onReplayLast,
  onCycleRate,
  lastCoordinatorLine,
}: AvatarStageProps) {
  const [captionHover, setCaptionHover] = useState(false);
  const captionInputRef = useRef<HTMLInputElement | null>(null);

  const langConfig = getLanguageConfig(language);
  const localizedUi = LOCALIZED_TEMPLATES[language].ui;

  const barHeights = [0.35, 0.65, 0.95, 0.72, 0.48, 0.85, 0.52, 0.38];
  const isActiveAudio = isSpeaking || isListening;

  // Displayed single-line caption text: live interim user speech while listening, otherwise Avni's line
  const captionValue =
    isListening && interimTranscript
      ? interimTranscript
      : lastCoordinatorLine;

  // Reset scroll to start whenever caption text changes
  useEffect(() => {
    if (captionInputRef.current) {
      captionInputRef.current.scrollLeft = 0;
    }
  }, [captionValue]);

  // Sync single-line horizontal scroll with speech progress (or gentle marquee when muted/idle)
  useEffect(() => {
    const input = captionInputRef.current;
    if (!input || captionHover) return;

    const maxScroll = input.scrollWidth - input.clientWidth;
    if (maxScroll <= 0) return;

    if (isSpeaking && speechProgress > 0) {
      // Lead slightly behind speech progress so upcoming words are always visible
      const target = Math.max(0, Math.min(maxScroll, (speechProgress - 0.08) * (maxScroll / 0.85)));
      input.scrollLeft = target;
      return;
    }

    // Gentle automatic single-line glide when long text isn't actively TTS-scrolled
    if (!isSpeaking && !isListening) {
      let rafId = 0;
      let direction = 1;
      let pauseFrames = 45;

      const tick = () => {
        if (!captionInputRef.current) return;
        const el = captionInputRef.current;
        const limit = el.scrollWidth - el.clientWidth;
        if (limit <= 0) return;

        if (pauseFrames > 0) {
          pauseFrames -= 1;
        } else {
          el.scrollLeft += direction * 0.65;
          if (el.scrollLeft >= limit - 1) {
            direction = -1;
            pauseFrames = 60;
          } else if (el.scrollLeft <= 1) {
            direction = 1;
            pauseFrames = 60;
          }
        }
        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [captionValue, isSpeaking, isListening, speechProgress, captionHover]);

  return (
    <div className="flex flex-col justify-between bg-white border border-slate-200/90 rounded-2xl p-6 h-full">
      {/* Header + Local Language Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Avni · Care Companion</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            <span>{STATE_LABELS[avatarState]}</span>
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span>{langConfig.nativeLabel}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative inline-flex items-center">
            <Globe className="w-3.5 h-3.5 text-teal-700 absolute left-2.5 pointer-events-none" />
            <select
              aria-label="Select coordinator language"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as SupportedLanguage)}
              className="pl-8 pr-3 py-1.5 text-xs font-medium text-slate-700 bg-teal-50/70 hover:bg-teal-50 border border-teal-200/70 rounded-lg focus:outline-none focus:border-teal-600 transition-colors cursor-pointer"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onCycleRate}
            title="Adjust speaking speed"
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums"
          >
            {speechRate.toFixed(2)}x
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={voiceMuted ? 'Unmute coordinator voice' : 'Mute coordinator voice'}
            className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors"
          >
            {voiceMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Animated AI Profile Stage */}
      <div className="py-5 sm:py-6 flex flex-col items-center text-center">
        <div className="relative w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center animate-ai-float">
          {/* Soft Pastel AI Halo Glow */}
          <div
            aria-hidden="true"
            className={`absolute inset-3 rounded-full transition-transform duration-150 ${
              isListening
                ? 'bg-rose-100/70'
                : isSpeaking
                ? 'bg-teal-100/75'
                : 'bg-sky-50/80'
            }`}
            style={{
              transform: isActiveAudio ? `scale(${1 + audioLevel * 0.09})` : 'scale(1)',
            }}
          />

          {/* Animated SVG AI Orbital Rings */}
          <svg
            aria-hidden="true"
            viewBox="0 0 220 220"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <g className="origin-center animate-ai-orbit">
              <circle
                cx="110"
                cy="110"
                r="102"
                fill="none"
                stroke={isListening ? '#fb7185' : '#2dd4bf'}
                strokeWidth="1.5"
                strokeDasharray="16 10 4 10"
                strokeOpacity={isActiveAudio ? '0.85' : '0.45'}
              />
            </g>
            <g className="origin-center animate-ai-orbit-reverse">
              <circle
                cx="110"
                cy="110"
                r="94"
                fill="none"
                stroke={isListening ? '#fda4af' : '#99f6e4'}
                strokeWidth="1.25"
                strokeDasharray="28 18"
                strokeOpacity={isActiveAudio ? '0.9' : '0.5'}
              />
            </g>
          </svg>

          {/* Reactive Speaking Pulse Ring */}
          {isActiveAudio && (
            <span
              aria-hidden="true"
              className={`absolute inset-4 rounded-full animate-voice-ring border-2 ${
                isListening ? 'border-rose-400/70' : 'border-teal-500/60'
              }`}
              style={{
                transform: `scale(${1 + audioLevel * 0.08})`,
              }}
            />
          )}

          {/* Avatar Video Portrait Frame */}
          <div
            className={`relative rounded-full p-[3px] transition-all duration-200 ${
              isListening
                ? 'bg-gradient-to-tr from-rose-400 via-rose-300 to-amber-200'
                : isSpeaking
                ? 'bg-gradient-to-tr from-teal-500 via-emerald-300 to-sky-300'
                : 'bg-gradient-to-tr from-teal-200 via-white to-sky-200'
            }`}
            style={{
              transform: isSpeaking ? `scale(${1 + audioLevel * 0.022})` : 'scale(1)',
            }}
          >
            <AvatarVideo isSpeaking={isSpeaking} />
          </div>
        </div>

        {/* Live Reactive Voice Equalizer Ribbon */}
        <div
          aria-hidden="true"
          className="mt-2 h-7 flex items-center justify-center gap-1.5"
        >
          {barHeights.map((base, idx) => {
            const scaleY = isActiveAudio
              ? Math.max(0.24, Math.min(1, base * (0.42 + audioLevel * 0.9)))
              : 0.2;
            return (
              <span
                key={idx}
                className={`w-1 rounded-full transition-transform duration-100 ${
                  isListening
                    ? 'bg-rose-500'
                    : isSpeaking
                    ? 'bg-teal-600'
                    : 'bg-teal-300/70'
                }`}
                style={{
                  height: '24px',
                  transform: `scaleY(${scaleY})`,
                }}
              />
            );
          })}
        </div>

        {/* Single-Line Auto-Scrolling Caption Text Field */}
        <div className="mt-4 w-full text-left">
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5 px-0.5">
            <span className="font-medium text-slate-700">{localizedUi.captionLabel}</span>
            <span>{langConfig.captionNote}</span>
          </div>
          <div
            onMouseEnter={() => setCaptionHover(true)}
            onMouseLeave={() => setCaptionHover(false)}
            className="relative w-full"
          >
            <input
              ref={captionInputRef}
              type="text"
              readOnly
              aria-label={localizedUi.captionLabel}
              value={captionValue}
              className={`w-full h-11 px-4 text-sm font-medium rounded-xl border transition-colors focus:outline-none whitespace-nowrap overflow-x-auto no-scrollbar ${
                isListening
                  ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                  : 'bg-slate-50 border-slate-200 text-slate-800 focus:border-teal-500'
              }`}
            />
          </div>
        </div>

        {/* Primary Voice Controls */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onToggleListening}
            className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isListening
                ? 'bg-rose-600 text-white hover:bg-rose-700 focus-visible:outline-rose-600'
                : 'bg-teal-600 text-white hover:bg-teal-700 focus-visible:outline-teal-600'
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="w-4 h-4" />
                {localizedUi.stopButton}
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                {recognitionSupported ? localizedUi.talkButton : 'Mic Unavailable'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onReplayLast}
            disabled={voiceMuted}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            Replay Voice
          </button>
        </div>

        {activeVoiceName && (
          <p className="mt-2.5 text-[11px] text-slate-400 truncate max-w-full">
            Voice: {activeVoiceName}
          </p>
        )}

        {micError && (
          <p className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 max-w-md">
            {micError}
          </p>
        )}
      </div>

      {/* Non-Diagnostic Guardrail Footer */}
      <div className="pt-4 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-500">
        <ShieldAlert className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Supportive mental wellbeing companion &amp; hospital bed coordination only. Avni does not diagnose conditions, prescribe treatments, or replace licensed doctors or therapists.
        </p>
      </div>
    </div>
  );
}
