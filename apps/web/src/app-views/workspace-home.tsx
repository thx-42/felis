import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { MessagesPage } from "../dms/messages-page.tsx";
import { useDesktop } from "../kit/device.ts";
import { MessagesHome } from "../shell/messages-home.tsx";
import { useSpace } from "../space/queries.ts";
import { firstThread } from "./default-thread.ts";
import { MemberStack } from "./member-stack.tsx";
import { stillHere } from "./present.ts";
import { useSidebar } from "./queries.ts";

function DesktopOpener({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["rooms", "common"]);
  const sidebar = useSidebar(workspaceId);
  const navigate = useNavigate();
  const router = useRouter();
  const first = firstThread(sidebar.data);
  const threadId = first?.threadId;
  // Coming back here while the thread opens cancels it: it is asked again.
  const visit = useRouterState({
    select: (state) => state.location.state.__TSR_key,
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: each visit opens the thread.
  useEffect(() => {
    if (threadId === undefined) return;
    if (!window.matchMedia("(min-width: 768px)").matches) return;
    // A click may already be leading elsewhere: it wins over this opening.
    if (router.latestLocation.pathname !== `/w/${workspaceId}`) return;
    void navigate({
      to: "/w/$workspaceId/t/$threadId",
      params: { workspaceId, threadId },
      replace: true,
    });
  }, [visit, threadId, navigate, router, workspaceId]);

  return (
    <div className="relative flex flex-1 items-center justify-center p-[21px] text-center text-sm text-ink-3">
      {/* Without a room, the members still open from here. */}
      {sidebar.data === undefined ? null : (
        <div className="absolute right-5 top-2.5">
          <MemberStack
            members={stillHere(sidebar.data.members)}
            workspaceId={workspaceId}
          />
        </div>
      )}
      {sidebar.data === undefined
        ? t("common:loading")
        : first === undefined
          ? t("home.empty")
          : null}
    </div>
  );
}

/** A space's first screen: its first room on a computer, all its places on a phone. */
export function WorkspaceHome({ workspaceId }: { workspaceId: string }) {
  const own = useSpace()?.id === workspaceId;
  const desktop = useDesktop();
  const sidebar = useSidebar(workspaceId).data;
  if (own) return <MessagesPage />;
  return desktop ? (
    <DesktopOpener workspaceId={workspaceId} />
  ) : (
    <MessagesHome workspaceId={workspaceId} sidebar={sidebar} />
  );
}
