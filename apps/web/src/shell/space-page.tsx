import type { ReactNode } from "react";
import { hueOf } from "../kit/hue.ts";
import { Page } from "../kit/page.tsx";
import { useMe } from "../onboarding/queries.ts";
import { Mast } from "./mast.tsx";

/** One of a space's main screens, washed with the space's own colour. */
export function SpacePage({
  workspaceId,
  action,
  className,
  children,
}: {
  workspaceId: string;
  /** The round button beside oneself, on a phone. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const space = useMe().data?.workspaces.find(({ id }) => id === workspaceId);
  return (
    <Page
      hue={hueOf(space?.color)}
      mast={<Mast workspaceId={workspaceId}>{action}</Mast>}
      {...(className === undefined ? {} : { className })}
    >
      {children}
    </Page>
  );
}
