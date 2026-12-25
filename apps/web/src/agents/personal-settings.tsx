import type { AgentDetail } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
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
    <Row
      title={t("profile.worksIn")}
      text={
        error ? (
          <span role="alert" className="text-danger">
            {error instanceof ApiError ? error.message : t("edit.saveFailed")}
          </span>
        ) : (
          t("profile.worksInHint")
        )
      }
      aside={
        <MultiSelect
          className="m-stsel"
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
      }
    />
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
    <Row
      title={t("profile.answersOthers")}
      text={
        set.error ? (
          <span role="alert" className="text-danger">
            {set.error instanceof ApiError
              ? set.error.message
              : t("edit.saveFailed")}
          </span>
        ) : (
          t("profile.answersOthersHint")
        )
      }
      aside={
        <Switch
          label={t("profile.answersOthers")}
          checked={answersOthers}
          disabled={set.isPending}
          onChange={(on) => set.mutate(on)}
        />
      }
    />
  );
}

/** What a personal agent's owner alone decides of it: who it answers, and where it acts. */
export function PersonalSettings({
  detail,
}: {
  detail: AgentDetail & { personal: Personal };
}) {
  const { places, answersOthers } = detail.personal;
  return (
    <Box>
      <AnswersOthers agentId={detail.id} answersOthers={answersOthers} />
      <WorksIn agentId={detail.id} places={places} />
    </Box>
  );
}
