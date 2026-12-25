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
import { togglePin, usePinnedTools } from "./pinned-tools.ts";
import { SpacePage } from "./space-page.tsx";
import { useToolNews } from "./tool-news.ts";
import { type Tool, toolsOf } from "./tools.ts";

function ToolCard({
  tool,
  news,
  workspaceId,
  pinned,
}: {
  tool: Tool;
  news: string | undefined;
  workspaceId: string;
  pinned: boolean;
}) {
  const { t } = useTranslation("shell");
  const name = t(`tools.${tool.key}.name`);
  const pin = t(pinned ? "tools.unpin" : "tools.pin", { name });
  const nameId = `tool-${tool.key}`;
  return (
    <div className="m-tcard" style={skin({ h: tool.hue })}>
      <Link
        to={tool.to}
        params={{ workspaceId }}
        aria-labelledby={nameId}
        className="text-ink no-underline"
      >
        <Dither />
        <Icon name={tool.icon} />
        <span>
          <span id={nameId}>{name}</span>
          <small>{t(`tools.${tool.key}.text`)}</small>
          {news === undefined ? null : <small className="m-st">{news}</small>}
        </span>
      </Link>
      {/* The column is the computer's: the phone has its own bar. */}
      <button
        type="button"
        className="m-tpin max-md:hidden"
        aria-label={pin}
        title={pin}
        aria-pressed={pinned}
        onClick={() => togglePin(tool.key)}
      >
        <Icon name="tack" />
      </button>
    </div>
  );
}

/** Every tool of a space on one screen: none is hidden behind a menu. */
export function ToolsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("shell");
  const [query, setQuery] = useState("");
  const news = useToolNews(workspaceId);
  const own = useSpace()?.id === workspaceId;
  const pinned = usePinnedTools();
  const wanted = query.trim().toLowerCase();
  const shown = toolsOf(own).filter(({ key }) =>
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
            pinned={pinned.includes(tool.key)}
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
