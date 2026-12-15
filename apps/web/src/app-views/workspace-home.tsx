import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../onboarding/queries.ts";
import { NightlyMark } from "../updates/nightly.tsx";
import { UpdateButton } from "../updates/update-button.tsx";
import { firstThread } from "./default-thread.ts";
import { MemberStack } from "./member-stack.tsx";
import { stillHere } from "./present.ts";
import { useSidebar } from "./queries.ts";
import { RoomsView } from "./rooms-view.tsx";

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
    <div className="relative flex flex-1 items-center justify-center p-6 text-center text-sm text-ink-3">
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

export function WorkspaceHome({ workspaceId }: { workspaceId: string }) {
  const me = useMe();
  const sidebar = useSidebar(workspaceId);
  return (
    <>
      <div className="hidden flex-1 md:flex">
        <DesktopOpener workspaceId={workspaceId} />
      </div>
      <div className="flex flex-1 flex-col md:hidden">
        <RoomsView
          workspaces={me.data?.workspaces ?? []}
          workspaceId={workspaceId}
          sidebar={sidebar.data}
        />
        <span className="flex-1" />
        {/* Above the tab bar, whatever the length of the list. */}
        <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] bg-bg">
          <div className="flex justify-center pt-1">
            <NightlyMark />
          </div>
          <UpdateButton />
        </div>
      </div>
    </>
  );
}
