import { z } from "zod";

export const draftSchema = z.object({
  id: z.uuid(),
  owner: z.uuid(),
  contact_id: z.uuid(),
  kind: z.enum(["lent", "borrowed", "paid", "covered", "received", "repaid"]),
  amount: z.number().int().positive().max(999999999999),
  day: z.iso.date(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  category: z.string().min(1).max(80),
  description: z.string().max(500),
});
export type Draft = z.infer<typeof draftSchema>;
export const draftPrefix = "hisab-draft-v1:";
const key = (d: Draft) => draftPrefix + d.owner + ":" + d.id;

export function keepDraft(input: unknown, store: Storage = localStorage) {
  const d = draftSchema.parse(input);
  store.setItem(key(d), JSON.stringify(d));
  return d;
}

export function draftsFor(owner: string, store: Storage = localStorage) {
  const items: Draft[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k?.startsWith(draftPrefix + owner + ":")) continue;
    try {
      const d = draftSchema.parse(JSON.parse(store.getItem(k) ?? "null"));
      if (d.owner === owner && key(d) === k) items.push(d);
    } catch {
      /* Ignore damaged records without blocking other drafts. */
    }
  }
  return items.sort((a, b) => a.day.localeCompare(b.day));
}
export function removeDraft(d: Draft, store: Storage = localStorage) {
  store.removeItem(key(d));
}
