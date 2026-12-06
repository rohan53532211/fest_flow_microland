import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

const ICONS = { error: AlertCircle, success: CheckCircle2, info: Info };

/**
 * Friendly message box. `children` is shown exactly as given (e.g. the engine's error text).
 * Optional `action` (e.g. a "Try again" button) is shown on the right.
 */
export default function Alert({ type = 'info', title, children, action }) {
  const Icon = ICONS[type];
  return (
    <div className={`alert alert--${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon size={18} />
      <div className="alert-body">
        {title && <strong>{title}</strong>}
        {children}
      </div>
      {action && <div className="alert-action">{action}</div>}
    </div>
  );
}
