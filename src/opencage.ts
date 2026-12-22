import { z } from "zod";
import type { FindPlaces } from "./types.ts";

export class ProviderError extends Error {}

const Reply = z.object({
  features: z.array(z.object({
    geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
    properties: z.object({ formatted: z.string(), confidence: z.number() }),
  })),
});

export function openCage(key: string, request: typeof fetch = fetch): FindPlaces {
  return async (query) => {
    const url = new URL("https://api.opencagedata.com/geocode/v1/geojson");
    url.search = new URLSearchParams({ q: query, key, limit: "20", no_annotations: "1" }).toString();
    try {
      const response = await request(url, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new ProviderError(`OpenCage answered ${response.status}`);
      return Reply.parse(await response.json()).features.map(({ geometry: { coordinates: [lng, lat] }, properties }) => ({
        id: `${lat.toFixed(5)},${lng.toFixed(5)}`, name: properties.formatted, lat, lng, confidence: properties.confidence,
      }));
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      // The URL holds the API key, so only the kind of failure is kept.
      throw new ProviderError(`OpenCage request failed: ${(error as Error).name}`);
    }
  };
}
