import { OSM_STANDARD } from '@nolli/core';
import { describe, expect, it } from 'vitest';
import {
  FailureTracker,
  isFresh,
  MAX_ATTEMPTS,
  retryDelay,
  RETRY_BASE_MS,
  TILE_MAX_AGE_MS,
  TileLoader,
  type StoredTile,
  type TileBlobStore,
} from './tileStore';

function memoryStore(initial: Record<string, StoredTile> = {}) {
  const data = new Map(Object.entries(initial));
  const store: TileBlobStore & { data: Map<string, StoredTile>; cleared: number } = {
    data,
    cleared: 0,
    read: async (key) => data.get(key) ?? null,
    write: (key, tile) => void data.set(key, tile),
    clear: async () => {
      store.cleared += 1;
      data.clear();
    },
  };
  return store;
}

function image(status = 200, type = 'image/png', body = 'png'): Response {
  return new Response(body, { status, headers: { 'content-type': type } });
}

const bitmap = () => ({ close() {} }) as unknown as ImageBitmap;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(responses: (url: string) => Response | Promise<Response>, stored = {}) {
  let clock = 1_000_000;
  const urls: string[] = [];
  const timers: { callback: () => void; ms: number }[] = [];
  const store = memoryStore(stored);
  let redraws = 0;
  const loader = new TileLoader(OSM_STANDARD, () => (redraws += 1), {
    fetch: async (url) => {
      urls.push(url);
      return responses(url);
    },
    now: () => clock,
    createBitmap: async () => bitmap(),
    store,
    setTimer: (callback, ms) => timers.push({ callback, ms }),
    clearTimer: () => {},
  });
  return {
    loader,
    urls,
    timers,
    store,
    advance: (ms: number) => (clock += ms),
    redraws: () => redraws,
  };
}

describe('failure backoff', () => {
  it('doubles the delay and gives up after MAX_ATTEMPTS', () => {
    const tracker = new FailureTracker();
    expect(tracker.canTry('a', 0)).toBe(true);
    const first = tracker.record('a', 0);
    expect(first).toBe(RETRY_BASE_MS);
    expect(tracker.canTry('a', RETRY_BASE_MS - 1)).toBe(false);
    expect(tracker.canTry('a', RETRY_BASE_MS)).toBe(true);
    expect(tracker.record('a', 0)).toBe(retryDelay(2));
    tracker.record('a', 0);
    expect(tracker.gaveUp('a')).toBe(false);
    tracker.record('a', 0);
    expect(tracker.gaveUp('a')).toBe(true);
    expect(tracker.canTry('a', 1e12)).toBe(false);
  });

  it('forgets a tile once it loads', () => {
    const tracker = new FailureTracker();
    tracker.record('a', 0);
    tracker.succeed('a');
    expect(tracker.canTry('a', 0)).toBe(true);
  });

  it('does not re-request a failed tile on every frame', async () => {
    const t = setup(() => image(503));
    for (let frame = 0; frame < 5; frame += 1) {
      t.loader.beginFrame();
      t.loader.request(14, 1, 1);
      await flush();
    }
    expect(t.urls).toHaveLength(1);
    expect(t.timers).toHaveLength(1);
    expect(t.timers[0]!.ms).toBeGreaterThanOrEqual(RETRY_BASE_MS);
  });

  it('retries after the delay, then gives up', async () => {
    const t = setup(() => image(503));
    for (let attempt = 0; attempt < MAX_ATTEMPTS + 3; attempt += 1) {
      t.loader.request(14, 1, 1);
      await flush();
      t.advance(120_000);
    }
    expect(t.urls).toHaveLength(MAX_ATTEMPTS);
  });

  it('does not retry a 404', async () => {
    const t = setup(() => image(404));
    t.loader.request(14, 1, 1);
    await flush();
    t.advance(120_000);
    t.loader.request(14, 1, 1);
    await flush();
    expect(t.urls).toHaveLength(1);
    expect(t.timers).toHaveLength(0);
  });

  it('asks for a redraw when the retry delay passes', async () => {
    const t = setup(() => image(503));
    t.loader.request(14, 1, 1);
    await flush();
    const before = t.redraws();
    t.timers[0]!.callback();
    expect(t.redraws()).toBe(before + 1);
  });
});

