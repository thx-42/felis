import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LineIcon } from "../ui/line-icon.tsx";
import { CodeMain } from "./code-main.tsx";
import { SessionInbox } from "./session-inbox.tsx";
import type { CodeNav, Target } from "./target.ts";

/**
 * The code space on a phone: one thing at a time, with the list of the
 * conversations behind the back button. No editor and no terminal (D-185).
 */
export function PhoneCode({
  workspaceId,
  target,
  nav,
}: {
  workspaceId: string;
  target: Target | undefined;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const [listed, setListed] = useState(false);
  // Whatever is picked is then shown.
  const then =
    <Args extends unknown[]>(go: (...args: Args) => void) =>
    (...args: Args) => {
      go(...args);
      setListed(false);
    };
  if (listed) {
    return (
      <SessionInbox
        workspaceId={workspaceId}
        target={target}
        nav={{
          onHome: then(nav.onHome),
          onProjects: then(nav.onProjects),
          onOpen: then(nav.onOpen),
          onProject: then(nav.onProject),
          onChat: then(nav.onChat),
          onNew: then(nav.onNew),
        }}
      />
    );
  }
  return (
    <CodeMain
      workspaceId={workspaceId}
      target={target}
      nav={nav}
      phone
      lead={
        <button
          type="button"
          className="icon-btn"
          aria-label={t("code.inbox")}
          onClick={() => setListed(true)}
        >
          <LineIcon d="M15 6l-6 6 6 6" />
        </button>
      }
    />
  );
}
