import { BrandMark } from './BrandMark';

interface IdleScreenProps {
  closing: boolean;
}

export function IdleScreen({ closing }: IdleScreenProps) {
  return (
    <div className={`intro idle${closing ? ' closing' : ''}`} aria-hidden="true">
      <div className="intro-fx" />
      <BrandMark />
      <div className="intro-hint">Toca o pulsa una tecla para volver</div>
    </div>
  );
}
