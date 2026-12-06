import { Loader2 } from 'lucide-react';

export default function LoadingState({ message = 'Loading…', fullscreen = false }) {
  return (
    <div className={`loading-state ${fullscreen ? 'loading-state--fullscreen' : ''}`} role="status">
      <Loader2 size={30} className="spin" color="var(--color-primary)" />
      <span>{message}</span>
    </div>
  );
}
