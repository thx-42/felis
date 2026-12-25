import { type AgentAppearance, agentAppearanceSchema } from "@felis/shared";
import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Box, Pill } from "../kit/bits.tsx";
import { Crown } from "../kit/crown.tsx";
import { Row } from "../kit/row.tsx";
import { useMe } from "../onboarding/queries.ts";

/* Small scenes of Felis with example data, drawn with its real pieces. */

const looks = {
  ada: { hue: 195, pattern: "solid" },
  sora: { hue: 275, pattern: "stripes" },
  nox: { hue: 50, pattern: "spots" },
  milo: { hue: 140, pattern: "solid" },
} as const;

type CastHandle = keyof typeof looks;

const appearances = Object.fromEntries(
  Object.entries(looks).map(([handle, look]) => [
    handle,
    agentAppearanceSchema.parse(look),
  ]),
) as Record<CastHandle, AgentAppearance>;

function Cast({ handle, size = 30 }: { handle: CastHandle; size?: number }) {
  return (
    <CatAvatar
      seed={handle}
      kind="agent"
      appearance={appearances[handle]}
      size={size}
    />
  );
}

/** The person reading the card plays themself in the example. */
function useViewer() {
  const { t } = useTranslation("chat");
  const user = useMe().data?.user;
  return {
    name: user?.displayName ?? t("workspaceCard.demo.you"),
    face: (
      <MemberAvatar
        member={{
          handle: user?.handle ?? "you",
          kind: "human",
          appearance: user?.appearance ?? undefined,
          avatarUrl: user?.avatarUrl ?? null,
        }}
        size={30}
      />
    ),
  };
}

function Scene({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" inert className="m-pvw">
      {children}
    </div>
  );
}

function CastRow({ handle, chief }: { handle: CastHandle; chief?: boolean }) {
  const { t } = useTranslation("chat");
  return (
    <Row
      lead={<Cast handle={handle} />}
      title={
        <>
          {t(`workspaceCard.demo.cast.${handle}.name`)} {chief && <Crown />}
        </>
      }
      text={t(`workspaceCard.demo.cast.${handle}.role`)}
    />
  );
}

export function AgentsPreview() {
  return (
    <Scene>
      <Box>
        <CastRow handle="ada" />
        <CastRow handle="nox" />
        <CastRow handle="milo" />
      </Box>
    </Scene>
  );
}

const rich = { b: <strong /> };

export function RoomPreview() {
  const { t } = useTranslation("chat");
  const viewer = useViewer();
  return (
    <Scene>
      <small className="text-right text-xs text-ink-3">{viewer.name}</small>
      <div className="m-b m-me m-last justify-self-end">
        @ada {t("workspaceCard.demo.ask")}
      </div>
      <small className="text-xs text-ink-3">
        {t("tool.memory.added", { text: t("workspaceCard.demo.memory") })}
      </small>
      <div className="flex items-end gap-2">
        <Cast handle="ada" size={26} />
        <div className="m-b m-last">
          <Trans t={t} i18nKey="workspaceCard.demo.answer" components={rich} />{" "}
          @sora
          {t("workspaceCard.demo.handoff")}
        </div>
      </div>
      <div className="flex items-end gap-2">
        <Cast handle="sora" size={26} />
        <div className="m-b m-last">
          <Trans t={t} i18nKey="workspaceCard.demo.reply" components={rich} />
        </div>
      </div>
    </Scene>
  );
}

export function TasksPreview() {
  const { t } = useTranslation("chat");
  const viewer = useViewer();
  const task = (
    key: "followUp" | "quote" | "homepage" | "research",
    face: ReactNode,
    doing: boolean,
  ) => (
    <Row
      lead={face}
      title={t(`workspaceCard.demo.tasks.${key}`)}
      aside={
        <Pill tone={doing ? "accent" : "plain"}>
          {t(doing ? "workspaceCard.demo.doing" : "workspaceCard.demo.todo")}
        </Pill>
      }
    />
  );
  return (
    <Scene>
      <Box>
        {task("homepage", <Cast handle="milo" />, true)}
        {task("research", <Cast handle="sora" />, true)}
        {task("quote", <Cast handle="nox" />, false)}
        {task("followUp", viewer.face, false)}
      </Box>
    </Scene>
  );
}

export function TeamPreview() {
  const { t } = useTranslation("chat");
  return (
    <Scene>
      <Box title={t("workspaceCard.demo.group")}>
        <CastRow handle="ada" chief />
        <CastRow handle="sora" />
        <CastRow handle="milo" />
      </Box>
    </Scene>
  );
}
