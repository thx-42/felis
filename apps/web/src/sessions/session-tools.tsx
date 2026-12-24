import type { Session } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { newThread, useEnterThread } from "../app-views/branch-api.ts";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { SessionFinder } from "./session-finder.tsx";
import { SessionOrigin } from "./session-origin.tsx";
import { openFinder } from "./side-view.ts";

/** Under the name: the session on screen, with the messaging app it came from. */
export function SessionName({
  current,
  otherwise,
}: {
  current: Session | undefined;
  /** What the place says of itself, while its first session has no name. */
  otherwise: string;
}) {
  if (current === undefined) return otherwise;
  return (
    <span className="m-ssname">
      {current.origin ? <SessionOrigin origin={current.origin} bare /> : null}
      <span>{current.title}</span>
    </span>
  );
}

/** At the top of a conversation: search the others held here, or start one. */
export function SessionTools({
  waiting,
  writes,
  ...place
}: {
  workspaceId: string;
  threadId: string;
  channelId: string;
  /** With whom, or in which room. */
  name: string;
  /** Another session has something to read. */
  waiting: boolean;
  /** Opening another one: not where one only reads. */
  writes: boolean;
}) {
  const { t } = useTranslation("chat");
  const desktop = useDesktop();
  const enter = useEnterThread(place.workspaceId);
  const fresh = useMutation({
    mutationFn: async () => enter((await newThread(place.threadId)).id),
  });
  return (
    <>
      <button
        type="button"
        className="m-round m-sstool"
        aria-haspopup="dialog"
        aria-label={t("sessions.title")}
        title={t("sessions.title")}
        onClick={() => openFinder()}
      >
        <Icon name="search" />
        {waiting ? (
          <span className="m-dot">
            <span className="sr-only">{t("sessions.unread")}</span>
          </span>
        ) : null}
      </button>
      {writes && desktop ? (
        <button
          type="button"
          className="m-round"
          disabled={fresh.isPending}
          aria-label={t("sessions.new")}
          title={fresh.error?.message ?? t("sessions.new")}
          onClick={() => fresh.mutate()}
        >
          <Icon name="plus" />
        </button>
      ) : null}
      <SessionFinder {...place} writes={writes} />
    </>
  );
}
