import type { AgentHeader, ReportItem } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Face } from "../shell/faces.tsx";
import { Button } from "../ui/button.tsx";
import { useDecideItem } from "./queries.ts";

type Who = Pick<AgentHeader, "name" | "handle" | "appearance">;

const threadOf = ({ workspaceId, threadId }: ReportItem) => ({
  to: "/w/$workspaceId/t/$threadId" as const,
  params: { workspaceId, threadId },
});

/** One thing told, that leads where it was said. */
function Told({ item }: { item: ReportItem }) {
  const { t } = useTranslation("dms");
  const done = item.status !== "mine";
  const forYou = item.status === "sent" || item.status === "alone";
  return (
    <Link
      {...threadOf(item)}
      className={cn("m-rln no-underline", done && "m-dn")}
      title={item.place}
    >
      <span className="m-ck">
        <Icon name={done ? "ok" : "msg"} />
      </span>
      <span className="m-gr">
        {item.text}
        {forYou && item.reply ? <small>{item.reply}</small> : null}
      </span>
      {forYou ? <span className="m-fpt">{t("report.forYou")}</span> : null}
    </Link>
  );
}

/** « Signed Cookie, for Teo »: how the others will read it. */
export function Signature({ agent }: { agent: Who }) {
  const { t } = useTranslation("dms");
  const owner = useMe().data?.user?.displayName ?? "";
  return (
    <div className="m-sg8">
      <Face who={agent} size={22} />
      <span>{t("report.signed", { agent: agent.name, owner })}</span>
    </div>
  );
}

/** The reply it prepared, to read, change and send. */
function Draft({
  item,
  agent,
  reply,
}: {
  item: ReportItem;
  agent: Who;
  reply: string;
}) {
  const { t } = useTranslation("dms");
  const [text, setText] = useState(reply);
  const decide = useDecideItem(item.id);
  return (
    <>
      <textarea
        aria-label={t("report.draft")}
        value={text}
        maxLength={4000}
        onChange={(event) => setText(event.target.value)}
      />
      <Signature agent={agent} />
      {decide.error ? (
        <p role="alert" className="mb-2 text-sm text-danger">
          {errorText(decide.error)}
        </p>
      ) : null}
      <div className="m-two">
        <Button
          size="key"
          variant="secondary"
          disabled={decide.isPending}
          onClick={() => decide.mutate({ action: "mine" })}
        >
          {t("report.mine")}
        </Button>
        <Button
          size="key"
          variant="accent"
          disabled={decide.isPending || text.trim() === ""}
          onClick={() => decide.mutate({ action: "send", text: text.trim() })}
        >
          {t("report.send")}
        </Button>
      </div>
    </>
  );
}

export function ReportLine({ item, agent }: { item: ReportItem; agent: Who }) {
  const { t } = useTranslation("dms");
  if (item.status !== "asks") return <Told item={item} />;
  return (
    <div className="m-dft">
      <p className="m-q9">
        {item.text} <small>{item.place}</small>
      </p>
      {item.reply === null ? (
        <Link {...threadOf(item)} className="m-bt m-sm no-underline">
          {t("report.answer")}
        </Link>
      ) : (
        // A reply prepared again starts from its new words.
        <Draft key={item.reply} item={item} agent={agent} reply={item.reply} />
      )}
    </div>
  );
}
