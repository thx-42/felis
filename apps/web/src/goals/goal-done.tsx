import { useTranslation } from "react-i18next";
import { Markdown } from "../chat/markdown.tsx";
import { Icon } from "../kit/icon.tsx";

/** A Markdown link; its address may hold one level of parentheses. */
const linkPattern =
  /(?<!!)\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/g;

/** The links a report holds: its deliverables, one click away. */
export function deliverablesOf(
  report: string,
): { label: string; href: string }[] {
  const found: { label: string; href: string }[] = [];
  const seen = new Set<string>();
  for (const match of report.matchAll(linkPattern)) {
    const label = match[1]?.trim().replace(/[`*_]/g, "");
    const href = match[2]?.trim();
    if (!label || !href || !/^https?:\/\//i.test(href) || !URL.canParse(href))
      continue;
    const key = `${href}\n${label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ label, href });
  }
  return found;
}

/** A final standalone link already has its own button below the report. */
function reportBody(report: string, links: ReturnType<typeof deliverablesOf>) {
  const text = report.trimEnd();
  const start = text.lastIndexOf("\n") + 1;
  const last = text.slice(start);
  return links.some(({ label, href }) => last === `[${label}](${href})`)
    ? text.slice(0, start).trimEnd()
    : report;
}

/** What a reached goal hands over, whole, with its links as buttons. */
export function GoalResult({ report }: { report: string }) {
  const { t } = useTranslation("goals");
  const links = deliverablesOf(report);
  return (
    <section aria-label={t("report")} className="mb-[21px] grid gap-[13px]">
      <Markdown text={reportBody(report, links)} />
      {links.length === 0 ? null : (
        <div className="m-chs">
          {links.map(({ label, href }) => (
            <a
              key={`${href}\n${label}`}
              href={href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 no-underline"
            >
              <Icon name="file" className="size-[18px]! text-accent" />
              {label}
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
