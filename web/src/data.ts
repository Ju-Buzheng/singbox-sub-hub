// Session-scoped stale-while-revalidate data cache shared by the tabs.
//
// Interface: `useData(key, path)` returns `{ data, error, reload }` where
// `data === null` means "first load still in flight" (render a loading state,
// not the empty state). Cached data survives tab unmounts, so switching back
// renders instantly while a background fetch revalidates it. `setData` writes
// a known-fresh payload (e.g. a mutation response) into the cache; `invalidate`
// drops one key or everything. The cache is cleared on UNAUTHORIZED_EVENT so a
// new login never renders the previous session's data.

import { useCallback, useEffect, useState } from "react";
import { api, UNAUTHORIZED_EVENT } from "./api";

interface Entry {
  data: unknown;
  error: string;
  /** In-flight fetch, shared by all subscribers (also dedupes StrictMode double-effects). */
  promise: Promise<void> | null;
  /** Bumped by setData/invalidate so a stale in-flight fetch cannot overwrite newer data. */
  version: number;
  listeners: Set<() => void>;
}

const entries = new Map<string, Entry>();

// Clear once per session expiry, independent of which tabs are mounted.
window.addEventListener(UNAUTHORIZED_EVENT, () => invalidate());

function entry(key: string): Entry {
  let e = entries.get(key);
  if (!e) {
    e = { data: null, error: "", promise: null, version: 0, listeners: new Set() };
    entries.set(key, e);
  }
  return e;
}

function notify(e: Entry) {
  for (const listener of e.listeners) listener();
}

function fetchEntry(key: string, path: string): Promise<void> {
  const e = entry(key);
  if (e.promise) return e.promise;
  const version = e.version;
  const promise = api<unknown>(path)
    .then((data) => {
      if (e.version === version) {
        e.data = data;
        e.error = "";
      }
    })
    .catch((err: unknown) => {
      if (e.version === version) {
        e.error = err instanceof Error ? err.message : String(err);
      }
    })
    .finally(() => {
      e.promise = null;
      notify(e);
    });
  e.promise = promise;
  return promise;
}

/** Write a known-fresh payload into the cache, superseding any in-flight fetch. */
export function setData(key: string, data: unknown): void {
  const e = entry(key);
  e.version += 1;
  e.data = data;
  e.error = "";
  notify(e);
}

/** Drop cached data so the next read fetches anew. Omit `key` to clear everything. */
export function invalidate(key?: string): void {
  if (key === undefined) {
    for (const e of entries.values()) {
      e.version += 1;
      e.data = null;
      e.error = "";
      notify(e);
    }
    return;
  }
  const e = entries.get(key);
  if (!e) return;
  e.version += 1;
  e.data = null;
  e.error = "";
  notify(e);
}

/** Start fetching without subscribing a component (used to warm tabs after login). */
export function prefetch(key: string, path: string): void {
  void fetchEntry(key, path);
}

export interface Data<T> {
  /** null = first load still in flight; render a loading state, not the empty state. */
  data: T | null;
  error: string;
  /** Fetch the latest data; resolves when the fetch settles (errors land in `error`). */
  reload: () => Promise<void>;
}

export function useData<T>(key: string, path: string): Data<T> {
  const [, bump] = useState(0);

  useEffect(() => {
    const e = entry(key);
    const listener = () => bump((n) => n + 1);
    e.listeners.add(listener);
    void fetchEntry(key, path);
    return () => {
      e.listeners.delete(listener);
    };
  }, [key, path]);

  const reload = useCallback(() => fetchEntry(key, path), [key, path]);
  const e = entry(key);
  return { data: e.data as T | null, error: e.error, reload };
}
