import { Send, Sparkles } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { LOCALIZED_SCENARIOS, LOCALIZED_TEMPLATES } from '../data/languages';
import { ConversationMessage, SupportedLanguage } from '../types/coordination';

interface ConversationThreadProps {
  language: SupportedLanguage;
  messages: ConversationMessage[];
  onSendMessage: (text: string) => void;
  onRunScenarioTurn: (scenarioId: string) => void;
  activeScenarioProgress: Record<string, number>;
}

export function ConversationThread({
  language,
  messages,
  onSendMessage,
  onRunScenarioTurn,
  activeScenarioProgress,
}: ConversationThreadProps) {
  const [draft, setDraft] = useState('');
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const scenarios = LOCALIZED_SCENARIOS[language] ?? LOCALIZED_SCENARIOS.hinglish;
  const placeholder = LOCALIZED_TEMPLATES[language].ui.placeholderInput;

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendMessage(draft.trim());
    setDraft('');
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between gap-4 h-full">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Chat with Avni · Mental Wellbeing &amp; Emergency Support
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Talk freely about stress, anxiety, or feelings—or share an emergency &amp; location to unlock Bed Allotment and nearby hospitals.
          </p>
        </div>

        {/* Localized Interactive Demo Scenario Steppers */}
        <div className="flex flex-wrap items-center gap-1.5">
          {scenarios.map((sc) => {
            const step = activeScenarioProgress[sc.id] ?? 0;
            const total = sc.utterances.length;
            const label =
              step === 0
                ? sc.label
                : step < total
                ? `${sc.label} (${step + 1}/${total})`
                : `${sc.label} (Restart)`;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => onRunScenarioTurn(sc.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3 h-3 text-teal-600" />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Spacious Primary Transcript Scroll Region */}
      <div className="flex-1 min-h-[340px] max-h-[460px] overflow-y-auto pr-1.5 space-y-3.5 py-1">
        {messages.map((msg) => {
          const isAvatar = msg.sender === 'avatar';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isAvatar ? 'items-start' : 'items-end'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  isAvatar
                    ? 'bg-slate-100/90 text-slate-800'
                    : 'bg-teal-600 text-white'
                }`}
              >
                {msg.text}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 px-1">
                <span>{isAvatar ? 'Avni' : 'You'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{msg.timestamp}</span>
                {msg.extractedTags && msg.extractedTags.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-teal-700 font-medium">
                      {msg.extractedTags.join(' · ')}
                    </span>
                  </>
                )}
              </div>
            </div>
          );
        })}
        <div ref={scrollEndRef} />
      </div>

      {/* Gentle 24x7 Wellbeing Helpline Note + Hybrid Text Input */}
      <div className="pt-3 border-t border-slate-100 space-y-2.5">
        <p className="text-[11px] text-slate-500">
          Free 24×7 India mental health support: <span className="font-mono font-medium text-slate-700">Tele-MANAS 14416</span> · <span className="font-mono font-medium text-slate-700">Kiran 1800-599-0019</span>
        </p>
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={placeholder}
            className="flex-1 px-4 py-3 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:bg-white transition-colors"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="inline-flex items-center gap-1.5 px-5 py-3 text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-40 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
