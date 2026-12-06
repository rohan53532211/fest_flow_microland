import { RotateCcw } from 'lucide-react';
import { categoryStyle } from '../../utils/categories';
import { formatDate } from '../../utils/format';

/**
 * Date / category / availability filters. Stateless: the parent page holds
 * `filters` and passes `onChange(partialUpdate)`.
 */
export default function FilterPanel({ filters, onChange, onReset, dates, categories, hasActiveFilters }) {
  return (
    <>
      <div className="toolbar-row">
        <select
          className="select filter-select"
          value={filters.date}
          onChange={(e) => onChange({ date: e.target.value })}
          aria-label="Filter by date"
        >
          <option value="">All dates</option>
          {dates.map((date) => (
            <option key={date} value={date}>
              {formatDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}
            </option>
          ))}
        </select>

        <label className="toggle">
          <input
            type="checkbox"
            checked={filters.onlyAvailable}
            onChange={(e) => onChange({ onlyAvailable: e.target.checked })}
          />
          <span className="toggle-track" />
          Only events with seats
        </label>

        {hasActiveFilters && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onReset}>
            <RotateCcw size={14} /> Reset filters
          </button>
        )}
      </div>

      <div className="chip-row" role="group" aria-label="Filter by category">
        <button
          type="button"
          className={`chip ${filters.category === '' ? 'active' : ''}`}
          onClick={() => onChange({ category: '' })}
        >
          All categories
        </button>
        {categories.map((category) => {
          const { icon: Icon } = categoryStyle(category);
          return (
            <button
              type="button"
              key={category}
              className={`chip ${filters.category === category ? 'active' : ''}`}
              onClick={() => onChange({ category: filters.category === category ? '' : category })}
              aria-pressed={filters.category === category}
            >
              <Icon size={14} /> {category}
            </button>
          );
        })}
      </div>
    </>
  );
}
