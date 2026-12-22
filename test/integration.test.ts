import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import type pg from "pg";
import { connectDb, connectQueue } from "../src/connect.ts";
import { consume, FAILED, publisher, QUEUE } from "../src/queue.ts";
import { createStore } from "../src/store.ts";
import type { Place } from "../src/types.ts";

const place = (id: string, confidence = 9): Place => ({ id, name: id, lat: 1, lng: 2, confidence });
const { TEST_DATABASE_URL: dbUrl, TEST_AMQP_URL: amqpUrl } = process.env;

describe("PostgreSQL", { skip: !dbUrl && "Set TEST_DATABASE_URL" }, () => {
  let db: pg.Pool;
  before(async () => { assert.match(new URL(dbUrl!).pathname, /test/); db = await connectDb(dbUrl); });
  beforeEach(async () => { await db.query("TRUNCATE places, seen_events"); });
  after(() => db.end());

  test("ranks places and ignores unsure matches", async () => {
    const store = createStore(db);
    await store.record({ id: randomUUID(), places: [place("a"), place("b"), place("b"), place("unsure", 3)] });
    await store.record({ id: randomUUID(), places: [place("b")] });
    assert.deepEqual((await store.popular(10, 0)).map((p) => [p.id, p.timesSeen]), [["b", 2], ["a", 1]]);
    assert.deepEqual((await store.popular(1, 1)).map((p) => p.id), ["a"]);
  });
  test("counts a repeated event once", async () => {
    const store = createStore(db), event = { id: randomUUID(), places: [place("a")] };
    assert.deepEqual([await store.record(event), await store.record(event)], [true, false]);
    assert.equal((await store.popular(1, 0))[0]!.timesSeen, 1);
  });
  test("many workers at once don't deadlock or lose counts", async () => {
    const store = createStore(db);
    await Promise.all(Array.from({ length: 40 }, (_, i) => store.record({ id: randomUUID(), places: i % 2 ? [place("a"), place("b")] : [place("b"), place("a")] })));
    assert.deepEqual((await store.popular(2, 0)).map((p) => p.timesSeen), [40, 40]);
  });
});

describe("RabbitMQ", { skip: !amqpUrl && "Set TEST_AMQP_URL" }, () => {
  test("delivers events, retries once, then sets bad ones aside", async () => {
    const { connection, channel } = await connectQueue(amqpUrl);
    try {
      await channel.purgeQueue(QUEUE); await channel.purgeQueue(FAILED);
      const saved: string[] = [];
      let tries = 0;
      const good = { id: randomUUID(), places: [place("a")] }, bad = { id: randomUUID(), places: [] };
      await consume(channel, async (event) => { if (event.id === bad.id) { tries++; throw new Error("no"); } saved.push(event.id); });
      const publish = publisher(channel);
      await publish(bad); await publish(good);
      let failed: Awaited<ReturnType<typeof channel.get>> = false;
      for (let i = 0; i < 50 && !failed; i++) { await sleep(100); failed = await channel.get(FAILED, { noAck: true }); }
      assert.deepEqual(saved, [good.id]);
      assert.equal(tries, 2);
      assert.equal(failed && JSON.parse(failed.content.toString()).id, bad.id);
    } finally { await connection.close(); }
  });
});
