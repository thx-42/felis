import type { FirstHelp } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import {
  canProtect,
  type SpaceKind,
  useAdopt,
  useCreateSpace,
  useProtect,
  useRename,
} from "./actions.ts";
import type { Mind } from "./link-step.tsx";
import type { Adoption } from "./state.ts";

/** Long enough to read as an answer, short enough not to wait for it. */
const beat = 700;

type Next = { says: string[]; patch: Partial<Adoption> };
type Talk = {
  workspaceId: string;
  state: Adoption;
  change: (patch: Partial<Adoption>) => void;
};

/** Says one's answer, does what it asks for, then lets the cat go on. */
function useExchange({ state, change }: Talk) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function answer(text: string, work: () => Promise<Next> | Next) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const { says, patch } = await work();
      const lines = [...state.lines, { mine: true, text }];
      change({ lines });
      await new Promise((resolve) => setTimeout(resolve, beat));
      change({
        ...patch,
        lines: [...lines, ...says.map((said) => ({ mine: false, text: said }))],
      });
    } catch (failure) {
      setError(
        errorText(failure instanceof Error ? failure : new Error(`${failure}`)),
      );
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, answer };
}

type Answer = ReturnType<typeof useExchange>["answer"];

/** The last question: whether to share a space with others. */
function useSpaceTalk(answer: Answer) {
  const { t } = useTranslation("adoption");
  const queryClient = useQueryClient();
  const createSpace = useCreateSpace();
  const toEnd = (text: string): Next => ({
    says: [text],
    patch: { step: "end" },
  });
  return {
    alone: () =>
      void answer(t("talk.who.alone"), () => toEnd(t("talk.aloneSaid"))),
    together: (space: SpaceKind) =>
      void answer(t(`talk.who.${space}`), () => ({
        says: [t("talk.spaceOffer")],
        patch: { step: "space", space },
      })),
    createSpace: (space: SpaceKind) =>
      void answer(t("talk.createSpace"), async () => {
        const created = await createSpace.mutateAsync(space);
        await queryClient.invalidateQueries({ queryKey: ["me"] });
        return {
          says: [t("talk.spaceReady", { name: created.name })],
          patch: { step: "end", created },
        };
      }),
    notNow: () =>
      void answer(t("talk.notNow"), () => toEnd(t("talk.notNowSaid"))),
  };
}

/** What each answer does, question after question. */
export function useTalk(talk: Talk) {
  const { t } = useTranslation("adoption");
  const { state, workspaceId } = talk;
  const { busy, error, answer } = useExchange(talk);
  const rename = useRename();
  const protect = useProtect();
  const adopt = useAdopt(workspaceId);
  const toAi = (first: string): Next => ({
    says: [first, t("talk.askAi")],
    patch: { step: "ai" },
  });
  return {
    busy,
    error,
    name: (name: string) =>
      void answer(name, async () => {
        await rename.mutateAsync(name);
        const nice = t("talk.nice", { name });
        if (!canProtect()) return toAi(nice);
        return {
          says: [nice, t("talk.askPasskey")],
          patch: { step: "passkey" },
        };
      }),
    protect: () =>
      void answer(t("talk.protect"), async () => {
        await protect.mutateAsync();
        return toAi(t("talk.protected"));
      }),
    later: () => void answer(t("talk.later"), () => toAi(t("talk.laterSaid"))),
    link: (link: NonNullable<Adoption["link"]>) =>
      void answer(t(`talk.ai.${link}`), () => ({
        says: [t(link === "key" ? "talk.pasteKey" : "talk.linking")],
        patch: { step: "link", link },
      })),
    unsure: () =>
      void answer(t("talk.ai.unsure"), () => ({
        says: [t("talk.unsureSaid")],
        patch: { step: "ai" },
      })),
    linked: () =>
      void answer(t("talk.done"), () => ({
        says: [t("talk.thinking"), t("talk.askHelp")],
        patch: { step: "help" },
      })),
    help: (help: FirstHelp, mind: Mind) =>
      void answer(t(`talk.help.${help}`), async () => {
        const { threadId } = await adopt.mutateAsync({
          name: state.name,
          hue: state.hue,
          help,
          mind,
        });
        return {
          says: [t(`talk.helpSaid.${help}`), t("talk.askWho")],
          patch: { step: "who", threadId },
        };
      }),
    ...useSpaceTalk(answer),
  };
}
