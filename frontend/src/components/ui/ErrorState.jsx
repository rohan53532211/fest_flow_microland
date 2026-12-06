import { RotateCcw, WifiOff } from 'lucide-react';
import EmptyState from './EmptyState';

/** Full-section error with a retry button, for when nothing could be loaded at all. */
export default function ErrorState({ title = "Couldn't load this page", message, onRetry }) {
  return (
    <EmptyState
      icon={WifiOff}
      title={title}
      message={message}
      action={onRetry && (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          <RotateCcw size={16} /> Try again
        </button>
      )}
    />
  );
}
