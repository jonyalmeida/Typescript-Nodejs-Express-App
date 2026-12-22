import { readFile } from "node:fs/promises";
import { connect as amqpConnect } from "amqplib";
import pg from "pg";
import { declareQueues } from "./queue.ts";

export function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. See .env.example.`);
  return value;
}

export async function connectDb(url = env("DATABASE_URL")) {
  const db = new pg.Pool({ connectionString: url });
  const client = await db.connect();
  try {
    await client.query("SELECT pg_advisory_lock(54021)");
    await client.query(await readFile(new URL("../migrations/001_places.sql", import.meta.url), "utf8"));
  } finally {
    await client.query("SELECT pg_advisory_unlock(54021)");
    client.release();
  }
  return db;
}

export async function connectQueue(url = env("AMQP_URL")) {
  const connection = await amqpConnect(url);
  const channel = await connection.createConfirmChannel();
  await declareQueues(channel);
  return { connection, channel };
}
