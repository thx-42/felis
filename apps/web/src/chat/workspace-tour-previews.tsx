import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import {
  CastCat,
  type CastHandle,
  PreviewWindow,
  useCastName,
  useViewer,
} from "./workspace-tour-cast.tsx";

/* Each preview copies the markup of the real screen (message list, board,
   agents page, org chart) with example data, so it looks like Felis. */

function Header({
  name,
  face,
  agent,
  own,
  children,
}: {
  name: string;
  face: ReactNode;
  agent: boolean;
  own?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation("chat");
  return (
    <div
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)] gap-x-3",
        own ? "-mx-3 rounded-lg bg-surface px-3 py-2" : "py-2",
      )}
    >
      {face}
      <div className="min-w-0">
        <div className="flex min-h-[22px] flex-wrap items-center gap-2">
          <strong className="text-sm font-semibold text-ink">{name}</strong>
          {agent ? (
            <span className="tag-agent -ml-0.5 inline-flex flex-none items-center">
              {t("messageFrame.agentBadge")}
            </span>
          ) : null}
          <span className="num text-xs font-normal text-ink-3">
            {t("workspaceCard.demo.time")}
          </span>
        </div>
        <div className="mt-0.5 break-words text-[14.5px] leading-[1.6]">
          {children}
        </div>
      </div>
    </div>
  );
}

function Mention({ handle }: { handle: CastHandle }) {
  return (
    <span className="whitespace-nowrap font-mono text-accent">
      <span className="mr-1 inline-block align-[-3px]">
        <CastCat handle={handle} size={16} />
      </span>
      @{handle}
    </span>
  );
}

const rich = { b: <span className="font-semibold" /> };

export function RoomPreview() {
  const { t } = useTranslation("chat");
  const name = useCastName();
  const viewer = useViewer();
  return (
    <PreviewWindow>
      <div className="flex h-11 items-center border-b border-line px-5">
        <span className="truncate text-sm font-semibold">
          # {t("workspaceCard.demo.room")}
        </span>
      </div>
      <div className="flex flex-col px-5 pt-2">
        <Header name={viewer.name} face={viewer.face(32)} agent={false} own>
          <Mention handle="ada" /> {t("workspaceCard.demo.ask")}
        </Header>
        <Header
          name={name("ada")}
          face={<CastCat handle="ada" size={32} />}
          agent
        >
          <span className="-ml-2 flex h-7 items-center gap-2 px-2 text-[13px] text-ink-3">
            <span className="inline-flex size-4 flex-none items-center justify-center text-sm font-bold text-ok">
              ✓
            </span>
            <span>·</span>
            <strong className="min-w-0 truncate text-sm text-ink">
              {t("tool.memory.added", { text: t("workspaceCard.demo.memory") })}
            </strong>
          </span>
          <Trans t={t} i18nKey="workspaceCard.demo.answer" components={rich} />{" "}
          <Mention handle="sora" />
          {t("workspaceCard.demo.handoff")}
        </Header>
        <Header
          name={name("sora")}
          face={<CastCat handle="sora" size={32} />}
          agent
        >
          <Trans t={t} i18nKey="workspaceCard.demo.reply" components={rich} />
        </Header>
      </div>
    </PreviewWindow>
  );
}

function AgentCard({ handle, hue }: { handle: CastHandle; hue: number }) {
  const { t } = useTranslation(["chat", "shell"]);
  const name = useCastName();
  return (
    <li className="card flex flex-col overflow-hidden">
      <div
        className="banner h-24 w-full flex-none rounded-none border-0"
        style={{ "--glow": `hsl(${hue} 70% 60%)` } as React.CSSProperties}
      >
        <span className="fade fade-radial o-15 -top-48 -left-20 [--fade:var(--glow)]" />
        <span className="fade fade-up" />
      </div>
      <span className="relative -mt-10 flex min-w-0 flex-1 flex-col gap-1 px-5 pb-4">
        <span className="av av-cat av-xl shadow-[0_0_0_4px_var(--surface)]">
          <CastCat handle={handle} size={56} />
        </span>
        <span className="mt-2 truncate text-lg font-semibold">
          {name(handle)}
        </span>
        <span className="t3 flex items-center gap-1.5 truncate font-mono text-xs">
          <span className="dot" />@{handle} · {t("shell:status.online")}
        </span>
        <span className="t2 line-clamp-2 text-[13px]">
          {t(`workspaceCard.demo.cast.${handle}.role`)}
        </span>
        <span className="mt-2 flex">
          <span className="chip">{t("workspaceCard.demo.workspace")}</span>
        </span>
      </span>
    </li>
  );
}

export function AgentsPreview() {
  return (
    <PreviewWindow>
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-4">
        <AgentCard handle="ada" hue={195} />
        <AgentCard handle="nox" hue={50} />
      </ul>
    </PreviewWindow>
  );
}
