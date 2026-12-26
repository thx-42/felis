import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { newThread, useEnterThread } from "../app-views/branch-api.ts";
import { SessionsWindow } from "./sessions-window.tsx";
import { closeFinder, mountFinder, useSideView } from "./side-view.ts";

/** The conversations of one room or agent, over the one on screen. */
export function SessionFinder({
  name,
  writes,
  ...place
}: {
  workspaceId: string;
  channelId: string;
  threadId: string;
  /** With whom, or in which room. */
  name: string;
  /** Opening another one: not where one only reads. */
  writes: boolean;
}) {
  const { t } = useTranslation("chat");
  const { finder } = useSideView();
  const [everyone, setEveryone] = useState(false);
  const enter = useEnterThread(place.workspaceId);
  const fresh = useMutation({
    mutationFn: async () => enter((await newThread(place.threadId)).id),
    onSuccess: closeFinder,
  });
  useEffect(mountFinder, []);
  if (finder === undefined) return null;
  const close = () => {
    setEveryone(false);
    closeFinder();
  };
  return everyone ? (
    <SessionsWindow
      key="all"
      workspaceId={place.workspaceId}
      threadId={place.threadId}
      title={t("sessions.allTitle")}
      onClose={close}
    />
  ) : (
    <SessionsWindow
      key="one"
      {...place}
      title={t("sessions.with", { name })}
      from={finder.query}
      onNew={writes ? () => fresh.mutate() : undefined}
      newError={fresh.error}
      onAll={() => setEveryone(true)}
      onClose={close}
    />
  );
}
