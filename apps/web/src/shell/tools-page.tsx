import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dither } from "../kit/bits.tsx";
import { SearchField } from "../kit/controls.tsx";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { PageHead } from "../kit/page.tsx";
import { useSpace } from "../space/queries.ts";
import { StatusAlert } from "../status/status-alert.tsx";
import { SpacePage } from "./space-page.tsx";
import { useToolNews } from "./tool-news.ts";
import { type Tool, toolsOf } from "./tools.ts";

function ToolCard({
  tool,
  news,
  workspaceId,
}: {
  tool: Tool;
  news: string | undefined;
  workspaceId: string;
}) {
  const { t } = useTranslation("shell");
  return (
    <Link
      to={tool.to}
      params={{ workspaceId }}
      style={skin({ h: tool.hue })}
      className="text-ink no-underline"
    >
      <Dither />
      <Icon name={tool.icon} />
      <span>
        {t(`tools.${tool.key}.name`)}
        <small>{t(`tools.${tool.key}.text`)}</small>
        {news === undefined ? null : <small className="m-st">{news}</small>}
      </span>
    </Link>
  );
}

/** Already one press away, in the bar. */
const onDock = ["library"];

/** Every tool of a space on one screen: none is hidden behind a menu. */
export function ToolsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("shell");
  const [query, setQuery] = useState("");
  const news = useToolNews(workspaceId);
  const own = useSpace()?.id === workspaceId;
  const wanted = query.trim().toLowerCase();
  const shown = toolsOf(own, onDock).filter(({ key }) =>
    `${t(`tools.${key}.name`)} ${t(`tools.${key}.text`)}`
      .toLowerCase()
      .includes(wanted),
  );
  return (
    <SpacePage workspaceId={workspaceId}>
      <PageHead title={t("tools.title")} />
      <SearchField
        placeholder={t("tools.search")}
        value={query}
        onChange={setQuery}
      />
      <div className="m-fold m-toolcards" data-tour="tools">
        {shown.map((tool) => (
          <ToolCard
            key={tool.key}
            tool={tool}
            news={news[tool.key]}
            workspaceId={workspaceId}
          />
        ))}
      </div>
      <StatusAlert workspaceId={workspaceId} />
    </SpacePage>
  );
}
