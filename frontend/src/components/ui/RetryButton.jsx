import { RotateCcw } from 'lucide-react';

/** Small "Try again" button used inside alerts. */
export default function RetryButton({ onClick }) {
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={onClick}>
      <RotateCcw size={14} /> Try again
    </button>
  );
}
