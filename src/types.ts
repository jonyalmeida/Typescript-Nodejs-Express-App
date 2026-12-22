import { z } from "zod";

export const Place = z.object({ id: z.string(), name: z.string(), lat: z.number(), lng: z.number(), confidence: z.number() });
export type Place = z.infer<typeof Place>;

export const SearchEvent = z.object({ id: z.uuid(), places: z.array(Place) });
export type SearchEvent = z.infer<typeof SearchEvent>;

export type FindPlaces = (query: string) => Promise<Place[]>;
export interface Cache { get(key: string): Promise<string | null>; set(key: string, value: string, seconds: number): Promise<unknown> }
export type Publish = (event: SearchEvent) => Promise<void>;
export interface PopularPlace { id: string; name: string; lat: number; lng: number; timesSeen: number }
export interface Store { record(event: SearchEvent): Promise<boolean>; popular(limit: number, offset: number): Promise<PopularPlace[]> }
