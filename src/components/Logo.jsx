import { Sparkles } from 'lucide-react';

export default function Logo({ size = 'md' }) {
  return (
    <span className={`logo ${size === 'lg' ? 'logo--lg' : ''}`}>
      <span className="logo-mark">
        <Sparkles size={size === 'lg' ? 24 : 20} strokeWidth={2.4} />
      </span>
      <span className="logo-text">
        Fest<span>Flow</span>
      </span>
    </span>
  );
}
