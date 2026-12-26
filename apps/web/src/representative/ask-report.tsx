import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pix } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { useAskSpaces } from "./queries.ts";

const questions = ["missed", "waiting", "next"] as const;

/** « What did I miss? »: answered on the spot, with where it was said. */
export function AskReport({ name }: { name: string }) {
  const { t } = useTranslation("dms");
  const ask = useAskSpaces();
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const question = text.trim();
    if (question === "" || ask.isPending) return;
    ask.mutate(question, { onSuccess: () => setText("") });
  };
  return (
    <>
      <div className="m-chips">
        {questions.map((id) => {
          const question = t(`report.ask.${id}`);
          return (
            <button
              key={id}
              type="button"
              disabled={ask.isPending}
              className={cn(ask.variables === question && "m-on")}
              onClick={() => ask.mutate(question)}
            >
              {question}
            </button>
          );
        })}
      </div>
      <div role="status">
        {ask.isPending ? (
          <div className="m-rans">
            <Pix /> {t("report.reading", { name })}
          </div>
        ) : ask.data ? (
          <div className="m-rans">
            {ask.data.answer}
            {ask.data.sources.length > 0 ? (
              <div className="m-src9">
                {ask.data.sources.map(({ workspaceId, threadId, place }) => (
                  <Link
                    key={threadId}
                    to="/w/$workspaceId/t/$threadId"
                    params={{ workspaceId, threadId }}
                    className="no-underline"
                  >
                    {place}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {ask.error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {errorText(ask.error)}
        </p>
      ) : null}
      <form className="m-askb mt-2.5" onSubmit={submit}>
        <input
          aria-label={t("report.askLabel", { name })}
          placeholder={t("report.askLabel", { name })}
          value={text}
          maxLength={500}
          onChange={(event) => setText(event.target.value)}
        />
        {text.trim() ? (
          <button
            type="submit"
            className="m-send2 visible!"
            aria-label={t("report.askSend")}
            disabled={ask.isPending}
          >
            <Icon name="up" />
          </button>
        ) : null}
      </form>
    </>
  );
}
