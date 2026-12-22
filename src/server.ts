import { createClient } from "redis";
import { createApp } from "./app.ts";
import { connectDb, connectQueue, env } from "./connect.ts";
import { openCage } from "./opencage.ts";
import { publisher } from "./queue.ts";
import { createSearch } from "./search.ts";
import { createStore } from "./store.ts";

const find = openCage(env("OPENCAGE_KEY"));
const db = await connectDb();
const redis = createClient({ url: env("REDIS_URL"), disableOfflineQueue: true });
redis.on("error", (error: Error) => console.error("Redis:", error.message));
await redis.connect();
const { connection, channel } = await connectQueue();
// Exit if the queue connection drops, so the process manager starts a clean one.
connection.on("close", () => process.exit(1));

const search = createSearch({ find, publish: publisher(channel), cache: { get: (key) => redis.get(key), set: (key, value, seconds) => redis.set(key, value, { EX: seconds }) } });
const port = Number(process.env.PORT ?? 3000);
const server = createApp(search, createStore(db)).listen(port, () => console.log(`Places API on port ${port}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => server.close(async () => {
  connection.removeAllListeners("close");
  await Promise.allSettled([connection.close(), redis.close(), db.end()]);
}));
