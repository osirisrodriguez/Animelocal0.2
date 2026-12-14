import { useCallback, useEffect, useRef, useState } from 'react';

const IDLE_TIMEOUT = 2 * 60 * 1000;

export interface IdleApi {
  visible: boolean;
  closing: boolean;
  close: () => void;
}

export function useIdle(enabled: boolean): IdleApi {
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const visibleRef = useRef(false);
  const closingRef = useRef(false);
  const enabledRef = useRef(enabled);
  const timerRef = useRef(0);
  const closeTimerRef = useRef(0);
  const lastResetRef = useRef(0);

  const resetTimer = useCallback(() => {
    window.clearTimeout(timerRef.current);
    if (!enabledRef.current) return;
    lastResetRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      if (!enabledRef.current || visibleRef.current) return;
      visibleRef.current = true;
      setVisible(true);
      setClosing(false);
    }, IDLE_TIMEOUT);
  }, []);

  const close = useCallback(() => {
    if (!visibleRef.current || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      visibleRef.current = false;
      closingRef.current = false;
      setVisible(false);
      setClosing(false);
      resetTimer();
    }, 380);
  }, [resetTimer]);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      window.clearTimeout(timerRef.current);
      if (visibleRef.current) {
        window.clearTimeout(closeTimerRef.current);
        closingRef.current = false;
        visibleRef.current = false;
        setVisible(false);
        setClosing(false);
      }
      return;
    }
    resetTimer();
  }, [enabled, resetTimer]);

  useEffect(() => {
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];

    const onActivity = (event: Event) => {
      if (visibleRef.current) {
        if (event.cancelable) event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      const now = Date.now();
      if (now - lastResetRef.current < 1000) return;
      lastResetRef.current = now;
      if (enabledRef.current) resetTimer();
    };

    events.forEach((name) =>
      window.addEventListener(name, onActivity, { capture: true, passive: false }),
    );

    return () => {
      events.forEach((name) =>
        window.removeEventListener(name, onActivity, { capture: true }),
      );
    };
  }, [close, resetTimer]);

  useEffect(() => {
    return () => {
      window.clearTimeout(timerRef.current);
      window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  return { visible, closing, close };
}
