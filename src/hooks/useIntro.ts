import { useCallback, useEffect, useRef, useState } from 'react';

interface IntroApi {
  visible: boolean;
  closing: boolean;
  hint: string | null;
  skip: () => void;
}

function playIntroSound(ctx: AudioContext, at: number): void {
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, at);
  master.gain.exponentialRampToValueAtTime(0.5, at + 0.04);
  master.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
  master.connect(ctx.destination);

  const notes = [
    { f0: 150, f1: 110, t: 0, dur: 0.9, vol: 0.4 },
    { f0: 92, f1: 68, t: 0.32, dur: 1.2, vol: 0.55 },
  ];

  notes.forEach((note) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'sawtooth';
    filter.type = 'lowpass';
    filter.frequency.value = 780;
    osc.frequency.setValueAtTime(note.f0, at + note.t);
    osc.frequency.exponentialRampToValueAtTime(note.f1, at + note.t + note.dur);
    gain.gain.setValueAtTime(0.0001, at + note.t);
    gain.gain.exponentialRampToValueAtTime(note.vol, at + note.t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + note.t + note.dur);
    osc.connect(gain).connect(filter).connect(master);
    osc.start(at + note.t);
    osc.stop(at + note.t + note.dur + 0.05);
  });

  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const noiseGain = ctx.createGain();
  const noiseFilter = ctx.createBiquadFilter();
  noiseGain.gain.value = 0.22;
  noiseFilter.type = 'lowpass';
  noiseFilter.frequency.value = 520;
  noise.connect(noiseFilter).connect(noiseGain).connect(master);
  noise.start(at);
}

interface IntroAudio {
  stop: () => void;
}

function startIntroAudio(
  startMs: number,
  onPlay: () => void,
): IntroAudio | null {
  const win = window as typeof window & { webkitAudioContext?: typeof AudioContext };
  const AudioCtor = win.AudioContext ?? win.webkitAudioContext;
  if (!AudioCtor) return null;

  let ctx: AudioContext;
  try {
    ctx = new AudioCtor();
  } catch {
    return null;
  }

  let played = false;
  let stopped = false;

  const schedule = () => {
    if (played || stopped || ctx.state !== 'running') return;
    played = true;
    const hold = Math.max(0, 1.15 - (performance.now() - startMs) / 1000);
    playIntroSound(ctx, ctx.currentTime + hold);
    onPlay();
  };

  const removeUnlock = () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    window.removeEventListener('touchstart', unlock);
  };

  const unlock = () => {
    const promise = ctx.resume();
    if (promise && promise.then) promise.then(schedule).catch(() => undefined);
    else schedule();
    removeUnlock();
  };

  if (ctx.state === 'running') {
    schedule();
  } else {
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchstart', unlock, { passive: true });
  }

  return {
    stop: () => {
      stopped = true;
      removeUnlock();
      try {
        if (ctx.state !== 'closed') void ctx.close();
      } catch {
        // ignore
      }
    },
  };
}

export function useIntro(): IntroApi {
  const [visible, setVisible] = useState(true);
  const [closing, setClosing] = useState(false);
  const [hint, setHint] = useState<string | null>('Toca para activar el sonido');
  const finishRef = useRef<() => void>(() => undefined);

  const skip = useCallback(() => {
    finishRef.current();
  }, []);

  useEffect(() => {
    let disposed = false;
    let finished = false;
    let closeTimer = 0;

    const start = performance.now();
    const audio = startIntroAudio(start, () => {
      if (!disposed) setHint(null);
    });
    if (!audio) setHint(null);

    const finish = () => {
      if (disposed || finished) return;
      finished = true;
      window.clearTimeout(closeTimer);
      audio?.stop();
      setVisible(false);
      setClosing(false);
    };

    finishRef.current = () => {
      if (disposed || finished) return;
      setClosing(true);
      window.clearTimeout(closeTimer);
      closeTimer = window.setTimeout(finish, 380);
    };

    const autoTimer = window.setTimeout(() => finishRef.current(), 4200);

    return () => {
      disposed = true;
      window.clearTimeout(autoTimer);
      window.clearTimeout(closeTimer);
      audio?.stop();
    };
  }, []);

  return { visible, closing, hint, skip };
}
