import { z } from "zod";

/* What the 地點 row holds, on the Add/Edit form and on the ✨ quick add card.
   trip = one of this trip's places (attach = a new address for it); new = a place to create;
   item = an old activity-only address; none = no place yet. */
export const PinSchema = z.object({
  lat: z.number().finite().nullable(), lng: z.number().finite().nullable(),
  address: z.string().trim().max(160).nullable(), area: z.string().trim().max(60).nullable(),
});
const Src = z.enum(["trip", "map", "here", "typed"]).optional();
export const PlaceValueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("trip"), id: z.string().uuid(), attach: PinSchema.optional(), src: Src }),
  z.object({ kind: z.literal("new"), name: z.string().trim().max(120), pin: PinSchema.nullable(), src: Src, far: z.number().optional() }),
  z.object({ kind: z.literal("item"), address: z.string().trim().max(160) }),
]);
export type Pin = z.infer<typeof PinSchema>;
export type PlaceValue = z.infer<typeof PlaceValueSchema>;
export type PlaceSrc = "trip" | "map" | "here" | "typed";

/** Read the hidden form field; anything unreadable counts as "no place". */
export function parsePlaceValue(raw: unknown): PlaceValue {
  try { const r = PlaceValueSchema.safeParse(typeof raw === "string" ? JSON.parse(raw) : raw); return r.success ? r.data : { kind: "none" }; }
  catch { return { kind: "none" }; }
}
