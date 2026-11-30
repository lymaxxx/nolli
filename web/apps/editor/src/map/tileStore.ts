import {
  TileCache,
  tileKey,
  tileUrl,
  type RasterXYZSource,
  type TileLookup,
} from '@nolli/core';

interface TileCoord {
  z: number;
  x: number;
  y: number;
}

interface QueuedTile extends TileCoord {
  /** Lower is fetched sooner; drawTiles passes the distance from the view centre. */
  priority: number;
}

/** An encoded tile and when it was saved, so old copies can expire. */
export interface StoredTile {
  blob: Blob;
  storedAt: number;
}

export interface TileBlobStore {
  read(key: string): Promise<StoredTile | null>;
  write(key: string, tile: StoredTile): void;
  clear(): Promise<void>;
}

export interface TileLoaderOptions {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  now?: () => number;
  createBitmap?: (blob: Blob) => Promise<ImageBitmap>;
  store?: TileBlobStore;
  /** Used to schedule a redraw when a failed tile becomes retryable. */
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** Stored tiles older than this are fetched again. */
export const TILE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const RETRY_BASE_MS = 2000;
export const RETRY_MAX_MS = 60_000;
/** Attempts per tile before it is left alone until the source changes or the cache is cleared. */
export const MAX_ATTEMPTS = 4;

export function isFresh(tile: StoredTile, now: number, maxAge = TILE_MAX_AGE_MS): boolean {
  return (
    typeof tile.storedAt === 'number' &&
    tile.storedAt <= now + 60_000 &&
    now - tile.storedAt < maxAge
  );
}

export function retryDelay(attempts: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1));
}

/** Per-tile failure memory: exponential backoff, then give up. */
export class FailureTracker {
  private entries = new Map<string, { attempts: number; retryAt: number }>();

  /** `permanent` (e.g. 404) skips the remaining attempts. */
  record(key: string, now: number, permanent = false): number {
    const attempts = permanent ? MAX_ATTEMPTS : (this.entries.get(key)?.attempts ?? 0) + 1;
    const retryAt = attempts >= MAX_ATTEMPTS ? Infinity : now + retryDelay(attempts);
    this.entries.set(key, { attempts, retryAt });
    return retryAt;
  }

  canTry(key: string, now: number): boolean {
    const entry = this.entries.get(key);
    return !entry || now >= entry.retryAt;
  }

  gaveUp(key: string): boolean {
    return (this.entries.get(key)?.attempts ?? 0) >= MAX_ATTEMPTS;
  }

  succeed(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }
}

class HttpFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
  get permanent(): boolean {
    return this.status === 404 || this.status === 403 || this.status === 410 || this.status === 0;
  }
}

const DATABASE_NAME = 'nolli-tile-cache';
const STORE_NAME = 'tiles';
const DATABASE_VERSION = 1;
const MAX_MEMORY_TILES = 512;
const MAX_PENDING = 96;
const MAX_ACTIVE = 6;

let databaseRequest: Promise<IDBDatabase | null> | null = null;

/** IndexedDB survives reloads; if it is unavailable the cache stays in memory. */
function database(): Promise<IDBDatabase | null> {
  databaseRequest ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return databaseRequest;
}

