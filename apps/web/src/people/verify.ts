import { z } from "@felis/shared";
import { api, apiVoid } from "../lib/api.ts";

/** A fact of a card, or an open question about one, to say true or false. */
export type Checkable = {
  kind: "fact" | "question";
  id: string;
  cardId: string;
};

export async function verify(
  workspaceId: string,
  item: Checkable,
  yes: boolean,
) {
  const cards = `/api/workspaces/${encodeURIComponent(workspaceId)}/people-cards`;
  if (item.kind === "question") {
    await api(
      `${cards}/questions/${encodeURIComponent(item.id)}/answer`,
      z.unknown(),
      {
        method: "POST",
        body: { answer: yes ? "yes" : "no" },
      },
    );
    return;
  }
  const fact = `${cards}/${encodeURIComponent(item.cardId)}/facts/${encodeURIComponent(item.id)}`;
  await apiVoid(`${fact}/${yes ? "confirm" : "reject"}`, { method: "POST" });
}
