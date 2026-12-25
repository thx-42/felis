import type { WorkflowNode } from "@felis/shared";
import { Icon, type IconName } from "../kit/icon.tsx";
import { ServiceLogo, serviceOf } from "../ui/service-logo.tsx";
import { siteOf } from "./step-words.ts";

const icons: Partial<Record<WorkflowNode["type"], IconName>> = {
  bash: "term",
  read_file: "file",
  notify: "bell",
  message: "msg",
  calendar_event: "cal",
};

/** The logo of the tool a step uses, right after its words and never alone on a line. */
export function StepMark({ node }: { node: WorkflowNode }) {
  const brand =
    node.type === "http"
      ? serviceOf(siteOf(node.config.url) ?? "")
      : node.type === "mcp"
        ? node.config.server
        : undefined;
  const icon = node.type === "http" ? "web" : icons[node.type];
  if (!brand && !icon) return null;
  return (
    <>
      {"\u2060"}
      <span className="wf-mark">
        {brand ? (
          <ServiceLogo name={brand} title={brand} small />
        ) : icon ? (
          <Icon name={icon} />
        ) : null}
      </span>
    </>
  );
}
