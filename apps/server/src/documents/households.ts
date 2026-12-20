import { eq } from "drizzle-orm";
import { card, cardFact } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { maySeeCard, viewerOf } from "../people/card-access.ts";
import { type CardActor, logCardChange } from "../people/card-log.ts";
import type { CardRow } from "../people/card-rows.ts";
import { insertCircle, listCircles } from "../people/card-store.ts";
import { authorize } from "../permissions/authorize.ts";
import { entities, personName } from "./entities.ts";

export function couple(name: string) {
  return personName(name).value.startsWith("couple:");
}

function addresses(actor: CardActor, row: CardRow) {
  const values = new Map<string, string>();
  for (const { key, value } of actor.db
    .select()
    .from(cardFact)
    .where(eq(cardFact.cardId, row.id))
    .all()) {
    const found = entities(value, row.id, key).find(
      (item) => item.kind === "address",
    );
    if (found)
      values.set(found.value, `${found.label} ${found.value.slice(-5)}`);
    else if (
      /adresse|address|domicile/i.test(key) &&
      /\d+\s+\p{L}+\s+\p{L}+/u.test(value)
    )
      values.set(value.toLowerCase().trim().replace(/\s+/gu, " "), value);
  }
  return values;
}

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
  const existing = circles.find(
    (c) =>
      c.id !== initial.id &&
      c.name === name &&
      c.createdByMemberId === actor.memberId,
  );
  if (!existing && movable.length < 2) return;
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

export function groupHouseholds(
  actor: CardActor,
  owner: string | null,
  rows: CardRow[],
  linked: Set<string>,
) {
  if (
    !owner ||
    !linked.size ||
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
  const here = people.filter((r) => linked.has(r.id));
  for (const row of here) {
    const family = personName(row.name).family;
    for (const [key, label] of addresses(actor, row)) {
      const matches = people.filter(
        (other) =>
          (linked.has(other.id) ||
            ((couple(row.name) || couple(other.name)) &&
              family &&
              family === personName(other.name).family)) &&
          addresses(actor, other).has(key),
      );
      group({ ...actor, agent: {} }, matches, label);
    }
  }
}
