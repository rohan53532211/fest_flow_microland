import { X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { initials } from '../../utils/format';
import SearchBar from '../ui/SearchBar';

/**
 * Searchable checklist of participants for team registration.
 * Controlled: the parent owns `selectedIds` and receives `onToggle(id)`.
 * It does NOT enforce team-size limits; the engine validates those.
 */
export default function TeamMemberPicker({ candidates, selectedIds, onToggle }) {
  const [search, setSearch] = useState('');
  const byId = useMemo(() => Object.fromEntries(candidates.map((u) => [u.id, u])), [candidates]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? candidates.filter((u) => u.name.toLowerCase().includes(query)) : candidates;
  }, [candidates, search]);

  return (
    <>
      {selectedIds.length > 0 && (
        <div className="selected-members">
          {selectedIds.map((id) => (
            <span className="member-tag" key={id}>
              {byId[id]?.name ?? id}
              <button type="button" onClick={() => onToggle(id)} aria-label={`Remove ${byId[id]?.name ?? id}`}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      <SearchBar value={search} onChange={setSearch} placeholder="Search participants…" />

      <div className="member-list">
        {visible.length === 0 && <span className="field-hint">No participants match "{search}".</span>}
        {visible.map((member) => {
          const isSelected = selectedIds.includes(member.id);
          return (
            <label key={member.id} className={`member-option ${isSelected ? 'selected' : ''}`}>
              <input type="checkbox" checked={isSelected} onChange={() => onToggle(member.id)} />
              <span className="avatar avatar--sm">{initials(member.name)}</span>
              <span className="member-option-text">
                <span className="member-option-name">{member.name}</span>
                <span className="member-option-meta">{member.department || member.email}</span>
              </span>
            </label>
          );
        })}
      </div>
    </>
  );
}
