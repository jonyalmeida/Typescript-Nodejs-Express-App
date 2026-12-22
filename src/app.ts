import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import { ProviderError } from "./opencage.ts";
import type { Place, Store } from "./types.ts";

const Search = z.object({ q: z.string().trim().min(3).max(100) });
const Page = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20), offset: z.coerce.number().int().min(0).max(10_000).default(0) });

export function createApp(search: (q: string) => Promise<Place[]>, store: Pick<Store, "popular">, { perMinute = 60 } = {}) {
  const app = express();
  app.use(helmet());
  app.get("/health", (_req, res) => { res.json({ status: "ok" }); });
  app.use(rateLimit({ windowMs: 60_000, limit: perMinute, message: { error: "Too many requests. Try again in a minute." } }));

  app.get("/v2/search", async (req, res) => { res.json(await search(Search.parse(req.query).q)); });
  app.get("/v2/places/popular", async (req, res) => { const { limit, offset } = Page.parse(req.query); res.json(await store.popular(limit, offset)); });

  app.use((_req, res) => { res.status(404).json({ error: "Not found." }); });
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof z.ZodError) { res.status(400).json({ error: `Check ${error.issues[0]?.path.join(".")}: ${error.issues[0]?.message}` }); return; }
    if (error instanceof ProviderError) { console.error(error.message); res.status(502).json({ error: "Place search is unavailable right now." }); return; }
    console.error(error);
    res.status(500).json({ error: "Something went wrong." });
  });
  return app;
}
