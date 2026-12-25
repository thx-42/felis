import { and, count, eq, like, or } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { artifactDatum } from "../db/schema.ts";
import { AppError } from "../errors.ts";

/** Limits of `felis.storage` (D-122). */
export const dataLimits = { valueBytes: 64_000, keys: 1000 } as const;

const keySchema = z.string().min(1).max(200);

/** One call of the page's bridge, as the frame forwards it. */
export const storageCallSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("storage.get"), key: keySchema }),
  z.object({
    method: z.literal("storage.set"),
    key: keySchema,
    value: z.json(),
  }),
  z.object({ method: z.literal("storage.delete"), key: keySchema }),
  z.object({ method: z.literal("storage.list"), prefix: z.string().max(200) }),
]);
export type StorageCall = z.infer<typeof storageCallSchema>;

type Shelf = { artifactId: string; owner: string };

const where = (shelf: Shelf, key: string) =>
  and(
    eq(artifactDatum.artifactId, shelf.artifactId),
    eq(artifactDatum.owner, shelf.owner),
    eq(artifactDatum.key, key),
  );

function setValue(db: Database, shelf: Shelf, key: string, value: unknown) {
  const text = JSON.stringify(value);
  if (Buffer.byteLength(text) > dataLimits.valueBytes) {
    throw new AppError(
      "ARTIFACT_VALUE_TOO_LARGE",
      "artifacts:errors.valueTooLarge",
      {
        params: { max: dataLimits.valueBytes },
      },
    );
  }
  const exists = db.select().from(artifactDatum).where(where(shelf, key)).get();
  const held = db
    .select({ n: count() })
    .from(artifactDatum)
    .where(
      and(
        eq(artifactDatum.artifactId, shelf.artifactId),
        eq(artifactDatum.owner, shelf.owner),
      ),
    )
    .get()?.n;
  if (!exists && (held ?? 0) >= dataLimits.keys) {
    throw new AppError(
      "ARTIFACT_TOO_MANY_KEYS",
      "artifacts:errors.tooManyKeys",
      {
        params: { max: dataLimits.keys },
      },
    );
  }
  db.insert(artifactDatum)
    .values({ ...shelf, key, value: text, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [
        artifactDatum.artifactId,
        artifactDatum.owner,
        artifactDatum.key,
      ],
      set: { value: text, updatedAt: new Date() },
    })
    .run();
  return null;
}

/** Keys starting with `prefix`; LIKE narrows, `startsWith` decides. */
function listKeys(db: Database, shelf: Shelf, prefix: string): string[] {
  return db
    .select({ key: artifactDatum.key })
    .from(artifactDatum)
    .where(
      and(
        eq(artifactDatum.artifactId, shelf.artifactId),
        eq(artifactDatum.owner, shelf.owner),
        like(artifactDatum.key, `${prefix}%`),
      ),
    )
    .all()
    .map((row) => row.key)
    .filter((key) => key.startsWith(prefix))
    .sort();
}

/** Runs one bridge call on a shelf: the shared one, or one human's. */
export function runStorage(db: Database, shelf: Shelf, call: StorageCall) {
  if (call.method === "storage.list") return listKeys(db, shelf, call.prefix);
  if (call.method === "storage.set") {
    return setValue(db, shelf, call.key, call.value);
  }
  if (call.method === "storage.delete") {
    db.delete(artifactDatum).where(where(shelf, call.key)).run();
    return null;
  }
  const row = db
    .select({ value: artifactDatum.value })
    .from(artifactDatum)
    .where(where(shelf, call.key))
    .get();
  return row ? (JSON.parse(row.value) as unknown) : null;
}

/** What one member sees of an artifact's kept data: the shared shelf and their own. */
export function listData(
  db: Database,
  artifactId: string,
  userId: string,
): { scope: "shared" | "me"; key: string; value: unknown }[] {
  return db
    .select({
      owner: artifactDatum.owner,
      key: artifactDatum.key,
      value: artifactDatum.value,
    })
    .from(artifactDatum)
    .where(
      and(
        eq(artifactDatum.artifactId, artifactId),
        or(eq(artifactDatum.owner, "shared"), eq(artifactDatum.owner, userId)),
      ),
    )
    .all()
    .map((row) => ({
      scope: row.owner === "shared" ? ("shared" as const) : ("me" as const),
      key: row.key,
      value: JSON.parse(row.value) as unknown,
    }))
    .sort((left, right) =>
      left.scope === right.scope
        ? left.key.localeCompare(right.key)
        : left.scope === "shared"
          ? -1
          : 1,
    );
}
