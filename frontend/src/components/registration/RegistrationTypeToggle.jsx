import { User, UsersRound } from 'lucide-react';

const OPTIONS = [
  { value: 'individual', label: 'Individual', icon: User },
  { value: 'team', label: 'Team', icon: UsersRound },
];

/** Two-option switch: Individual / Team. Options the event doesn't allow are disabled. */
export default function RegistrationTypeToggle({ value, onChange, allowsIndividual, allowsTeam }) {
  const allowed = { individual: allowsIndividual, team: allowsTeam };
  return (
    <div className="segmented" role="radiogroup" aria-label="Registration type">
      {OPTIONS.map(({ value: option, label, icon: Icon }) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          className={value === option ? 'active' : ''}
          disabled={!allowed[option]}
          onClick={() => onChange(option)}
        >
          <Icon size={15} /> {label}
        </button>
      ))}
    </div>
  );
}
