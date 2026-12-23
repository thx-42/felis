import type { AgentDetail } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../lib/api.ts";
import { MultiSelect } from "../ui/multi-select.tsx";
import { WorkspaceFace } from "../ui/workspace-face.tsx";
import { useSetAnswersOthers, useSetWorksIn } from "./queries.ts";

type Personal = NonNullable<AgentDetail["personal"]>;

/** Where it may use its tools and computers, for its owner (D-229). */
function WorksIn({
  agentId,
  places,
}: {
  agentId: string;
  places: Personal["places"];
}) {
  const { t } = useTranslation("agents");
  const set = useSetWorksIn(agentId);
  const saved = places
    .filter((place) => place.allowed && !place.home)
    .map((place) => place.id);
  // Several ticks in a row: each starts from the last one, saved or not yet.
  const [draft, setDraft] = useState<string[]>();
  const error = set.error;
  return (
    <div className="field">
      <label htmlFor="agent-works-in" className="label">
        {t("profile.worksIn")}
      </label>
      <MultiSelect
        id="agent-works-in"
        label={t("profile.worksIn")}
        values={draft ?? saved}
        onChange={(ids) => {
          setDraft(ids);
          set.mutate(ids, { onError: () => setDraft(undefined) });
        }}
        options={places.map((place) => ({
          id: place.id,
          label: place.name,
          fixed: place.home,
          ...(place.home && { hint: t("profile.worksInHome") }),
          icon: (
            <span
              aria-hidden="true"
              className="relative size-6 flex-none overflow-hidden rounded-sm"
            >
              {/* Drawn at the size its cat and emoji are made for, then reduced. */}
              <span className="absolute left-0 top-0 grid size-9 origin-top-left scale-[0.667] place-items-center bg-raised text-sm">
                <WorkspaceFace workspace={place} />
              </span>
            </span>
          ),
        }))}
      />
      <small className="t3 text-xs">{t("profile.worksInHint")}</small>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error instanceof ApiError ? error.message : t("edit.saveFailed")}
        </p>
      ) : null}
    </div>
  );
}

/** Its owner decides whether it answers other humans. */
function AnswersOthers({
  agentId,
  answersOthers,
}: {
  agentId: string;
  answersOthers: boolean;
}) {
  const { t } = useTranslation("agents");
  const set = useSetAnswersOthers(agentId);
  return (
    <>
      <label className="flex items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          className="mt-1 accent-accent"
          checked={answersOthers}
          disabled={set.isPending}
          onChange={(event) => set.mutate(event.target.checked)}
        />
        <span>
          {t("profile.answersOthers")}
          <small className="t3 mt-0.5 block text-xs">
            {t("profile.answersOthersHint")}
          </small>
        </span>
      </label>
      {set.error ? (
        <p role="alert" className="mt-1 text-sm text-danger">
          {set.error instanceof ApiError
            ? set.error.message
            : t("edit.saveFailed")}
        </p>
      ) : null}
    </>
  );
}

/** What a personal agent's owner alone decides of it. */
export function PersonalSettings({ detail }: { detail: AgentDetail }) {
  if (detail.personal === undefined) return null;
  const { places, answersOthers } = detail.personal;
  return (
    <>
      <WorksIn agentId={detail.id} places={places} />
      <AnswersOthers agentId={detail.id} answersOthers={answersOthers} />
    </>
  );
}
