import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { markArrival } from "../onboarding/arrival.ts";
import { useMe } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { Choose, Cover } from "./cover.tsx";
import { useAdoption } from "./state.ts";
import { AdoptionTalk } from "./talk.tsx";

/** The first run: one adopts a cat, and it asks the rest (D-406). */
export function AdoptionPage() {
  const { t } = useTranslation("adoption");
  const { state, change, forget } = useAdoption(t("choose.defaultName"));
  const space = useSpace();
  const user = useMe().data?.user;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function enter() {
    const { threadId } = state;
    if (space === undefined || threadId === undefined) return;
    markArrival(localStorage);
    forget();
    await queryClient.invalidateQueries();
    await navigate({
      to: "/w/$workspaceId/t/$threadId",
      params: { workspaceId: space.id, threadId },
    });
  }

  if (state.stage === "cover")
    return <Cover onStart={() => change({ stage: "choose" })} />;
  if (state.stage === "choose")
    return (
      <Choose
        name={state.name}
        hue={state.hue}
        onChange={change}
        onAdopt={() =>
          change({
            stage: "talk",
            step: "name",
            lines: [
              {
                mine: false,
                text: t("talk.hello", { name: state.name.trim() }),
              },
              { mine: false, text: t("talk.askName") },
            ],
          })
        }
      />
    );
  if (space === undefined || user === undefined) return null;
  return (
    <AdoptionTalk
      workspaceId={space.id}
      displayName={user.displayName}
      state={state}
      change={change}
      onEnter={() => void enter()}
    />
  );
}
