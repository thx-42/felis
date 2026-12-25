import {
  type Adopt,
  agentAppearanceSchema,
  birthResponseSchema,
  createdRoomSchema,
  type FirstHelp,
  profileSchema,
  workspaceSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { passkeyCreationError } from "../auth/actions.ts";
import { authClient } from "../auth/client.ts";
import { desktopBridge } from "../desktop/bridge.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";
import { detectedTimeZone } from "../onboarding/form.ts";

/** What a cat adopted in this colour looks like, on screen and for good. */
import type { Adoption } from "./state.ts";

export const adoptedLook = (hue: number) =>
  agentAppearanceSchema.parse({ hue, pattern: "stripes" });

/** A passkey needs a secure page and a browser that knows them. */
export function canProtect(): boolean {
  return (
    window.isSecureContext &&
    "PublicKeyCredential" in window &&
    desktopBridge() === undefined
  );
}

export function useRename() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (displayName: string) =>
      api("/api/me", profileSchema, {
        method: "PATCH",
        body: { displayName },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["me"] }),
  });
}

export function useProtect() {
  const { t } = useTranslation("adoption");
  return useMutation({
    mutationFn: async () => {
      const result = await authClient.passkey.addPasskey({
        name: t("talk.passkeyName"),
      });
      if (result.error) throw new Error(passkeyCreationError(result.error));
    },
  });
}

export function useAdopt(workspaceId: string) {
  return useMutation({
    mutationFn: (input: {
      name: string;
      hue: number;
      help: FirstHelp;
      mind: { provider: string; model: string };
    }) => {
      const body: Adopt = {
        name: input.name.trim(),
        appearance: adoptedLook(input.hue),
        help: input.help,
        ...input.mind,
      };
      return api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/agents/adopt`,
        birthResponseSchema,
        { body },
      );
    },
  });
}

export type SpaceKind = "family" | "team";
export const spaceHues = { family: 140, team: 200 } as const;
const spaceColors = { family: "#34d399", team: "#22d3ee" } as const;

export type NewSpace = {
  kind: SpaceKind;
  draft: NonNullable<Adoption["draft"]>;
};

/** The proposed space with its rooms: #general comes with every workspace. */
export function useCreateSpace() {
  const { t } = useTranslation("adoption");
  return useMutation({
    mutationFn: async ({ kind, draft }: NewSpace) => {
      const created = await api("/api/workspaces", workspaceSchema, {
        body: {
          name: draft.name.trim() || t(`spaces.${kind}.name`),
          icon: "",
          color: spaceColors[kind],
          locale: currentLocale(),
          timezone: detectedTimeZone(),
          takeSpaceProviders: true,
        },
      });
      for (const room of draft.rooms.map((one) => one.trim()).filter(Boolean)) {
        await api(
          `/api/workspaces/${encodeURIComponent(created.id)}/rooms`,
          createdRoomSchema,
          {
            body: {
              name: room,
              categoryId: null,
              principalAgentMemberId: null,
            },
          },
        );
      }
      return { id: created.id, name: created.name };
    },
  });
}
