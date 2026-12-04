/**
 * Offline copies of public course content (course structure and lessons).
 *
 * Every successful content GET is stored in Cache Storage under `hanyu-lessons-v1`; the service
 * worker serves the same cache (NetworkFirst) when the device is offline. When no service worker
 * is active (dev, tests, first visit) the client falls back to the cache itself.
 * Only public, non-personal data is stored here — never progress or tokens.
 */
import { ApiError, apiGet } from './api';

export const CONTENT_CACHE = 'hanyu-lessons-v1';
const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

const hasCaches = () => typeof window !== 'undefined' && 'caches' in window;
const url = (path: string) => new URL(`${BASE}${path}`, window.location.origin).toString();

export interface Cached<T> {
  data: T;
  fromCache: boolean;
}

async function store(path: string, data: unknown): Promise<void> {
  if (!hasCaches()) return;
  try {
    const cache = await caches.open(CONTENT_CACHE);
    await cache.put(url(path), new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    /* storage full or blocked — offline copy is best effort */
  }
}

export async function readCached<T>(path: string): Promise<T | null> {
  if (!hasCaches()) return null;
  try {
    const hit = await (await caches.open(CONTENT_CACHE)).match(url(path));
    return hit ? ((await hit.json()) as T) : null;
  } catch {
    return null;
  }
}

/** GET public content; on network failure return the saved copy if there is one. */
export async function contentGet<T>(path: string, signal?: AbortSignal): Promise<Cached<T>> {
  try {
    const data = await apiGet<T>(path, { signal });
    void store(path, data);
    return { data, fromCache: false };
  } catch (e) {
    if (e instanceof ApiError && (e.code === 'NETWORK' || e.code === 'TIMEOUT')) {
      const cached = await readCached<T>(path);
      if (cached) return { data: cached, fromCache: true };
    }
    throw e;
  }
}

export async function isCached(path: string): Promise<boolean> {
  return (await readCached(path)) !== null;
}

/** Explicit "download for offline": fetch and store each lesson; reports progress. */
export async function downloadLessons(codes: string[], onProgress?: (done: number) => void): Promise<number> {
  let done = 0;
  for (const code of codes) {
    await contentGet(`/api/v1/lessons/${code}`);
    done += 1;
    onProgress?.(done);
  }
  return done;
}

/** Explicit download of arbitrary public content paths (e.g. the whole dictionary). */
export async function downloadPaths(paths: string[]): Promise<number> {
  for (const p of paths) await contentGet(p);
  return paths.length;
}
