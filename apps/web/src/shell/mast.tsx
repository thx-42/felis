import type { ReactNode } from "react";
import { Account } from "./account.tsx";
import { SpaceSwitch } from "./space-switch.tsx";

/** The phone's top line: where one is, the page's button, and oneself. */
export function Mast({
  workspaceId,
  children,
}: {
  workspaceId: string | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="m-mast">
      <SpaceSwitch workspaceId={workspaceId} />
      <span className="flex items-center gap-[5px]">
        {children}
        <Account round />
      </span>
    </div>
  );
}
