import {RotateCcw, RotateCw} from 'lucide-react';
import './camera-controls.css';

export function CameraRotation({value, onChange, disabled = false}: {value: number; onChange: (degrees: number) => void; disabled?: boolean}) {
  return <div className="rotate-view-controls" role="group" aria-label="Rotate view">
    <span>Rotate view</span>
    <button aria-label="Rotate view left" title="Rotate view left 45°" disabled={disabled} onClick={() => onChange((value + 315) % 360)}><RotateCcw size={20}/></button>
    <button aria-label="Rotate view right" title="Rotate view right 45°" disabled={disabled} onClick={() => onChange((value + 45) % 360)}><RotateCw size={20}/></button>
  </div>;
}
