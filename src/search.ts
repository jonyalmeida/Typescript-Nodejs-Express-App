import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Place, type Cache, type FindPlaces, type Publish } from "./types.ts";

const DAY = 86_400;
export const normalize = (query: string) => query.trim().replace(/\s+/g, " ").toLowerCase();

interface Deps { find: FindPlaces; cache: Cache; publish: Publish; warn?: (message: string, error: unknown) => void }

/**
 * Looks in the cache first, then asks the provider. The cache and queue are helpers:
 * if either one is down, people still get their results.
 */
export function createSearch({ find, cache, publish, warn = console.warn }: Deps) {
  const running = new Map<string, Promise<Place[]>>();

  async function load(query: string) {
    const key = `places:v1:${query}`;
    try {
      const saved = await cache.get(key);
      if (saved) return z.array(Place).parse(JSON.parse(saved));
    } catch (error) { warn("Cache read failed", error); }

    const places = await find(query);
    await cache.set(key, JSON.stringify(places), DAY).catch((error: unknown) => warn("Cache write failed", error));
    return places;
  }

  return async (input: string) => {
    const query = normalize(input);
    // People searching for the same thing at the same moment share one request.
    let pending = running.get(query);
    if (!pending) {
      pending = load(query).finally(() => running.delete(query));
      running.set(query, pending);
    }
    const places = await pending;
    if (places.length) await publish({ id: randomUUID(), places }).catch((error: unknown) => warn("Publishing failed", error));
    return places;
  };
}
