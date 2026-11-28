import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { searchPlaces } from '../services/api';
import type { CoordinateInput, GeocodeSuggestion } from '../types/routing';

interface LocationAutocompleteProps {
  id: string;
  label: string;
  placeholder: string;
  value: CoordinateInput | null;
  onChange: (val: CoordinateInput | null) => void;
  dotColor?: string;
}

export function LocationAutocomplete({
  id,
  label,
  placeholder,
  value,
  onChange,
  dotColor = 'bg-emerald-600',
}: LocationAutocompleteProps) {
  const [query, setQuery] = useState(value?.label ?? '');
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value?.label ?? '');
  }, [value]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (value && trimmed === value.label) {
      return;
    }
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearchError(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      setIsLoading(true);
      setSearchError(null);
      try {
        const results = await searchPlaces(trimmed);
        setSuggestions(results);
        setIsOpen(true);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Search failed');
        setSuggestions([]);
      } finally {
        setIsLoading(false);
      }
    }, 280);

    return () => window.clearTimeout(timer);
  }, [query, value]);

  function handleSelect(item: GeocodeSuggestion) {
    setQuery(item.label);
    setSuggestions([]);
    setIsOpen(false);
    onChange({ lat: item.lat, lng: item.lng, label: item.label });
  }

  function handleClear() {
    setQuery('');
    setSuggestions([]);
    setIsOpen(false);
    onChange(null);
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-3 h-2 w-2 rounded-full ${dotColor}`}
        />
        <input
          id={id}
          aria-label={label}
          type="text"
          value={query}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (value) onChange(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setIsOpen(false);
          }}
          className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder-slate-400 transition focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
        />
        {isLoading ? (
          <Loader2 className="absolute right-2.5 h-4 w-4 animate-spin text-slate-400" />
        ) : query ? (
          <button
            type="button"
            onClick={handleClear}
            aria-label={`Clear ${label}`}
            className="absolute right-2 rounded p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {searchError && (
        <p className="mt-1 text-xs text-red-600">{searchError}</p>
      )}

      {isOpen && suggestions.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {suggestions.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handleSelect(item)}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-slate-700 transition hover:bg-slate-100"
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
                <span className="truncate">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
