import { searchPlaces, type GeocodeResult } from '@nolli/core';
import { useCallback, useRef, useState } from 'react';

export interface PlaceSearch {
  query: string;
  setQuery: (query: string) => void;
  /** null until a search has been run (or after a result is chosen). */
  results: GeocodeResult[] | null;
  searching: boolean;
  error: string | undefined;
  /** Runs the search for the current query. */
  search: () => Promise<void>;
  /** Forgets the results (and any error) without touching the query. */
  clear: () => void;
  /** Puts a chosen place's short name in the query and forgets the results. */
  choose: (place: GeocodeResult) => void;
}

/**
 * Place search shared by the Area panel and the toolbar. Searches happen only when asked for,
 * because the place-search service does not allow searching as the user types, and it asks for
 * at most one request a second.
 */
export function usePlaceSearch(): PlaceSearch {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string>();
  const lastSearch = useRef(0);

  const search = useCallback(async () => {
    if (query.trim() === '') return;
    const wait = lastSearch.current + 1000 - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastSearch.current = Date.now();
    setSearching(true);
    setError(undefined);
    try {
      setResults(await searchPlaces(query, { fetchImpl: (url, init) => fetch(url, init as RequestInit) }));
    } catch (failure) {
      setResults(null);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setSearching(false);
    }
  }, [query]);

  const clear = useCallback(() => {
    setResults(null);
    setError(undefined);
  }, []);

  const choose = useCallback((place: GeocodeResult) => {
    setResults(null);
    setError(undefined);
    setQuery(place.shortName);
  }, []);

  return { query, setQuery, results, searching, error, search, clear, choose };
}
