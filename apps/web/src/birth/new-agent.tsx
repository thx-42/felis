import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "@tanstack/react-router";
import { createContext, type ReactNode, useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { AgentSetup } from "../onboarding/agent-setup.tsx";
import { useSpace } from "../space/queries.ts";
import { DitherCorner } from "../ui/dither-corner.tsx";
import { BirthRoom } from "./birth-room.tsx";

const NewAgentContext = createContext<
  ((workspaceId: string) => void) | undefined
>(undefined);

/** Starts the creation of an agent in a workspace. */
export function useNewAgent() {
  const open = useContext(NewAgentContext);
  if (open === undefined) throw new Error("NewAgentProvider is missing");
  return open;
}

type Making = { workspaceId: string; threadId?: string };

/** The choice of a model, then the conversation, over what one was doing. */
function NewAgentDialog({
  making,
  onChange,
}: {
  making: Making;
  onChange: (next: Making | undefined) => void;
}) {
  const { t } = useTranslation("onboarding");
  const navigate = useNavigate();
  const own = useSpace();
  const { workspaceId, threadId } = making;
  const close = () => onChange(undefined);
  function born(id: string) {
    close();
    void navigate({
      to: "/w/$workspaceId/t/$threadId",
      params: { workspaceId, threadId: id },
    });
  }
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          // A birth under way is only given up by its own button.
          onEscapeKeyDown={(event) => threadId && event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          className={cn(
            "m-newdialog fixed left-1/2 top-1/2 z-40 flex max-h-[92dvh] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden text-ink",
            threadId
              ? "m-birth h-[92dvh] w-[min(72rem,95vw)]"
              : "w-[min(32rem,95vw)]",
          )}
        >
          {threadId === undefined ? (
            <div className="relative overflow-y-auto">
              <DitherCorner />
              <div className="relative flex flex-col gap-[13px] px-[21px] py-[21px] max-sm:px-[21px]">
                <Dialog.Title className="m-newtitle">
                  {t("agent.title")}
                </Dialog.Title>
                <AgentSetup
                  workspaceId={workspaceId}
                  personalOnly={own?.id === workspaceId}
                  onBorn={(id) => onChange({ workspaceId, threadId: id })}
                  onCancel={close}
                />
              </div>
            </div>
          ) : (
            <>
              <Dialog.Title className="sr-only">
                {t("agent.title")}
              </Dialog.Title>
              <BirthRoom
                workspaceId={workspaceId}
                threadId={threadId}
                onBorn={() => born(threadId)}
                onDiscarded={close}
              />
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A pop-up where the screen has room for it, a page of its own otherwise. */
export function NewAgentProvider({ children }: { children: ReactNode }) {
  const [making, setMaking] = useState<Making>();
  const navigate = useNavigate();
  function open(workspaceId: string) {
    if (window.matchMedia("(min-width: 768px)").matches) {
      setMaking({ workspaceId });
      return;
    }
    void navigate({
      to: "/welcome/$workspaceId/agent",
      params: { workspaceId },
    });
  }
  return (
    <NewAgentContext.Provider value={open}>
      {children}
      {making === undefined ? null : (
        <NewAgentDialog making={making} onChange={setMaking} />
      )}
    </NewAgentContext.Provider>
  );
}
