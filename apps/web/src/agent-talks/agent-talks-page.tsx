import type { AgentTalk, SidebarMember } from "@felis/shared";
import { Link, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { dayOf, dayText } from "../chat/day-mark.tsx";
import { currentLocale } from "../i18n/i18n.ts";
import { agentTalksSearchSchema } from "../lazy-pages.ts";
import { TeamFrame } from "../org/team-frame.tsx";
import { errorText } from "../settings/errors.ts";
import { plainText } from "../voice/read-aloud.ts";
import { useAgentTalks } from "./queries.ts";
import { TalkFaces, talkNames } from "./talk-faces.tsx";
import { TalkView } from "./talk-view.tsx";

/** « 08:40 » today, « yesterday » or a date before. */
function when(iso: string) {
  const locale = currentLocale();
  const day = dayOf(iso);
  if (day === undefined) return "";
  return day === dayOf(new Date().toISOString())
    ? new Date(iso).toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : dayText(day, locale);
}

function TalkCard({
  workspaceId,
  talk,
  members,
}: {
  workspaceId: string;
  talk: AgentTalk;
  members: readonly SidebarMember[];
}) {
  const last = talk.lastMessage;
  return (
    <Link
      to="/w/$workspaceId/agent-talks"
      params={{ workspaceId }}
      search={{ thread: talk.threadId }}
      className="m-pan block text-inherit no-underline"
    >
      <span className="m-flx">
        <TalkFaces talk={talk} members={members} size={36} />
        <span className="m-gr min-w-0">
          <b className="block truncate font-medium">
            {talkNames(talk, members)}
          </b>
          <span className="m-talk">{last ? plainText(last.bodyMd) : ""}</span>
        </span>
        <span className="m-tag">{last ? when(last.createdAt) : ""}</span>
      </span>
    </Link>
  );
}

/** Every conversation two agents hold: read it, step in, or stop it (D-082). */
export function AgentTalksPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["rooms", "common"]);
  const { thread } = agentTalksSearchSchema.parse(useSearch({ strict: false }));
  const talks = useAgentTalks(workspaceId);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const list = talks.data?.talks ?? [];
  const open = list.find((talk) => talk.threadId === thread);
  if (open) {
    return (
      <TalkView
        key={open.threadId}
        workspaceId={workspaceId}
        talk={open}
        members={members}
      />
    );
  }
  return (
    <TeamFrame workspaceId={workspaceId} tab="talks">
      {talks.error ? (
        <p role="alert" className="m-formerr">
          {errorText(talks.error)}
        </p>
      ) : talks.data ? (
        <section aria-label={t("talks.list")}>
          {list.map((talk) => (
            <TalkCard
              key={talk.threadId}
              workspaceId={workspaceId}
              talk={talk}
              members={members}
            />
          ))}
          {list.length === 0 ? (
            <p className="m-hint2 m-alone">{t("talks.empty")}</p>
          ) : null}
        </section>
      ) : (
        <p className="m-hint2">{t("common:loading")}</p>
      )}
    </TeamFrame>
  );
}
