import type { Dm } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu, RightClickMenu } from "../app-views/menu.tsx";
import { setMuted } from "../app-views/room-api.ts";
import { dmsQuery } from "./queries.ts";

export function DmMenu({
  dm,
  name,
  children,
}: {
  dm: Dm;
  name: string;
  children: ReactNode;
}) {
  const { t } = useTranslation(["dms", "rooms"]);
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
      <RightClickMenu entries={entries}>
        <div className="flex items-center">
          {children}
          <ButtonMenu
            entries={entries}
            label={t("rooms:memberRow.actions", { name })}
            className="icon-btn size-[var(--touch)] flex-none md:pointer-fine:hidden"
          >
            ⋯
          </ButtonMenu>
        </div>
      </RightClickMenu>
      {mute.error && (
        <p role="alert" className="px-2 text-xs text-danger">
          {mute.error.message}
        </p>
      )}
    </>
  );
}
