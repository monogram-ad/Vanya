import { useCallback, useEffect, useRef, useState } from 'react';
import { getLanguageConfig } from '../data/languages';
import { SupportedLanguage } from '../types/coordination';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface WindowWithSpeech extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

export interface UseVoiceAvatarOptions {
  language: SupportedLanguage;
  onFinalTranscript: (transcript: string) => void;
}

const SOFT_FEMALE_VOICE_HINTS = [
  'neerja',
  'swara',
  'heera',
  'aditi',
  'raveena',
  'lekha',
  'veena',
  'kalpana',
  'shruti',
  'pallavi',
  'vani',
  'samantha',
  'karen',
  'tessa',
  'victoria',
  'zira',
  'aria',
  'jenny',
  'google हिन्दी',
  'google uk english female',
  'female',
];

function pickBestSoftFemaleVoice(
  voices: SpeechSynthesisVoice[],
  targetLang: string,
  languageCode: SupportedLanguage
): SpeechSynthesisVoice | undefined {
  if (voices.length === 0) return undefined;

  const langPrefix = targetLang.toLowerCase().split('-')[0];

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    const lang = v.lang.toLowerCase();
    let score = 0;

    if (lang === targetLang.toLowerCase()) score += 45;
    else if (languageCode === 'hinglish' && (lang === 'en-in' || lang === 'hi-in')) score += 42;
    else if (lang.endsWith('-in')) score += 28;
    else if (lang.startsWith(langPrefix)) score += 18;

    if (SOFT_FEMALE_VOICE_HINTS.some((hint) => name.includes(hint))) score += 50;
    if (
      /\b(male|rishi|prabhat|madhur|hemant|david|mark|daniel|alex|george|ravi|kumar|arjun)\b/i.test(
        name
      )
    ) {
      score -= 80;
    }
    if (/natural|online|neural|google/i.test(name)) score += 12;

    return score;
  };

  return [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
}

