import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createApp } from "../src/app.ts";
import { openCage, ProviderError } from "../src/opencage.ts";
import { createSearch } from "../src/search.ts";
import type { Place, SearchEvent } from "../src/types.ts";

const paris: Place = { id: "48.85889,2.32004", name: "Paris, France", lat: 48.85889, lng: 2.32004, confidence: 9 };

function setup(over: Partial<Parameters<typeof createSearch>[0]> = {}) {
  const saved = new Map<string, string>(), events: SearchEvent[] = [], asked: string[] = [];
  const search = createSearch({
    find: async (q) => { asked.push(q); return [paris]; },
    cache: { get: async (k) => saved.get(k) ?? null, set: async (k, v) => { saved.set(k, v); } },
    publish: async (e) => { events.push(e); }, warn: () => {}, ...over,
  });
  return { search, events, asked };
}

test("a repeat search comes from the cache", async () => {
  const { search, asked, events } = setup();
  assert.deepEqual(await search("Paris"), [paris]);
  assert.deepEqual(await search("  PARIS "), [paris]);
  assert.deepEqual(asked, ["paris"]);
  assert.equal(events.length, 2, "both searches still count");
});

test("simultaneous searches share one provider request", async () => {
  const { search, asked } = setup();
  await Promise.all([search("Paris"), search("paris"), search("paris")]);
  assert.equal(asked.length, 1);
});

test("search still works when the cache and queue are down", async () => {
  const down = async () => { throw new Error("down"); };
  const { search } = setup({ cache: { get: down, set: down }, publish: down });
  assert.deepEqual(await search("Paris"), [paris]);
});

test("a provider failure isn't cached", async () => {
  let fail = true;
  const { search } = setup({ find: async () => { if (fail) throw new ProviderError("503"); return [paris]; } });
  await assert.rejects(search("Paris"));
  fail = false;
  assert.deepEqual(await search("Paris"), [paris]);
});

test("the provider gets an escaped query, and its key never reaches an error", async () => {
  let asked = "";
  const reply = { features: [{ geometry: { coordinates: [2.32004, 48.85889] }, properties: { formatted: "Paris, France", confidence: 9 } }] };
  const find = openCage("secret-key", (async (url: URL) => { asked = url.searchParams.get("q")!; return Response.json(reply); }) as typeof fetch);
  assert.deepEqual(await find("a&key=b"), [paris]);
  assert.equal(asked, "a&key=b");
  const broken = openCage("secret-key", (async (url: URL) => { throw new TypeError(`failed ${url}`); }) as typeof fetch);
  await assert.rejects(broken("x"), (e: Error) => e instanceof ProviderError && !e.message.includes("secret-key"));
});

test("HTTP: good, bad and failing requests", async (t) => {
  let failing = false;
  const app = createApp(async () => { if (failing) throw new ProviderError("down"); return [paris]; }, { popular: async (limit, offset) => [{ ...paris, timesSeen: limit + offset }] }, { perMinute: 7 });
  const server = app.listen(0);
  t.after(() => server.close());
  t.mock.method(console, "error", () => {});
  const get = (path: string) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
  assert.deepEqual(await (await get("/v2/search?q=paris")).json(), [paris]);
  for (const bad of ["/v2/search", "/v2/search?q=pa", "/v2/places/popular?limit=1000"]) assert.equal((await get(bad)).status, 400, bad);
  assert.equal((await (await get("/v2/places/popular?limit=5&offset=2")).json())[0].timesSeen, 7);
  assert.equal((await get("/nope")).status, 404);
  failing = true;
  assert.equal((await get("/v2/search?q=paris")).status, 502);
  assert.equal((await get("/v2/search?q=paris")).status, 429);
  assert.equal((await get("/health")).status, 200);
});
