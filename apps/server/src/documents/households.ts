import { eq } from "drizzle-orm";
import { card, cardFact } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { maySeeCard, viewerOf } from "../people/card-access.ts";
import { type CardActor, logCardChange } from "../people/card-log.ts";
import type { CardRow } from "../people/card-rows.ts";
import { insertCircle, listCircles } from "../people/card-store.ts";
import { sameAddress } from "../people/field-compare.ts";
import type { Field } from "../people/identity-stats.ts";
import { authorize } from "../permissions/authorize.ts";
import { entities, fold, personName } from "./entities.ts";

function factsOf(actor: CardActor, row: CardRow): Field[] {
  return actor.db
    .select({ key: cardFact.key, value: cardFact.value })
    .from(cardFact)
    .where(eq(cardFact.cardId, row.id))
    .all();
}

type Addresses = Map<string, string>;

function addressesOf(fields: readonly Field[], source: string): Addresses {
  const values: Addresses = new Map();
  for (const { key, value } of fields) {
    const found = entities(value, source, key).find(
      (item) => item.kind === "address",
    );
    if (found)
      values.set(found.value, `${found.label} ${found.value.slice(-5)}`);
    else if (
      /adresse|address|domicile/i.test(key) &&
      /\d+\s+\p{L}+\s+\p{L}+/u.test(value)
    )
      values.set(fold(value), value);
  }
  return values;
}

const lives = (addresses: Addresses, at: string) =>
  [...addresses.keys()].some((one) => sameAddress(one, at));

function group(actor: CardActor, rows: CardRow[], address: string) {
  const { db, workspaceId } = actor;
  const circles = listCircles(db, workspaceId);
  const initial = circles[0];
  if (!initial || rows.length < 2) return;
  const movable = rows.filter((row) => row.circleId === initial.id);
  if (!movable.length) return;
  const name = translate(
    workspaceLocale(db, workspaceId),
    "api:people.household",
    { address: address.trim().slice(0, 150) },
  );
  // « 14 rue X » and « 14 rue X 69100 » are one household, not two circles.
  const home = (label: string) => fold(label.slice(label.search(/\d/u)));
  const existing = circles.find(
    (c) =>
      c.id !== initial.id &&
      c.createdByMemberId === actor.memberId &&
      (c.name === name || sameAddress(home(c.name), home(name))),
  );
  if (!existing && movable.length < 2) return;
  // Another household has this address already: the one before, or after.
  if (existing && !rows.some((row) => row.circleId === existing.id)) return;
  const target = existing ?? insertCircle(actor, name);
  for (const row of movable) {
    db.update(card)
      .set({ circleId: target.id })
      .where(eq(card.id, row.id))
      .run();
    logCardChange(actor, {
      objectId: row.id,
      summaryKey: "cardUpdated",
      summaryParams: { name: row.name },
      before: { circleId: initial.id },
      after: { circleId: target.id },
    });
    row.circleId = target.id;
  }
}

/**
 * People of one family at one address are a household. Others are only when
 * this document gives them all that address: the seller of a house and its
 * buyer have it one after the other.
 */
export function groupHouseholds(
  actor: CardActor,
  owner: string | null,
  rows: CardRow[],
  /** What this document says of each card it links. */
  said: ReadonlyMap<string, readonly Field[]>,
) {
  if (
    !owner ||
    !said.size ||
    authorize({
      action: "card.write",
      actorMemberId: actor.memberId,
      targetMemberId: actor.memberId,
    }) !== "allow"
  )
    return;
  const viewer = viewerOf(actor.db, actor.workspaceId, owner);
  const people = rows.filter(
    (r) => r.kind === "person" && maySeeCard(viewer, r),
  );
  const known = new Map<string, Addresses>();
  const addresses = (row: CardRow): Addresses => {
    const cached =
      known.get(row.id) ?? addressesOf(factsOf(actor, row), row.id);
    known.set(row.id, cached);
    return cached;
  };
  for (const row of people.filter((r) => said.has(r.id))) {
    const family = personName(row.name).family;
    const now = addressesOf(said.get(row.id) ?? [], row.id);
    for (const [key, label] of addresses(row)) {
      const matches = people.filter((other) =>
        other.id === row.id
          ? true
          : family && family === personName(other.name).family
            ? lives(addresses(other), key)
            : lives(now, key) &&
              lives(addressesOf(said.get(other.id) ?? [], other.id), key),
      );
      group({ ...actor, agent: {} }, matches, label);
    }
  }
}