export function useVoiceAvatar({ language, onFinalTranscript }: UseVoiceAvatarOptions) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [speechRate, setSpeechRate] = useState(0.91);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [speechProgress, setSpeechProgress] = useState(0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [manualVoiceName, setManualVoiceName] = useState<string>('');
  const [voiceModeLabel, setVoiceModeLabel] = useState<string>('Soft Female Voice');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const cadenceTimerRef = useRef<number | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const speakSeqRef = useRef(0);
  const onFinalTranscriptRef = useRef(onFinalTranscript);

  const langConfig = getLanguageConfig(language);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const recognitionSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as WindowWithSpeech).SpeechRecognition ||
        (window as WindowWithSpeech).webkitSpeechRecognition
    );

  useEffect(() => {
    if (!speechSupported) return;
    const loadVoices = () => {
      setVoices(window.speechSynthesis.getVoices());
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, [speechSupported]);

  const activeVoice =
    voices.find((v) => v.name === manualVoiceName) ??
    pickBestSoftFemaleVoice(voices, langConfig.speechLang, language);

  const stopTimers = useCallback(() => {
    if (cadenceTimerRef.current !== null) {
      window.clearInterval(cadenceTimerRef.current);
      cadenceTimerRef.current = null;
    }
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startCadence = useCallback(
    (base = 0.42, expectedDurationMs = 0) => {
      stopTimers();
      let phase = 0;
      cadenceTimerRef.current = window.setInterval(() => {
        phase += 0.52;
        const level = Math.min(
          1,
          Math.max(0.18, base + Math.sin(phase) * 0.22 + (Math.random() - 0.5) * 0.16)
        );
        setAudioLevel(level);
      }, 90);

      if (expectedDurationMs > 0) {
        const startedAt = Date.now();
        setSpeechProgress(0);
        progressTimerRef.current = window.setInterval(() => {
          const elapsed = Date.now() - startedAt;
          const ratio = Math.min(1, elapsed / expectedDurationMs);
          setSpeechProgress((prev) => Math.max(prev, ratio));
        }, 60);
      }
    },
    [stopTimers]
  );

  const stopSpeaking = useCallback(() => {
    speakSeqRef.current += 1;
    if (audioElRef.current) {
      const el = audioElRef.current;
      el.onplay = null;
      el.ontimeupdate = null;
      el.onended = null;
      el.onerror = null;
      el.onpause = null;
      el.pause();
      el.src = '';
      audioElRef.current = null;
    }
    if (speechSupported) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setSpeechProgress(0);
    stopTimers();
  }, [speechSupported, stopTimers]);

  const speakWithBrowserFallback = useCallback(
    (text: string, seq?: number) => {
      if (!speechSupported) {
        setIsSpeaking(false);
        return;
      }
      const mySeq = seq ?? speakSeqRef.current;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = langConfig.speechLang;
      utterance.rate = Math.min(0.95, speechRate);
      utterance.pitch = 1.24; // Soft, gentle feminine timbre
      utterance.volume = 0.82; // Calm, warm, softer vocal delivery

      if (activeVoice) {
        utterance.voice = activeVoice;
        setVoiceModeLabel(`${activeVoice.name} · Soft`);
      } else {
        setVoiceModeLabel('Soft Female Voice');
      }

      const estimatedDurationMs = Math.max(2600, (text.length / 12) * 1000 * (1 / speechRate));

      utterance.onstart = () => {
        if (mySeq !== speakSeqRef.current) return;
        setIsSpeaking(true);
        setSpeechProgress(0);
        startCadence(0.5, estimatedDurationMs);
      };
      utterance.onboundary = (event) => {
        if (mySeq !== speakSeqRef.current) return;
        setAudioLevel(0.62 + Math.random() * 0.28);
        if (typeof event.charIndex === 'number' && text.length > 0) {
          setSpeechProgress(Math.min(1, event.charIndex / text.length));
        }
      };
      utterance.onend = () => {
        if (mySeq !== speakSeqRef.current) return;
        setIsSpeaking(false);
        setSpeechProgress(1);
        stopTimers();
      };
      utterance.onerror = () => {
        if (mySeq !== speakSeqRef.current) return;
        setIsSpeaking(false);
        setSpeechProgress(0);
        stopTimers();
      };

      window.speechSynthesis.speak(utterance);
    },
    [speechSupported, langConfig.speechLang, speechRate, activeVoice, startCadence, stopTimers]
  );

  const speak = useCallback(
    async (text: string) => {
      if (voiceMuted || !text.trim()) return;
      stopSpeaking();
      const mySeq = speakSeqRef.current;

      // Try server-side soft feminine Gemini TTS first
      try {
        const resp = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, language }),
        });

        if (mySeq !== speakSeqRef.current) return;

        if (resp.ok) {
          const data = (await resp.json()) as {
            fallback?: boolean;
            audioBase64?: string;
            mimeType?: string;
          };

          if (!data.fallback && data.audioBase64) {
            const audio = new Audio(
              `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`
            );
            audio.volume = 0.88;
            audio.playbackRate = Math.max(0.85, Math.min(1.15, speechRate + 0.06));
            audioElRef.current = audio;
            setVoiceModeLabel('Avni Studio Voice · Soft Female');

            audio.onplay = () => {
              if (mySeq !== speakSeqRef.current) return;
              const durationMs =
                audio.duration && Number.isFinite(audio.duration)
                  ? audio.duration * 1000
                  : Math.max(3000, (text.length / 13) * 1000);
              setIsSpeaking(true);
              startCadence(0.52, durationMs);
            };
            audio.ontimeupdate = () => {
              if (mySeq !== speakSeqRef.current) return;
              if (audio.duration && Number.isFinite(audio.duration) && audio.duration > 0) {
                setSpeechProgress(Math.min(1, audio.currentTime / audio.duration));
              }
            };
            audio.onended = () => {
              if (mySeq !== speakSeqRef.current) return;
              setIsSpeaking(false);
              setSpeechProgress(1);
              stopTimers();
            };
            audio.onerror = () => {
              if (mySeq !== speakSeqRef.current) return;
              setIsSpeaking(false);
              stopTimers();
              speakWithBrowserFallback(text, mySeq);
            };

            await audio.play();
            return;
          }
        }
      } catch {
        if (mySeq === speakSeqRef.current) {
          setIsSpeaking(false);
          stopTimers();
        }
        // Fallback smoothly to browser soft feminine TTS
      }

      if (mySeq === speakSeqRef.current) {
        speakWithBrowserFallback(text, mySeq);
      }
    },
    [voiceMuted, language, speechRate, stopSpeaking, startCadence, stopTimers, speakWithBrowserFallback]
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped state
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimTranscript('');
    stopTimers();
  }, [stopTimers]);

  const startListening = useCallback(() => {
    setMicError(null);
    if (!recognitionSupported) {
      setMicError('Live microphone dictation is not supported in this browser. Please type below.');
      return;
    }

    stopSpeaking();

    const SpeechCtor =
      (window as WindowWithSpeech).SpeechRecognition ??
      (window as WindowWithSpeech).webkitSpeechRecognition;

    if (!SpeechCtor) {
      setMicError('Speech recognition constructor unavailable.');
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = langConfig.speechLang;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            finalChunk += res[0].transcript;
          } else {
            interim += res[0].transcript;
          }
        }
        setInterimTranscript(interim);
        if (finalChunk.trim()) {
          setInterimTranscript('');
          onFinalTranscriptRef.current(finalChunk.trim());
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (event.error === 'not-allowed') {
          setMicError('Microphone permission blocked. Allow mic access or type below.');
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setMicError(`Voice capture paused (${event.error}). You can type below anytime.`);
        }
        setIsListening(false);
        stopTimers();
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
        stopTimers();
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
      startCadence(0.36, 0);
    } catch {
      setMicError('Unable to start microphone capture. Please use the text input.');
      setIsListening(false);
      stopTimers();
    }
  }, [recognitionSupported, langConfig.speechLang, stopSpeaking, startCadence, stopTimers]);

  useEffect(() => {
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      if (speechSupported) window.speechSynthesis.cancel();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopTimers();
    };
  }, [speechSupported, stopTimers]);

  return {
    isSpeaking,
    isListening,
    voiceMuted,
    setVoiceMuted: (muted: boolean) => {
      setVoiceMuted(muted);
      if (muted) stopSpeaking();
    },
    speechRate,
    setSpeechRate,
    interimTranscript,
    micError,
    clearMicError: () => setMicError(null),
    audioLevel,
    speechProgress,
    voices,
    activeVoiceName: activeVoice?.name ? `${activeVoice.name} · Soft Female` : voiceModeLabel,
    setManualVoiceName,
    speechSupported,
    recognitionSupported,
    speak,
    stopSpeaking,
    startListening,
    stopListening,
  };
}
