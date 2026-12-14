import { useEffect } from 'react';
import { BrandMark } from './BrandMark';

interface IntroProps {
  closing: boolean;
  hint: string | null;
  onSkip: () => void;
}

export function Intro({ closing, hint, onSkip }: IntroProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        onSkip();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onSkip]);

  return (
    <div className={`intro${closing ? ' closing' : ''}`} role="presentation">
      <div className="intro-fx" />
      <BrandMark />
      {hint && <div className="intro-hint">{hint}</div>}
      <button className="intro-skip" type="button" onClick={onSkip}>
        Saltar
      </button>
    </div>
  );
}
