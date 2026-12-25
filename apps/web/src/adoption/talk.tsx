import { useLayoutEffect } from "react";
import { useTranslation } from "react-i18next";
import { StoryCat } from "../auth/auth-layout.tsx";
import { usePinnedScroll } from "../chat/pinned-scroll.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { Answers, NameComposer } from "./answers.tsx";
import { LinkStep, useLinked, useMind } from "./link-step.tsx";
import { type Adoption, answered, type Line } from "./state.ts";
import { useTalk } from "./use-talk.ts";

function Progress({ done }: { done: number }) {
  const { t } = useTranslation("adoption");
  return (
    <div
      role="img"
      className="m-stp"
      aria-label={t("talk.step", { step: Math.min(done + 1, 5) })}
    >
      {[0, 1, 2, 3, 4].map((index) => (
        <i key={index} className={cn(index < done && "m-f")} />
      ))}
    </div>
  );
}

function Lines({ lines }: { lines: Line[] }) {
  return lines.map((line, index) => {
    const last = lines[index + 1]?.mine !== line.mine;
    const first = lines[index - 1]?.mine !== line.mine;
    return (
      <div
        // Lines are only ever added at the end.
        // biome-ignore lint/suspicious/noArrayIndexKey: an append-only list
        key={index}
        className={cn(
          "m-b m-new",
          line.mine && "m-me",
          first && "m-first",
          last && "m-last",
        )}
      >
        {line.text}
      </div>
    );
  });
}

/** Five questions, asked and answered as in any conversation with the cat. */
export function AdoptionTalk({
  workspaceId,
  displayName,
  state,
  change,
  onEnter,
}: {
  workspaceId: string;
  displayName: string;
  state: Adoption;
  change: (patch: Partial<Adoption>) => void;
  onEnter: () => void;
}) {
  const { t } = useTranslation("adoption");
  const talk = useTalk({ workspaceId, state, change });
  const provider = useLinked(workspaceId, state.link);
  const mind = useMind(workspaceId, provider);
  const { scrollRef, contentRef, onScroll, toBottom } =
    usePinnedScroll<HTMLDivElement>();
  const count = state.lines.length;
  // A new line, or another thing to do, is what one comes to read next.
  // biome-ignore lint/correctness/useExhaustiveDependencies: at each new line
  useLayoutEffect(toBottom, [count, state.step, state.link, mind.answers]);
  return (
    <main
      className="m-enter m-scr m-solo m-adtalk"
      style={skin({ h: state.hue })}
    >
      <div className="m-haze" aria-hidden="true" />
      <header className="m-hd">
        <div className="m-who">
          <StoryCat hue={state.hue} size={54} />
          <span>{state.name.trim()}</span>
          <Progress done={answered[state.step]} />
        </div>
      </header>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="m-log"
        role="log"
        aria-label={t("talk.label")}
      >
        <div ref={contentRef} className="m-logbody">
          <div className="m-day">{t("talk.today")}</div>
          <Lines lines={state.lines} />
          {state.step === "link" && !talk.busy ? (
            <LinkStep
              workspaceId={workspaceId}
              link={state.link}
              provider={provider}
              state={mind}
              onLink={(link) => change({ link })}
            />
          ) : null}
          {talk.busy ? (
            <div className="m-typ" role="status" aria-label={t("talk.writing")}>
              <i>
                <s />
                <s />
                <s />
              </i>
            </div>
          ) : (
            <Answers
              state={state}
              talk={talk}
              mind={mind.mind}
              mindReady={mind.ready}
              onEnter={onEnter}
            />
          )}
          {talk.error === undefined ? null : (
            <p role="alert" className="m-err">
              {talk.error}
            </p>
          )}
        </div>
      </div>
      {state.step === "name" ? (
        <NameComposer
          initial={displayName}
          disabled={talk.busy}
          onSend={talk.name}
        />
      ) : null}
    </main>
  );
}
