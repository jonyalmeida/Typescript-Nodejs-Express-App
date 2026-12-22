import type { ConfirmChannel } from "amqplib";
import { SearchEvent, type Publish } from "./types.ts";

export const QUEUE = "places.searched";
export const FAILED = "places.searched.failed";

export async function declareQueues(channel: ConfirmChannel) {
  await channel.assertQueue(FAILED, { durable: true });
  await channel.assertQueue(QUEUE, { durable: true, deadLetterExchange: "", deadLetterRoutingKey: FAILED });
}

export const publisher = (channel: ConfirmChannel): Publish => (event) =>
  new Promise((resolve, reject) => { channel.sendToQueue(QUEUE, Buffer.from(JSON.stringify(event)), { persistent: true, contentType: "application/json" }, (error) => (error ? reject(error) : resolve())); });

/** Messages are confirmed only after they're saved. A message that fails twice moves to the failed queue. */
export async function consume(channel: ConfirmChannel, save: (event: SearchEvent) => Promise<unknown>) {
  await channel.prefetch(10);
  return channel.consume(QUEUE, async (message) => {
    if (!message) return;
    try {
      await save(SearchEvent.parse(JSON.parse(message.content.toString())));
      channel.ack(message);
    } catch (error) {
      console.error("Couldn't save an event:", (error as Error).message);
      channel.nack(message, false, !message.fields.redelivered);
    }
  });
}
