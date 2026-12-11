import { useCallback, useEffect, useRef, useState } from 'react';

export interface AvatarVideoProps {
  isSpeaking: boolean;
}

const IDLE_VIDEO_SRC = '/assets/aistudio/idle_27eefa31.mp4';
const TALKING_VIDEO_SRC = '/assets/aistudio/talking_3c730ca3.mp4';
const POSTER_SRC = '/assets/aistudio/idle_poster_v2.jpg';

const CROSSFADE_STOP_DELAY_MS = 300;

export function AvatarVideo({ isSpeaking }: AvatarVideoProps) {
  const idleVideoRef = useRef<HTMLVideoElement | null>(null);
  const talkingVideoRef = useRef<HTMLVideoElement | null>(null);
  const isSpeakingRef = useRef(isSpeaking);
  const stopTalkingTimerRef = useRef<number | null>(null);
  const autoplayBlockedRef = useRef(false);

  const [idleFailed, setIdleFailed] = useState(false);
  const [talkingFailed, setTalkingFailed] = useState(false);
  const [idleReady, setIdleReady] = useState(false);
  const [talkingReady, setTalkingReady] = useState(false);

  isSpeakingRef.current = isSpeaking;

  const clearStopTalkingTimer = useCallback(() => {
    if (stopTalkingTimerRef.current !== null) {
      window.clearTimeout(stopTalkingTimerRef.current);
      stopTalkingTimerRef.current = null;
    }
  }, []);

  const safePlay = useCallback((video: HTMLVideoElement | null, onBlocked?: () => void) => {
    if (!video) return;
    video.muted = true;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        onBlocked?.();
      });
    }
  }, []);

  // Start idle continuously on mount, handle autoplay fallback, and pause/resume on visibilitychange
  useEffect(() => {
    const idleVideo = idleVideoRef.current;
    const talkingVideo = talkingVideoRef.current;

    const removeUnlockListeners = () => {
      window.removeEventListener('pointerdown', handleUserUnlock);
      window.removeEventListener('touchstart', handleUserUnlock);
      window.removeEventListener('keydown', handleUserUnlock);
    };

    const handleUserUnlock = () => {
      autoplayBlockedRef.current = false;
      removeUnlockListeners();
      if (document.hidden) return;
      safePlay(idleVideoRef.current);
      if (isSpeakingRef.current) {
        safePlay(talkingVideoRef.current);
      }
    };

    const registerAutoplayRetry = () => {
      if (autoplayBlockedRef.current) return;
      autoplayBlockedRef.current = true;
      window.addEventListener('pointerdown', handleUserUnlock, { passive: true });
      window.addEventListener('touchstart', handleUserUnlock, { passive: true });
      window.addEventListener('keydown', handleUserUnlock, { passive: true });
    };

    if (idleVideo && idleVideo.readyState >= 2) setIdleReady(true);
    if (talkingVideo && talkingVideo.readyState >= 2) setTalkingReady(true);

    if (!document.hidden) {
      safePlay(idleVideo, registerAutoplayRetry);
      if (isSpeakingRef.current) {
        safePlay(talkingVideo, registerAutoplayRetry);
      }
    }

    const handleVisibilityChange = () => {
      const idle = idleVideoRef.current;
      const talking = talkingVideoRef.current;

      if (document.hidden) {
        clearStopTalkingTimer();
        idle?.pause();
        talking?.pause();
      } else {
        safePlay(idle, registerAutoplayRetry);
        if (isSpeakingRef.current) {
          safePlay(talking, registerAutoplayRetry);
        } else if (talking) {
          talking.pause();
          try {
            talking.currentTime = 0;
          } catch {
            // Ignore seek before metadata ready
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearStopTalkingTimer();
      removeUnlockListeners();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      idleVideo?.pause();
      talkingVideo?.pause();
    };
  }, [clearStopTalkingTimer, safePlay]);

  // Synchronize talking playback & crossfade lifecycle with isSpeaking
  useEffect(() => {
    const idleVideo = idleVideoRef.current;
    const talkingVideo = talkingVideoRef.current;

    clearStopTalkingTimer();

    // Ensure idle keeps running underneath whenever tab is visible
    if (!document.hidden && idleVideo && idleVideo.paused && !idleFailed) {
      safePlay(idleVideo);
    }

    if (!talkingVideo || talkingFailed) return;

    if (isSpeaking) {
      try {
        talkingVideo.currentTime = 0;
      } catch {
        // Ignore seek if metadata not loaded yet
      }
      if (!document.hidden) {
        safePlay(talkingVideo);
      }
    } else {
      // Let talking keep playing until the 250ms crossfade finishes, then pause & reset
      stopTalkingTimerRef.current = window.setTimeout(() => {
        stopTalkingTimerRef.current = null;
        if (!isSpeakingRef.current && talkingVideoRef.current) {
          talkingVideoRef.current.pause();
          try {
            talkingVideoRef.current.currentTime = 0;
          } catch {
            // Ignore seek before metadata ready
          }
        }
      }, CROSSFADE_STOP_DELAY_MS);
    }

    return () => {
      clearStopTalkingTimer();
    };
  }, [isSpeaking, idleFailed, talkingFailed, clearStopTalkingTimer, safePlay]);

  const showTalking = isSpeaking && !talkingFailed && talkingReady;
  const showIdle = !idleFailed && idleReady;

  return (
    <div
      className={`relative isolate mx-auto w-[min(90vw,100%)] sm:w-auto sm:h-[min(65vh,720px)] xl:h-[min(68vh,720px)] max-w-full aspect-[9/16] rounded-[24px] overflow-hidden border-2 bg-slate-100 shadow-[0_10px_40px_rgba(0,180,170,0.18)] transition-colors duration-200 [transform:translateZ(0)] ${
        isSpeaking ? 'border-teal-300' : 'border-teal-200'
      }`}
    >
      {/* Static poster frame (first frame of idle_27eefa31.mp4) shown while loading and on video fallback */}
      <img
        src={POSTER_SRC}
        alt="Avni, Vanya Care Companion Avatar"
        className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none [image-rendering:auto] [transform:translateZ(0)] [backface-visibility:hidden]"
      />

      {/* Idle video layer — always mounted, muted, plays smoothly underneath so crossfade never flashes */}
      <video
        ref={idleVideoRef}
        src={IDLE_VIDEO_SRC}
        poster={POSTER_SRC}
        muted
        playsInline
        loop
        preload="auto"
        aria-hidden="true"
        onLoadedData={() => setIdleReady(true)}
        onCanPlay={() => setIdleReady(true)}
        onError={() => setIdleFailed(true)}
        className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[250ms] ease-in-out pointer-events-none will-change-[opacity] [image-rendering:auto] [transform:translateZ(0)] [backface-visibility:hidden] ${
          showIdle ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Talking video layer — always mounted, muted, smoothly crossfaded over idle on speech */}
      <video
        ref={talkingVideoRef}
        src={TALKING_VIDEO_SRC}
        poster={POSTER_SRC}
        muted
        playsInline
        loop
        preload="auto"
        aria-hidden="true"
        onLoadedData={() => setTalkingReady(true)}
        onCanPlay={() => setTalkingReady(true)}
        onError={() => setTalkingFailed(true)}
        className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-[250ms] ease-in-out pointer-events-none will-change-[opacity] [image-rendering:auto] [transform:translateZ(0)] [backface-visibility:hidden] ${
          showTalking ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
