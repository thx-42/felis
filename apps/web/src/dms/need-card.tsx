import type { AgentAppearance, PanelNeed } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toolView } from "../chat/tool-view.ts";
import { mentionsOf } from "../chat/use-draft.ts";
import { useThreadActions } from "../chat/use-thread.ts";
import { Dither } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { useDecide } from "../panel/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Face } from "../shell/faces.tsx";
import { Button } from "../ui/button.tsx";

type Asker = { name: string; appearance: AgentAppearance };
type Place = { workspaceId: string; threadId: string };

/** Something that waits for one's answer, washed with the colour of who asks. */
export function NeedCard({
  agent,
  place,
  hue,
  title,
  children,
}: {
  agent?: Asker;
  /** The conversation it was asked in, opened from the asker's name. */
  place?: Place;
  hue?: number;
  title: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation("dms");
  const who = agent ? (
    <>
      <Face who={{ ...agent, handle: agent.name }} size={38} />
      <span>
        <b>{agent.name}</b> {t("needsYou")}
      </span>
    </>
  ) : null;
  return (
    <div className="m-need" style={skin({ h: hue ?? agent?.appearance.hue })}>
      <Dither />
      {who && place ? (
        <Link
          className="m-hdn no-underline"
          to="/w/$workspaceId/t/$threadId"
          params={{ workspaceId: place.workspaceId, threadId: place.threadId }}
        >
          {who}
        </Link>
      ) : null}
      {who && !place ? <div className="m-hdn">{who}</div> : null}
      <h3 className="wrap-anywhere">{title}</h3>
      {children}
    </div>
  );
}

function Failure({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="text-sm text-danger">
      {errorText(error)}
    </p>
  ) : null;
}

type Question = Extract<PanelNeed, { kind: "question" }>;

function OpenLink({ need, label }: { need: Question; label: string }) {
  return (
    <div className="m-two">
      <Link
        className="m-bt m-go no-underline"
        to="/w/$workspaceId/t/$threadId"
        params={{ workspaceId: need.workspaceId, threadId: need.threadId }}
      >
        {label}
      </Link>
    </div>
  );
}

/** A question: one press on an answer sends it. The rest is answered in the conversation. */
export function QuestionNeed({ need }: { need: Question }) {
  const { t } = useTranslation("panel");
  const { post } = useThreadActions(need.threadId);
  const cache = useQueryClient();
  const answer = useMutation({
    mutationFn: (option: string) => post(option, mentionsOf(option, [], [])),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["panel"] }),
  });
  const { card } = need;
  const quick =
    card && !card.multiple && !card.looks && card.options.length > 0;
  return (
    <NeedCard
      agent={need.agent}
      place={need}
      title={card?.question ?? need.question}
    >
      {quick ? (
        <div className="m-opts">
          {card.options.map((option, index) => (
            <button
              key={option}
              type="button"
              className="m-opt"
              disabled={answer.isPending}
              onClick={() => answer.mutate(option)}
            >
              <i aria-hidden="true">{index + 1}</i>
              <span>
                {option}
                {card.details?.[index] ? (
                  <small>{card.details[index]}</small>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <OpenLink need={need} label={t("answer")} />
      )}
      <Failure error={answer.error} />
    </NeedCard>
  );
}

type Approval = Extract<PanelNeed, { kind: "approval" }>;

/** A permission, whole: nothing is allowed half read. */
export function ApprovalNeed({ need }: { need: Approval }) {
  const { t } = useTranslation(["panel", "chat"]);
  const decide = useDecide();
  const { call } = need;
  const doubt = call.guard ?? call.confirmation;
  const careful = call.guard !== undefined;
  const answer = (decision: "allow" | "deny") =>
    decide.mutate({ need, decision });
  return (
    <NeedCard
      agent={need.agent}
      place={need}
      title={t("approval", { name: need.agent.name })}
    >
      <div className="m-mail">
        <div className="m-pap max-h-60 overflow-y-auto wrap-anywhere whitespace-pre-wrap">
          <small>{toolView(call).name}</small>
          {call.summary}
        </div>
        {doubt ? <p className="text-sm text-warn">{doubt}</p> : null}
        <Failure error={decide.error} />
        <div className="m-two">
          <Button
            size="key"
            variant={careful ? "accent" : "secondary"}
            disabled={decide.isPending}
            onClick={() => answer("deny")}
          >
            {t("deny")}
          </Button>
          <Button
            size="key"
            variant={careful ? "secondary" : "accent"}
            disabled={decide.isPending}
            onClick={() => answer("allow")}
          >
            {careful ? t("chat:approval.anyway") : t("allow")}
          </Button>
        </div>
      </div>
    </NeedCard>
  );
}
