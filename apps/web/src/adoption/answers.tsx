import { firstHelpSchema } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StoryCat } from "../auth/auth-layout.tsx";
import { Dither } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { type NewSpace, type SpaceKind, spaceHues } from "./actions.ts";
import type { Mind } from "./link-step.tsx";
import type { Adoption } from "./state.ts";
import type { useTalk } from "./use-talk.ts";

type Answer = { label: string; run: () => void };

/** The answers offered; one alone is the blue key of the screen. */
export function Options({
  list,
  disabled,
}: {
  list: Answer[];
  disabled: boolean;
}) {
  return (
    <div className="m-opts m-new">
      {list.map(({ label, run }, index) => (
        <button
          type="button"
          key={label}
          disabled={disabled}
          className={cn("m-opt", list.length === 1 && "m-solo1")}
          onClick={run}
        >
          {list.length === 1 ? null : <i aria-hidden="true">{index + 1}</i>}
          {label}
        </button>
      ))}
    </div>
  );
}

type Draft = NewSpace["draft"];

/** The space proposed, its name and rooms one's to change before it exists. */
function SpaceCard({
  kind,
  cat,
  draft,
  onChange,
}: {
  kind: SpaceKind;
  cat: Adoption;
  draft: Draft;
  onChange: (draft: Draft) => void;
}) {
  const { t } = useTranslation("adoption");
  const rename = (at: number, name: string) =>
    onChange({
      ...draft,
      rooms: draft.rooms.map((room, index) => (index === at ? name : room)),
    });
  const hash = (
    <span className="m-tag m-adhash" aria-hidden="true">
      #
    </span>
  );
  return (
    <div className="m-crd m-new m-spcard" style={skin({ h: spaceHues[kind] })}>
      <Dither />
      <input
        className="m-spname"
        aria-label={t("spaces.name")}
        value={draft.name}
        maxLength={64}
        onChange={(event) => onChange({ ...draft, name: event.target.value })}
      />
      <div className="m-ln">
        {hash}
        {t("spaces.general")}
      </div>
      {draft.rooms.map((room, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two rooms, never reordered
        <label key={at} className="m-ln">
          {hash}
          <input
            aria-label={t("spaces.room", { number: at + 2 })}
            value={room}
            maxLength={64}
            onChange={(event) => rename(at, event.target.value)}
          />
        </label>
      ))}
      <div className="m-ln">
        <StoryCat hue={cat.hue} size={28} />
        <span>{t("spaces.follows", { name: cat.name.trim() })}</span>
      </div>
      <p className="m-hint2">{t("spaces.editHint")}</p>
    </div>
  );
}

/** What one may answer at this step. */
export function Answers({
  state,
  talk,
  mind,
  mindReady,
  onEnter,
}: {
  state: Adoption;
  talk: ReturnType<typeof useTalk>;
  mind: Mind;
  mindReady: boolean;
  onEnter: () => void;
}) {
  const { t } = useTranslation("adoption");
  const show = (list: Answer[]) => <Options list={list} disabled={talk.busy} />;
  switch (state.step) {
    case "name":
      return null;
    case "passkey":
      return show([
        { label: t("talk.protect"), run: talk.protect },
        { label: t("talk.later"), run: talk.later },
      ]);
    case "link":
      return mindReady
        ? show([{ label: t("talk.done"), run: talk.linked }])
        : null;
    case "help":
      return show(
        firstHelpSchema.options.map((help) => ({
          label: t(`talk.help.${help}`),
          run: () => talk.help(help, mind),
        })),
      );
    case "who":
      return show([
        { label: t("talk.who.family"), run: () => talk.together("family") },
        { label: t("talk.who.team"), run: () => talk.together("team") },
        { label: t("talk.who.alone"), run: talk.alone },
      ]);
    case "space": {
      const kind = state.space ?? "family";
      const draft = state.draft ?? { name: "", rooms: [] };
      return (
        <>
          <SpaceCard
            kind={kind}
            cat={state}
            draft={draft}
            onChange={talk.editSpace}
          />
          {show([
            {
              label: t("talk.createSpace"),
              run: () => talk.createSpace({ kind, draft }),
            },
            { label: t("talk.notNow"), run: talk.notNow },
          ])}
        </>
      );
    }
    case "end":
      return show([{ label: t("talk.enter"), run: onEnter }]);
  }
}

/** Where the first question is answered: a name, typed like a message. */
export function NameComposer({
  initial,
  disabled,
  onSend,
}: {
  initial: string;
  disabled: boolean;
  onSend: (name: string) => void;
}) {
  const { t } = useTranslation("adoption");
  const [typed, setTyped] = useState(initial);
  const name = typed.trim();
  return (
    <form
      className="m-cmp"
      onSubmit={(event) => {
        event.preventDefault();
        if (name !== "") onSend(name);
      }}
    >
      <label>
        <input
          // The one thing to do on this screen.
          // biome-ignore lint/a11y/noAutofocus: the question was just asked
          autoFocus
          value={typed}
          maxLength={64}
          aria-label={t("talk.yourName")}
          placeholder={t("talk.yourName")}
          autoComplete="given-name"
          onChange={(event) => setTyped(event.target.value)}
        />
        <button
          type="submit"
          className="m-send"
          aria-label={t("talk.send")}
          disabled={disabled || name === ""}
        >
          <Icon name="up" />
        </button>
      </label>
    </form>
  );
}
