import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card, cardAlias } from "../db/schema.ts";
import type { CardRow } from "./card-rows.ts";
import { parseName } from "./name-parse.ts";

/**
 * A card born from « M. DELMAS » takes the fuller name a later document gives
 * (« DELMAS Pierre »), keeping its civility. Returns the name now shown.
 */
export function fullerCardName(
  db: Database,
  row: CardRow,
  seen: string,
): string {
  const old = parseName(row.name);
  const next = parseName(seen);
  const [was] = old.people;
  const [now] = next.people;
  if (row.kind !== "person" || old.couple || next.couple || !was || !now)
    return row.name;
  if (was.words.length !== 1 || now.words.length < 2) return row.name;
  if (!now.words.includes(was.words[0] ?? "")) return row.name;
  const civility = was.sex && !now.sex ? row.name.split(/\s+/u)[0] : undefined;
  const name = civility ? `${civility} ${seen}` : seen;
  db.insert(cardAlias)
    .values({ cardId: row.id, name: row.name, confirmed: false })
    .onConflictDoNothing()
    .run();
  db.update(card).set({ name }).where(eq(card.id, row.id)).run();
  row.name = name;
  return name;
}
