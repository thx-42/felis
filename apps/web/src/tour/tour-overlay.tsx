import type { AgentSummary } from "@felis/shared";
import * as Popover from "@radix-ui/react-popover";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import type { TourStep } from "./steps.ts";
import { type TourRect, useTourTarget } from "./use-tour-target.ts";
import "./tour.css";

function TourHalo({ rect }: { rect: TourRect | null }) {
  return (
    <div className="tour-blocker" aria-hidden="true">
      {rect === null ? (
        <div className="tour-shade" />
      ) : (
        <div
          className="tour-spot"
          style={{
            left: rect.left - 6,
            top: rect.top - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          }}
        />
      )}
    </div>
  );
}

function Guide({ agent }: { agent: AgentSummary | undefined }) {
  return (
    <span className="tour-guide absolute -top-[26px] left-3.5 grid size-12 place-items-center rounded-[14px] border border-line-2 bg-raised p-[7px]">
      <CatAvatar
        seed={agent?.handle ?? "felis"}
        kind="agent"
        {...(agent === undefined ? {} : { appearance: agent.appearance })}
        size={32}
      />
    </span>
  );
}

function Dots({ steps, index }: { steps: readonly TourStep[]; index: number }) {
  return (
    <span aria-hidden="true" className="mr-auto flex items-center gap-[5px]">
      {steps.map((step, at) => (
        <span
          key={step.id}
          className={cn(
            "size-1.5 rounded-full",
            at === index ? "bg-accent" : "bg-line-2",
          )}
        />
      ))}
    </span>
  );
}

function Footer({
  steps,
  index,
  onBack,
  onNext,
  onQuit,
}: {
  steps: readonly TourStep[];
  index: number;
  onBack: () => void;
  onNext: () => void;
  onQuit: () => void;
}) {
  const { t } = useTranslation("onboarding");
  const first = index === 0;
  const last = index === steps.length - 1;
  return (
    <div className="flex items-center gap-2">
      <Dots steps={steps} index={index} />
      <Button variant="secondary" size="sm" onClick={first ? onQuit : onBack}>
        {first ? t("tour.later") : t("tour.back")}
      </Button>
      <Button variant="accent" size="sm" onClick={onNext}>
        {first ? t("tour.start") : last ? t("tour.done") : t("tour.next")}
      </Button>
    </div>
  );
}

function Bubble({
  steps,
  index,
  step,
  workspaceName,
  agent,
  onBack,
  onNext,
  onQuit,
  centered,
  virtualRef,
}: {
  steps: readonly TourStep[];
  index: number;
  step: TourStep;
  workspaceName: string;
  agent: AgentSummary | undefined;
  onBack: () => void;
  onNext: () => void;
  onQuit: () => void;
  centered: boolean;
  virtualRef: AnchorRef;
}) {
  const { t } = useTranslation("onboarding");
  return (
    <Popover.Root
      open
      modal
      onOpenChange={(open) => {
        if (!open) onQuit();
      }}
    >
      <Popover.Anchor virtualRef={virtualRef} />
      <Popover.Portal>
        <Popover.Content
          side="right"
          align={centered ? "center" : "start"}
          sideOffset={centered ? 0 : 22}
          avoidCollisions={!centered}
          updatePositionStrategy="always"
          collisionPadding={12}
          role="dialog"
          aria-label={t("tour.label")}
          data-centered={centered ? "true" : undefined}
          style={centered ? { transform: "translateX(-50%)" } : undefined}
          className="tour-bubble"
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <Guide key={step.id} agent={agent} />
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("tour.quit")}
            title={t("tour.quit")}
            onClick={onQuit}
            className="absolute top-2 right-2"
          >
            <CloseIcon />
          </Button>
          <p className="mt-[21px] leading-normal text-ink">
            {t(`tour.${step.id}`, { workspace: workspaceName })}
          </p>
          <Footer
            steps={steps}
            index={index}
            onBack={onBack}
            onNext={onNext}
            onQuit={onQuit}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

type AnchorRef = NonNullable<
  ComponentProps<typeof Popover.Anchor>["virtualRef"]
>;

export type TourOverlayProps = {
  steps: readonly TourStep[];
  index: number;
  step: TourStep;
  workspaceName: string;
  agent: AgentSummary | undefined;
  onBack: () => void;
  onNext: () => void;
  onQuit: () => void;
};

/** The dark halo around the shown element and the agent's bubble beside it. */
export function TourOverlay(props: TourOverlayProps) {
  const { rect, element, virtualRef } = useTourTarget(props.step.anchor);
  const centered = props.step.anchor === null || element === null;
  return (
    <>
      <TourHalo rect={rect} />
      <Bubble {...props} centered={centered} virtualRef={virtualRef} />
    </>
  );
}
