import { findingsCardSchema } from "@felis/shared";
import { eq, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";

export function settleFinding(db: Database, id: string, confirmed: boolean) {
  for (const row of db
    .select({ id: message.id, card: message.card })
    .from(message)
    .where(
      sql`json_extract(${message.card}, '$.kind') = 'findings' AND instr(${message.card}, ${id}) > 0`,
    )
    .all()) {
    const card = findingsCardSchema.parse(row.card);
    for (const item of card.items)
      if (item.id === id) item.status = confirmed ? "confirmed" : "rejected";
    db.update(message).set({ card }).where(eq(message.id, row.id)).run();
  }
}