async function readStored(key: string): Promise<StoredTile | null> {
  const db = await database();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
      request.onsuccess = () => {
        // Records written before expiry existed are bare Blobs; treat them as absent.
        const value = request.result as Partial<StoredTile> | undefined;
        resolve(value && value.blob && typeof value.storedAt === 'number' ? (value as StoredTile) : null);
      };
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeStored(key: string, tile: StoredTile): void {
  void database().then((db) => {
    if (!db) return;
    try {
      db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(tile, key);
    } catch {
      // Cache writes are best-effort; drawing must never depend on them.
    }
  });
}

/** Removes every saved tile, e.g. after a bad image was cached or the user asks for fresh tiles. */
export async function clearStoredTiles(): Promise<void> {
  const db = await database();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).clear();
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

const indexedDbStore: TileBlobStore = {
  read: readStored,
  write: writeStored,
  clear: clearStoredTiles,
};

/**
 * Decoded tile cache with a bounded LRU, a small download queue and an
 * IndexedDB copy of the encoded tiles. The HTTP cache also applies.
 *
 * `request` is called every frame for every tile that is missing or only
 * showing a stretched ancestor. Duplicates are cheap; failures back off.
 */
export class TileLoader {
  private memory = new TileCache<ImageBitmap>(MAX_MEMORY_TILES, (image) => image.close());
  private queue: QueuedTile[] = [];
  /** Queued or in flight. */
  private requested = new Set<string>();
  private failures = new FailureTracker();
  private active = 0;
  private generation = 0;
  private retryTimer: unknown = null;
  private readonly fetchTile: NonNullable<TileLoaderOptions['fetch']>;
  private readonly now: () => number;
  private readonly createBitmap: (blob: Blob) => Promise<ImageBitmap>;
  private readonly store: TileBlobStore;
  private readonly setTimer: NonNullable<TileLoaderOptions['setTimer']>;
  private readonly clearTimer: NonNullable<TileLoaderOptions['clearTimer']>;

  constructor(
    private source: RasterXYZSource,
    private readonly onTile: () => void,
    options: TileLoaderOptions = {},
  ) {
    this.fetchTile = options.fetch ?? ((url, init) => fetch(url, init));
    this.now = options.now ?? (() => Date.now());
    this.createBitmap = options.createBitmap ?? ((blob) => createImageBitmap(blob));
    this.store = options.store ?? indexedDbStore;
    this.setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.clearTimer =
      options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  setSource(source: RasterXYZSource): void {
    if (
      source.id === this.source.id &&
      source.urlTemplate === this.source.urlTemplate
    ) {
      this.source = source;
      return;
    }
    this.reset();
    this.source = source;
  }

  lookup(z: number, x: number, y: number): TileLookup<ImageBitmap> | null {
    return this.memory.lookupWithParent(z, x, y);
  }

  /**
   * Call once per frame before the `request` calls: what is still queued is
   * dropped, so the queue only ever holds tiles the current view needs. Downloads
   * already in flight finish and stay cached.
   */
  beginFrame(): void {
    for (const tile of this.queue) this.requested.delete(tileKey(tile.z, tile.x, tile.y));
    this.queue = [];
  }

  request(z: number, x: number, y: number, priority = 0): void {
    if (this.memory.has(z, x, y)) return;
    const key = tileKey(z, x, y);
    if (this.requested.has(key)) return;
    if (!this.failures.canTry(key, this.now())) return;
    this.requested.add(key);
    this.queue.push({ z, x, y, priority });
    if (this.queue.length > MAX_PENDING) {
      this.queue.sort((a, b) => a.priority - b.priority);
      const dropped = this.queue.pop();
      if (dropped) this.requested.delete(tileKey(dropped.z, dropped.x, dropped.y));
    }
    this.pump();
  }

  private pump(): void {
    while (this.active < MAX_ACTIVE && this.queue.length > 0) {
      let best = 0;
      for (let i = 1; i < this.queue.length; i += 1) {
        if (this.queue[i]!.priority < this.queue[best]!.priority) best = i;
      }
      const tile = this.queue.splice(best, 1)[0]!;
      this.active += 1;
      const generation = this.generation;
      const key = tileKey(tile.z, tile.x, tile.y);
      void this.load(tile, generation)
        .then(() => {
          if (generation === this.generation) this.failures.succeed(key);
        })
        .catch((error: unknown) => {
          if (generation !== this.generation) return;
          const permanent = error instanceof HttpFailure && error.permanent;
          const retryAt = this.failures.record(key, this.now(), permanent);
          if (Number.isFinite(retryAt)) this.scheduleRetry(retryAt);
        })
        .finally(() => {
          this.active -= 1;
          this.requested.delete(key);
          this.pump();
        });
    }
  }

  /** Redraws once a failed tile may be tried again; nothing else would trigger a frame. */
  private scheduleRetry(retryAt: number): void {
    if (this.retryTimer !== null) this.clearTimer(this.retryTimer);
    this.retryTimer = this.setTimer(() => {
      this.retryTimer = null;
      this.onTile();
    }, Math.max(0, retryAt - this.now()) + 10);
  }

  private async load(tile: TileCoord, generation: number): Promise<void> {
    const key = tileKey(tile.z, tile.x, tile.y);
    let bitmap: ImageBitmap | null = null;

    const stored = await this.store.read(key);
    if (stored && isFresh(stored, this.now())) {
      try {
        bitmap = await this.createBitmap(stored.blob);
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      const response = await this.fetchTile(tileUrl(this.source, tile.z, tile.x, tile.y), {
        mode: 'cors',
        credentials: 'omit',
      });
      if (!response.ok) throw new HttpFailure(response.status, `HTTP ${response.status}`);
      const type = response.headers.get('content-type') ?? '';
      if (!type.toLowerCase().startsWith('image/')) {
        throw new HttpFailure(0, `Not an image: ${type || 'no content type'}`);
      }
      const blob = await response.blob();
      if (blob.size === 0) throw new HttpFailure(0, 'Empty tile');
      // Decode first: only an image that decodes is worth keeping.
      bitmap = await this.createBitmap(blob);
      if (generation === this.generation) {
        this.store.write(key, { blob, storedAt: this.now() });
      }
    }

    if (generation !== this.generation) {
      bitmap.close();
      return;
    }
    this.memory.set(tile.z, tile.x, tile.y, bitmap);
    this.onTile();
  }

  /** Forgets decoded tiles, failures and the saved copies, so everything is fetched again. */
  async clearCache(): Promise<void> {
    this.reset();
    await this.store.clear();
    this.onTile();
  }

  private reset(): void {
    this.generation += 1;
    this.queue = [];
    this.requested.clear();
    this.failures.clear();
    this.memory.clear();
    if (this.retryTimer !== null) {
      this.clearTimer(this.retryTimer);
      this.retryTimer = null;
    }
  }

  dispose(): void {
    this.reset();
  }
}
