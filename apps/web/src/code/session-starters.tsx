import type { Project } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { CodeNav } from "./target.ts";

const starters = [
  {
    key: "bug",
    icon: (
      <>
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      </>
    ),
  },
  {
    key: "feature",
    icon: (
      <>
        <path d="M8 7l-4 5 4 5M16 7l4 5-4 5M14 4l-4 16" />
      </>
    ),
  },
  {
    key: "explore",
    icon: (
      <>
        <path d="M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12z" />
        <circle cx="12" cy="12" r="2.6" />
      </>
    ),
  },
] as const satisfies readonly { key: string; icon: ReactNode }[];

function StarterIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none"
    >
      {children}
    </svg>
  );
}

/** Three ways to begin when a project has no session yet. */
export function SessionStarters({
  project,
  nav,
}: {
  project: Project;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  return (
    <section className="m-code-starters">
      <div className="m-flx">
        <h2>{t("code.sessions.title")}</h2>
        <span className="m-hint2">{t("code.sessions.empty")}</span>
      </div>
      <div className="m-code-startergrid">
        {starters.map(({ key, icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => nav.onNew(project, undefined, key)}
            className="m-code-starter"
          >
            <StarterIcon>{icon}</StarterIcon>
            <b>{t(`code.starters.${key}.title`)}</b>
            <span>{t(`code.starters.${key}.text`)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