describe('what is stored and drawn', () => {
  it('rejects non-image 200 responses and does not store them', async () => {
    const t = setup(() => image(200, 'text/html', '<html>blocked</html>'));
    t.loader.request(14, 1, 1);
    await flush();
    expect(t.store.data.size).toBe(0);
    expect(t.loader.lookup(14, 1, 1)).toBeNull();
  });

  it('does not store an image that fails to decode', async () => {
    const store = memoryStore();
    const loader = new TileLoader(OSM_STANDARD, () => {}, {
      fetch: async () => image(),
      createBitmap: async () => {
        throw new Error('bad image');
      },
      store,
      setTimer: () => {},
    });
    loader.request(14, 1, 1);
    await flush();
    expect(store.data.size).toBe(0);
  });

  it('stores a good tile with a timestamp and draws it', async () => {
    const t = setup(() => image());
    t.loader.request(14, 1, 1);
    await flush();
    expect(t.store.data.get('14/1/1')?.storedAt).toBe(1_000_000);
    expect(t.loader.lookup(14, 1, 1)?.source).toBeNull();
  });
});

describe('expiry', () => {
  const blob = new Blob(['png']);

  it('classifies fresh and stale copies', () => {
    expect(isFresh({ blob, storedAt: 0 }, TILE_MAX_AGE_MS - 1)).toBe(true);
    expect(isFresh({ blob, storedAt: 0 }, TILE_MAX_AGE_MS)).toBe(false);
    expect(isFresh({ blob, storedAt: 10_000_000 }, 0)).toBe(false);
  });

  it('uses a fresh stored copy without fetching', async () => {
    const t = setup(() => image(), { '14/1/1': { blob, storedAt: 1_000_000 - 1000 } });
    t.loader.request(14, 1, 1);
    await flush();
    expect(t.urls).toHaveLength(0);
    expect(t.loader.lookup(14, 1, 1)).not.toBeNull();
  });

  it('refetches and rewrites an expired copy', async () => {
    const t = setup(() => image(), {
      '14/1/1': { blob, storedAt: 1_000_000 - TILE_MAX_AGE_MS - 1 },
    });
    t.loader.request(14, 1, 1);
    await flush();
    expect(t.urls).toHaveLength(1);
    expect(t.store.data.get('14/1/1')?.storedAt).toBe(1_000_000);
  });

  it('clearCache empties the store and allows failed tiles to load again', async () => {
    let ok = false;
    const t = setup(() => (ok ? image() : image(503)));
    t.loader.request(14, 1, 1);
    await flush();
    ok = true;
    await t.loader.clearCache();
    expect(t.store.cleared).toBe(1);
    t.loader.request(14, 1, 1);
    await flush();
    expect(t.loader.lookup(14, 1, 1)).not.toBeNull();
  });
});

describe('queue', () => {
  it('fetches nearest tiles first and drops queued tiles on the next frame', async () => {
    const pending: (() => void)[] = [];
    const t = setup(
      () => new Promise<Response>((resolve) => pending.push(() => resolve(image()))),
    );
    // Six active slots fill with the first six requests; the rest queue.
    for (let x = 0; x < 6; x += 1) t.loader.request(14, x, 0, 100 + x);
    await flush();
    t.loader.request(14, 10, 0, 5);
    t.loader.request(14, 11, 0, 1);
    t.loader.request(14, 12, 0, 3);
    t.loader.beginFrame();
    t.loader.request(15, 20, 0, 2);
    t.loader.request(15, 21, 0, 1);
    while (pending.length) {
      pending.shift()!();
      await flush();
    }
    expect(t.urls.slice(6)).toEqual([
      'https://tile.openstreetmap.org/15/21/0.png',
      'https://tile.openstreetmap.org/15/20/0.png',
    ]);
  });
});
