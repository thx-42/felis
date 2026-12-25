import type { Dm } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { RightClickMenu } from "../app-views/menu.tsx";
import { setMuted } from "../app-views/room-api.ts";
import { dmsQuery } from "./queries.ts";

/** A right click or a long press on a conversation: silence it, or not. */
export function DmMenu({ dm, children }: { dm: Dm; children: ReactElement }) {
  const { t } = useTranslation("dms");
  const client = useQueryClient();
  const mute = useMutation({
    mutationFn: () => setMuted(dm.channelId, !dm.muted),
    onSuccess: () => client.invalidateQueries({ queryKey: dmsQuery.queryKey }),
  });
  const entries = [
    {
      label: t(dm.muted ? "unmute" : "mute"),
      disabled: mute.isPending,
      onSelect: () => mute.mutate(),
    },
  ];
  return (
    <>
      <RightClickMenu entries={entries}>{children}</RightClickMenu>
      {mute.error && (
        <p role="alert" className="px-2 text-xs text-danger">
          {mute.error.message}
        </p>
      )}
    </>
  );
}
