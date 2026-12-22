import { connectDb, connectQueue } from "./connect.ts";
import { consume } from "./queue.ts";
import { createStore } from "./store.ts";

const db = await connectDb();
const { connection, channel } = await connectQueue();
connection.on("close", () => process.exit(1));
await consume(channel, createStore(db).record);
console.log("Worker is ready.");

for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, async () => {
  connection.removeAllListeners("close");
  await connection.close();
  await db.end();
});
