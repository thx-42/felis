import type { Session } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { newThread, useEnterThread } from "../app-views/branch-api.ts";
import { hueOf, skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { networkColor } from "../settings/gateway/network-badge.tsx";
import { SessionFinder } from "./session-finder.tsx";
import { openFinder } from "./side-view.ts";

/** How many of them fit under the name before « All » takes over. */
const shown = 8;

function Origin({ session }: { session: Session }) {
  if (!session.origin) return null;
  return (
    <i style={skin({ h: hueOf(networkColor(session.origin.network)) })}>
      <Icon name="msg" />
    </i>
  );
}

/**
 * Under the name of an agent or a room: its conversations, the open one first.
 * The open one and « All » lead to the whole list.
 */
export function SessionBar({
  title,
  sessions,
  unread,
  writes,
  ...place
}: {
  workspaceId: string;
  threadId: string;
  channelId: string;
  /** With whom, or in which room. */
  name: string;
  /** Of the open one: still unlisted while nothing was said in it. */
  title: string;
  sessions: readonly Session[];
  /** What waits to be read, by conversation. */
  unread: ReadonlyMap<string, number>;
  /** Opening another one: not where one only reads. */
  writes: boolean;
}) {
  const { t } = useTranslation("chat");
  const { workspaceId, threadId } = place;
  const enter = useEnterThread(workspaceId);
  const fresh = useMutation({
    mutationFn: async () => enter((await newThread(threadId)).id),
  });
  const current = sessions.find((entry) => entry.threadId === threadId);
  const others = sessions.filter((entry) => entry !== current).slice(0, shown);
  return (
    <>
      <div className="m-ssb">
        {writes ? (
          <button
            type="button"
            className="m-ssn"
            disabled={fresh.isPending}
            aria-label={t("sessions.new")}
            title={t("sessions.new")}
            onClick={() => fresh.mutate()}
          >
            <Icon name="plus" />
          </button>
        ) : null}
        <div className="m-ssl">
          <button
            type="button"
            className="m-ssc m-on"
            aria-haspopup="dialog"
            aria-current="page"
            onClick={() => openFinder()}
          >
            {current ? <Origin session={current} /> : null}
            <span>{current?.title ?? title}</span>
          </button>
          {others.map((session) => (
            <Link
              key={session.threadId}
              to="/w/$workspaceId/t/$threadId"
              params={{ workspaceId, threadId: session.threadId }}
              className="m-ssc"
            >
              <Origin session={session} />
              <span>{session.title}</span>
              {(unread.get(session.threadId) ?? 0) > 0 ? (
                <span className="m-dot">
                  <span className="sr-only">{t("sessions.unread")}</span>
                </span>
              ) : null}
            </Link>
          ))}
        </div>
        <button
          type="button"
          className="m-ssa"
          aria-haspopup="dialog"
          onClick={() => openFinder()}
        >
          {t("sessions.allOf")} <b>{Math.max(1, sessions.length)}</b>
        </button>
      </div>
      {fresh.error ? (
        <p role="alert" className="m-err">
          {fresh.error.message}
        </p>
      ) : null}
      <SessionFinder {...place} writes={writes} />
    </>
  );
}
