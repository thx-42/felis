import type { PersonCardDetail } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { useUndoable, YesNo } from "./undoable.tsx";
import { verify } from "./verify.ts";

type Fact = PersonCardDetail["facts"][number];

function groups(card: PersonCardDetail) {
  const map = new Map<string, Fact[]>();
  for (const fact of card.facts) {
    const key = fact.sourceDocPath ?? `:${fact.source}`;
    map.set(key, [...(map.get(key) ?? []), fact]);
  }
  return [...map];
}

/** The Sources tab: each file or origin, and what it brought to the card. */
export function CardSources({
  workspaceId,
  card,
}: {
  workspaceId: string;
  card: PersonCardDetail;
}) {
  const { t } = useTranslation("people");
  const client = useQueryClient();
  const names = new Map(card.documents.map((doc) => [doc.path, doc.name]));
  const { waiting, choose, undo, error } = useUndoable(async (id, yes) => {
    await verify(workspaceId, { kind: "fact", id, cardId: card.id }, yes);
    await client.invalidateQueries({ queryKey: ["people-cards", workspaceId] });
  });
  const list = groups(card);
  if (!list.length) return <p className="t3 text-sm">{t("sources.empty")}</p>;
  return (
    <div className="flex flex-col gap-2.5">
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {list.map(([key, facts]) => {
        const path = key.startsWith(":") ? null : key;
        const title = path
          ? (names.get(path) ?? path.split("/").at(-1))
          : key.slice(1);
        return (
          <section key={key} className="card flex gap-3.5 p-4">
            {path ? (
              <span
                aria-hidden="true"
                className="block h-[38px] w-[30px] flex-none rounded-[5px] bg-[repeating-linear-gradient(180deg,var(--ink)_0_6px,var(--ink-3)_6px_7px)]"
              />
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {title}
                </span>
                {path ? (
                  <RouterLink
                    className="btn btn-sm btn-ghost no-underline"
                    params={{ workspaceId }}
                    to="/w/$workspaceId/library"
                    search={{ tab: "files", file: path }}
                  >
                    {t("sources.open")}
                  </RouterLink>
                ) : null}
              </div>
              {facts.map((fact) => (
                <div
                  key={fact.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-1.5 text-[13.5px]"
                >
                  <span className="t2 w-40 flex-none">{fact.key}</span>
                  <span
                    className={`min-w-0 flex-1 wrap-anywhere ${fact.confirmed ? "" : "text-warn"}`}
                  >
                    {fact.value}
                  </span>
                  {fact.confirmed ? (
                    <span className="t3 text-xs">{t("sources.sure")}</span>
                  ) : (
                    <YesNo
                      name={`${card.name} · ${fact.key}`}
                      waiting={waiting[fact.id]}
                      onChoose={(yes) => choose(fact.id, yes)}
                      onUndo={() => undo(fact.id)}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
