import type pg from "pg";
import type { PopularPlace, Store } from "./types.ts";

const MIN_CONFIDENCE = 8;

export function createStore(db: pg.Pool): Store {
  return {
    /** Counts each confident place once per event. Returns false for a repeat delivery. */
    async record({ id, places }) {
      const good = [...new Map(places.filter((p) => p.confidence >= MIN_CONFIDENCE).map((p) => [p.id, p])).values()].sort((a, b) => (a.id < b.id ? -1 : 1));
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        const { rowCount } = await client.query("INSERT INTO seen_events (id) VALUES ($1) ON CONFLICT DO NOTHING", [id]);
        if (rowCount) {
          // Sorted rows are always locked in the same order, so workers can't deadlock.
          await client.query(
            `INSERT INTO places (id, name, lat, lng, times_seen)
             SELECT id, name, lat, lng, 1 FROM unnest($1::text[], $2::text[], $3::float8[], $4::float8[]) AS p (id, name, lat, lng)
             ON CONFLICT (id) DO UPDATE SET times_seen = places.times_seen + 1, name = excluded.name`,
            [good.map((p) => p.id), good.map((p) => p.name), good.map((p) => p.lat), good.map((p) => p.lng)]);
          await client.query("DELETE FROM seen_events WHERE seen_at < now() - interval '7 days'");
        }
        await client.query("COMMIT");
        return Boolean(rowCount);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
    },
    async popular(limit, offset) {
      const { rows } = await db.query<PopularPlace>(`SELECT id, name, lat, lng, times_seen::int AS "timesSeen" FROM places ORDER BY times_seen DESC, id LIMIT $1 OFFSET $2`, [limit, offset]);
      return rows;
    },
  };
}
