import { type AgentAppearance, agentAppearanceSchema } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useMe } from "../onboarding/queries.ts";

/** The agents of the example workspace the offer card shows. */
const looks = {
  ada: { hue: 195, pattern: "solid" },
  sora: { hue: 275, pattern: "stripes" },
  nox: { hue: 50, pattern: "spots" },
  milo: { hue: 140, pattern: "solid" },
} as const;

export type CastHandle = keyof typeof looks;

const appearances = Object.fromEntries(
  Object.entries(looks).map(([handle, look]) => [
    handle,
    agentAppearanceSchema.parse(look),
  ]),
) as Record<CastHandle, AgentAppearance>;

export function CastCat({
  handle,
  size,
}: {
  handle: CastHandle;
  size: number;
}) {
  return (
    <CatAvatar
      seed={handle}
      kind="agent"
      appearance={appearances[handle]}
      size={size}
    />
  );
}

export function useCastName() {
  const { t } = useTranslation("chat");
  return (handle: CastHandle) => t(`workspaceCard.demo.cast.${handle}.name`);
}

/** The person reading the card plays themself in the example. */
export function useViewer() {
  const { t } = useTranslation("chat");
  const user = useMe().data?.user;
  return {
    name: user?.displayName ?? t("workspaceCard.demo.you"),
    face: (size: number) => (
      <MemberAvatar
        member={{
          handle: user?.handle ?? "you",
          kind: "human",
          appearance: user?.appearance ?? undefined,
          avatarUrl: user?.avatarUrl ?? null,
        }}
        size={size}
      />
    ),
  };
}

/** A shrunken screen of Felis: real classes at full size, scaled down. */
export function PreviewWindow({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      inert
      className="pointer-events-none relative h-[227px] w-[340px] max-w-full flex-none overflow-hidden rounded-[var(--r)] border border-line-2 bg-bg shadow-[var(--shadow-soft)] select-none"
    >
      <div className="h-[307px] w-[460px] origin-top-left scale-[0.7391]">
        {children}
      </div>
    </div>
  );
}
