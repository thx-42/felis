import {
  delegateToolName,
  isMcpToolName,
  isScreenToolName,
  providerPresetSchema,
  type ToolCall,
} from "@felis/shared";
import { i18n } from "../i18n/i18n.ts";
import { providerBrand } from "../models/provider-brand.ts";

/** How a call introduces itself: what is used, and who provides it. */
export type ToolView = {
  name: string;
  /** The name is the whole sentence: no "using" before it. */
  sentence?: true;
  /** The agent this call talks with: shown as a mention. */
  talksWith?: string;
  /** Only for the tool of an MCP server. */
  provider?: { server: string; title: string };
};

/** `search_threads`, `listFiles`: as words. */
export function humanize(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.slice(0, 1).toUpperCase() + words.slice(1);
}

type Call = Pick<ToolCall, "toolName" | "summary" | "input" | "source">;

function ownName(call: Call): string {
  if (isScreenToolName(call.toolName)) {
    return i18n.t(screenLines[call.toolName]);
  }
  switch (call.toolName) {
    case "bash": {
      // What the agent says the command does; the command itself is unfolded.
      const told = call.input?.description;
      return typeof told === "string" && told !== ""
        ? told
        : i18n.t("chat:tool.terminal");
    }
    case "read_file":
      return i18n.t("chat:tool.readFile");
    case "write_file":
      return i18n.t("chat:tool.writeFile");
    case "edit_file":
      return i18n.t("chat:tool.editFile");
    case "python": {
      const told = call.input?.description;
      return typeof told === "string" && told !== ""
        ? told
        : i18n.t("chat:tool.python");
    }
    case "lsp":
      return i18n.t("chat:tool.lsp");
    case "use_skill":
      return i18n.t("chat:tool.skill", { name: humanize(call.summary) });
    case "list_skills":
      return i18n.t("chat:tool.listSkills");
    case "find_tools":
      return i18n.t("chat:tool.findTools");
    case "list_secrets":
      return i18n.t("chat:tool.listSecrets");
    default:
      return humanize(call.toolName);
  }
}

/** The brand a human knows a delegation's provider by. */
function target(call: Call): string {
  const preset = providerPresetSchema.safeParse(call.source?.server);
  const named = call.input?.provider;
  const title = call.source?.title ?? (typeof named === "string" ? named : "");
  if (!preset.success) return title;
  const { label, subscription } = providerBrand(preset.data);
  return subscription ? label : title;
}

/** What the agent did to its memory, said in one line (D-092). */
const memoryLines = {
  remember: "chat:tool.memory.added",
  update_memory: "chat:tool.memory.updated",
  forget_memory: "chat:tool.memory.forgotten",
  search_memory: "chat:tool.memory.searched",
  search_library: "chat:tool.library.searched",
  web_search: "chat:tool.web.searched",
  web_fetch: "chat:tool.web.read",
  read_note: "chat:tool.library.read",
  write_note: "chat:tool.library.written",
  delete_note: "chat:tool.library.deleted",
  write_skill: "chat:tool.skillWritten",
  edit_self: "chat:tool.selfEdited",
} as const;

const screenLines = {
  screen_open: "chat:tool.screen.open",
  screen_screenshot: "chat:tool.screen.screenshot",
  screen_click: "chat:tool.screen.click",
  screen_move: "chat:tool.screen.move",
  screen_drag: "chat:tool.screen.drag",
  screen_scroll: "chat:tool.screen.scroll",
  screen_type: "chat:tool.screen.type",
  screen_key: "chat:tool.screen.key",
} as const;

const isMemory = (name: string): name is keyof typeof memoryLines =>
  Object.hasOwn(memoryLines, name);

export function toolView(call: Call): ToolView {
  if (isMemory(call.toolName)) {
    const name = i18n.t(memoryLines[call.toolName], { text: call.summary });
    return { name, sentence: true };
  }
  if (call.toolName === "message_agent") {
    const to = call.input?.to;
    return {
      name: i18n.t("chat:tool.talkingWith"),
      sentence: true,
      ...(typeof to === "string" && { talksWith: to }),
    };
  }
  if (call.toolName === delegateToolName) {
    const name = i18n.t("chat:tool.delegate", { target: target(call) });
    return { name, sentence: true };
  }
  if (!isMcpToolName(call.toolName)) return { name: ownName(call) };
  const [server = "", ...tool] = call.toolName.split("__");
  return {
    name: call.source?.tool ?? humanize(tool.join("__")),
    provider: {
      server: call.source?.server ?? server,
      title: call.source?.title ?? humanize(server),
    },
  };
}
