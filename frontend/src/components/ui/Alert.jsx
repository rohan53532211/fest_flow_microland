import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

const ICONS = { error: AlertCircle, success: CheckCircle2, info: Info };

/** Friendly message box. `children` is shown exactly as given (e.g. the service's error text). */
export default function Alert({ type = 'info', title, children }) {
  const Icon = ICONS[type];
  return (
    <div className={`alert alert--${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon size={18} />
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  );
}
